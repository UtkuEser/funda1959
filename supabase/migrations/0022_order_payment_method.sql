-- Funda 1959 — ödeme yöntemi (Online / Kapıda / Mağazada), 2026-12-18.
-- Apply AFTER 0021, TEST project first (SQL editor). Safe to re-run.
--
--   * orders.payment_method already exists (0001) and was never written: every
--     existing row is NULL. It now holds the customer's choice:
--       online            — card (no provider yet: demo orders stay unpaid)
--       cash_on_delivery  — pay the courier (delivery orders only)
--       pay_at_store      — pay when collecting (pickup orders only)
--     NULL stays allowed (orders taken before this migration).
--   * payment_method is separate from payment_status. The D8 rule is unchanged:
--     a demo order is never 'paid' (orders_demo_never_paid).
--   * create_order stores it; list_orders (admin) and customer_order_json
--     (Hesabım) return it. Function signatures are unchanged.
--   * order_payment_methods_supported() lets the app see this migration is in.

alter table public.orders drop constraint if exists orders_payment_method_values;
alter table public.orders add constraint orders_payment_method_values check (
  payment_method is null or payment_method in ('online', 'cash_on_delivery', 'pay_at_store'));
alter table public.orders drop constraint if exists orders_payment_method_fits_delivery;
alter table public.orders add constraint orders_payment_method_fits_delivery check (
  payment_method is null
  or payment_method = 'online'
  or (payment_method = 'cash_on_delivery' and delivery_type = 'delivery')
  or (payment_method = 'pay_at_store' and delivery_type = 'pickup'));

-- ---------------------------------------------------------------------------
-- create_order — 0021 + payment_method
-- ---------------------------------------------------------------------------
create or replace function public.create_order(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client_request_id text := nullif(p_payload->>'client_request_id', '');
  v_existing_number   text;
  v_customer_id       uuid;
  v_customer_user_id  uuid := nullif(p_payload->>'customer_user_id', '')::uuid;
  v_points            integer := coalesce((p_payload->>'points_redeemed')::integer, 0);
  v_is_demo           boolean := coalesce(p_payload->>'is_demo', 'true') = 'true';
  v_address_id        uuid;
  v_branch_id         uuid;
  v_branch_slug       text := nullif(p_payload#>>'{delivery,branch_slug}', '');
  v_zone_id           text := nullif(p_payload#>>'{delivery,zone_id}', '');
  v_delivery_type     text := p_payload#>>'{delivery,type}';
  v_delivery_date     date := (p_payload#>>'{delivery,date}')::date;
  v_sales_channel     text := coalesce(nullif(p_payload->>'sales_channel', ''), 'web');
  v_subtotal          numeric := round((p_payload->>'subtotal')::numeric, 2);
  v_delivery_fee      numeric := round(coalesce((p_payload->>'delivery_fee')::numeric, 0), 2);
  v_discount          numeric := round(coalesce((p_payload->>'discount')::numeric, 0), 2);
  v_total             numeric := round((p_payload->>'total')::numeric, 2);
  v_items_count       int;
  v_items_sum         numeric;
  v_items_ok          boolean;
  v_fee_state         text;
  v_zone_fee          numeric;
  v_order_id          uuid;
  v_order_number      text;
  v_item              jsonb;
  v_attempts          int := 0;
  -- 0021: the person who receives the order, when it isn't the customer
  v_recipient_name    text := nullif(btrim(p_payload#>>'{recipient,full_name}'), '');
  v_recipient_phone   text := nullif(btrim(p_payload#>>'{recipient,phone}'), '');
  v_gift_note         text := nullif(btrim(p_payload#>>'{recipient,gift_note}'), '');
  v_delivery_note     text := nullif(btrim(p_payload#>>'{recipient,delivery_note}'), '');
  v_invoice           jsonb := case when jsonb_typeof(p_payload->'invoice') = 'object' then p_payload->'invoice' end;
  -- 0022: how the customer will pay (kept apart from payment_status; a demo order is never paid)
  v_payment_method    text := nullif(btrim(p_payload->>'payment_method'), '');
begin
  -- Only demo orders exist until a payment provider is connected (D8).
  if not v_is_demo then
    raise exception 'non_demo_order_not_supported';
  end if;

  -- One request id at a time: a concurrent retry waits here, then finds the
  -- order the first call committed and returns it (same order number).
  if v_client_request_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('create_order:' || v_client_request_id, 0));
    select order_number into v_existing_number
    from orders where client_request_id = v_client_request_id;
    if v_existing_number is not null then
      return get_order_public(v_existing_number);
    end if;
  end if;

  -- D24: a member order belongs to an existing member profile
  if v_customer_user_id is not null
     and not exists (select 1 from customer_profiles where auth_user_id = v_customer_user_id) then
    raise exception 'invalid_customer_account';
  end if;

  -- Funda Puan (D33, D36): members only, never on a demo order, products only
  if v_points < 0 then
    raise exception 'invalid_points';
  end if;
  if v_points > 0 then
    if v_is_demo then
      raise exception 'points_not_allowed_for_demo';
    end if;
    if v_customer_user_id is null then
      raise exception 'points_require_member';
    end if;
    if v_points > floor(v_subtotal - v_discount) then
      raise exception 'points_exceed_products';
    end if;
  end if;

  -- The server computed every amount; the database re-checks they add up.
  select count(*),
         round(coalesce(sum((i->>'total_price')::numeric), 0), 2),
         coalesce(bool_and((i->>'quantity')::int >= 1
                   and round((i->>'total_price')::numeric, 2) = round((i->>'unit_price')::numeric * (i->>'quantity')::int, 2)), false)
    into v_items_count, v_items_sum, v_items_ok
  from jsonb_array_elements(coalesce(p_payload->'items', '[]'::jsonb)) as i;
  if v_items_count = 0 then
    raise exception 'empty_order';
  end if;
  if not v_items_ok or v_subtotal is null or v_total is null
     or v_subtotal < 0 or v_delivery_fee < 0 or v_discount < 0
     or v_items_sum <> v_subtotal
     or v_total <> v_subtotal - v_discount - v_points + v_delivery_fee then
    raise exception 'amount_mismatch';
  end if;

  -- D5 / D20: stored prices must match exactly
  if exists (
    select 1
    from jsonb_array_elements(p_payload->'items') as i
    join product_prices pp
      on pp.product_id = i->>'product_id'
     and pp.variant_key = coalesce(nullif(i->>'variant_id', ''), '')
    where round((i->>'unit_price')::numeric, 2) <> pp.price
  ) then
    raise exception 'price_mismatch';
  end if;

  if v_delivery_date is null
     or v_delivery_date < (now() at time zone 'Europe/Istanbul')::date then
    raise exception 'invalid_delivery_date';
  end if;

  select id into v_branch_id
  from branches where slug = v_branch_slug and is_active = true;
  if v_branch_id is null then
    raise exception 'invalid_branch';
  end if;

  -- D15 fee + D14 minimum: 500 TL on products − discount, BEFORE points (D35).
  -- Keep 500 in step with MIN_DELIVERY_ORDER_TL in src/lib/order-rules.ts.
  if v_delivery_type = 'delivery' then
    if v_zone_id is null then
      raise exception 'missing_delivery_zone';
    end if;
    select state, fee into v_fee_state, v_zone_fee
    from delivery_zone_fees where zone_id = v_zone_id;
    if v_fee_state is null or v_fee_state = 'unset' or v_zone_fee is null then
      raise exception 'delivery_fee_not_set';
    end if;
    if v_delivery_fee <> v_zone_fee then
      raise exception 'delivery_fee_mismatch';
    end if;
    if v_subtotal - v_discount < 500 then
      raise exception 'below_minimum';
    end if;
  elsif v_delivery_type = 'pickup' then
    if v_delivery_fee <> 0 then
      raise exception 'amount_mismatch';
    end if;
  else
    raise exception 'invalid_delivery_type';
  end if;

  -- 0021: recipient name and phone go together; notes are short texts
  if (v_recipient_name is null) <> (v_recipient_phone is null) then
    raise exception 'invalid_recipient';
  end if;
  if v_invoice is not null and coalesce(v_invoice->>'type', '') not in ('individual', 'corporate') then
    raise exception 'invalid_invoice';
  end if;
  if v_payment_method is not null and not (
       v_payment_method = 'online'
    or (v_payment_method = 'cash_on_delivery' and v_delivery_type = 'delivery')
    or (v_payment_method = 'pay_at_store' and v_delivery_type = 'pickup')) then
    raise exception 'invalid_payment_method';
  end if;

  insert into customers (full_name, phone, email)
  values (
    p_payload#>>'{customer,full_name}',
    p_payload#>>'{customer,phone}',
    p_payload#>>'{customer,email}'
  )
  returning id into v_customer_id;

  if v_delivery_type = 'pickup' then
    v_zone_id := null;
  elsif v_delivery_type = 'delivery' then
    if jsonb_typeof(p_payload#>'{delivery,address}') <> 'object' then
      raise exception 'missing_address';
    end if;
    insert into addresses (customer_id, district, neighborhood, address_line, building, floor, apartment, note)
    values (
      v_customer_id,
      p_payload#>>'{delivery,address,district}',
      p_payload#>>'{delivery,address,neighborhood}',
      p_payload#>>'{delivery,address,address_line}',
      nullif(p_payload#>>'{delivery,address,building}', ''),
      nullif(p_payload#>>'{delivery,address,floor}', ''),
      nullif(p_payload#>>'{delivery,address,apartment}', ''),
      nullif(p_payload#>>'{delivery,address,note}', '')
    )
    returning id into v_address_id;
  else
    raise exception 'invalid_delivery_type';
  end if;

  loop
    v_attempts := v_attempts + 1;
    -- 0021: the preparing branch's code (GOP-48291 / PNR-73512 / INC-19634)
    v_order_number := public.generate_order_code(v_branch_slug);
    begin
      insert into orders (
        order_number, client_request_id, customer_id, customer_user_id, delivery_type,
        branch_id, address_id, delivery_zone_id, sales_channel,
        delivery_date, delivery_time_slot,
        subtotal, delivery_fee, discount, total, order_note,
        payment_status, is_demo, points_redeemed, points_status,
        recipient_name, recipient_phone, gift_note, delivery_note, invoice, payment_method
      ) values (
        v_order_number, v_client_request_id, v_customer_id, v_customer_user_id, v_delivery_type,
        v_branch_id, v_address_id, v_zone_id, v_sales_channel,
        v_delivery_date,
        p_payload#>>'{delivery,time_slot}',
        v_subtotal, v_delivery_fee, v_discount, v_total,
        nullif(p_payload->>'order_note', ''),
        'pending',
        v_is_demo,
        v_points,
        case when v_points > 0 then 'reserved' else 'none' end,
        v_recipient_name, v_recipient_phone, v_gift_note, v_delivery_note, v_invoice, v_payment_method
      )
      returning id into v_order_id;
      exit;
    exception when unique_violation then
      if v_attempts >= 10 then
        raise exception 'order_number_generation_failed';
      end if;
    end;
  end loop;

  for v_item in select value from jsonb_array_elements(p_payload->'items')
  loop
    insert into order_items (
      order_id, product_id, product_slug, product_name, variant_id, variant_label,
      quantity, unit_price, total_price, cake_message, customization, extras, note
    ) values (
      v_order_id,
      v_item->>'product_id',
      v_item->>'product_slug',
      v_item->>'product_name',
      nullif(v_item->>'variant_id', ''),
      nullif(v_item->>'variant_label', ''),
      (v_item->>'quantity')::int,
      round((v_item->>'unit_price')::numeric, 2),
      round((v_item->>'total_price')::numeric, 2),
      nullif(v_item->>'cake_message', ''),
      case when jsonb_typeof(v_item->'customization') = 'object' then v_item->'customization' end,
      case when jsonb_typeof(v_item->'extras') = 'array' then v_item->'extras' end,
      nullif(v_item->>'note', '')
    );
  end loop;

  -- reserve the points with the order (insufficient -> nothing is written)
  if v_points > 0 then
    perform fp_reserve_for_order(v_order_id, v_customer_user_id, v_points, interval '30 minutes');
  end if;

  return get_order_public(v_order_number);
end;
$$;

revoke all on function public.create_order(jsonb) from public, anon, authenticated;
grant execute on function public.create_order(jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- list_orders — 0021 + payment_method in each row
-- ---------------------------------------------------------------------------
create or replace function public.list_orders(
  p_branch_slugs text[] default null,
  p_from         date   default null,
  p_to           date   default null,
  p_limit        int    default 25,
  p_offset       int    default 0,
  p_order_number text   default null,
  p_search       text   default null
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with scoped as (
    select o.*, b.slug as branch_slug
    from orders o
    left join branches b on b.id = o.branch_id
    where (p_branch_slugs is null or b.slug = any (p_branch_slugs))
      and (p_from is null or o.delivery_date >= p_from)
      and (p_to is null or o.delivery_date <= p_to)
      and (p_order_number is null or o.order_number = p_order_number)
      -- 0021: an order code typed any way ("gop48291", "GOP 48291", "48291", an old FND code)
      and (nullif(public.order_code_key(p_search), '') is null
           or public.order_code_key(o.order_number) like '%' || public.order_code_key(p_search) || '%')
  ),
  page as (
    select * from scoped
    order by created_at desc, order_number desc
    limit least(greatest(coalesce(p_limit, 25), 0), 200)
    offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object(
    'total', (select count(*) from scoped),
    'status_counts', coalesce(
      (select jsonb_object_agg(status, n) from (select status, count(*) as n from scoped group by status) c),
      '{}'::jsonb),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'order_number',       p.order_number,
        'status',             p.status,
        'payment_status',     p.payment_status,
        'payment_method',     p.payment_method,
        'is_demo',            p.is_demo,
        'sales_channel',      p.sales_channel,
        'delivery_type',      p.delivery_type,
        'branch_slug',        p.branch_slug,
        'delivery_zone_id',   p.delivery_zone_id,
        'delivery_date',      to_char(p.delivery_date, 'YYYY-MM-DD'),
        'delivery_time_slot', p.delivery_time_slot,
        'subtotal',           p.subtotal,
        'delivery_fee',       p.delivery_fee,
        'discount',           p.discount,
        'total',              p.total,
        'order_note',         p.order_note,
        'recipient_name',     p.recipient_name,
        'recipient_phone',    p.recipient_phone,
        'gift_note',          p.gift_note,
        'delivery_note',      p.delivery_note,
        'invoice',            p.invoice,
        'customer_user_id',   p.customer_user_id,
        'cancel_reason',      p.cancel_reason,
        'cancelled_by',       p.cancelled_by,
        'cancelled_at',       p.cancelled_at,
        'created_at',         p.created_at,
        'updated_at',         p.updated_at,
        'customer', (
          select jsonb_build_object('full_name', c.full_name, 'phone', c.phone, 'email', c.email)
          from customers c where c.id = p.customer_id),
        'address', (
          select jsonb_build_object(
            'district', a.district, 'neighborhood', a.neighborhood, 'address_line', a.address_line,
            'building', a.building, 'floor', a.floor, 'apartment', a.apartment, 'note', a.note)
          from addresses a where a.id = p.address_id),
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'product_id', i.product_id, 'product_slug', i.product_slug, 'product_name', i.product_name,
            'variant_id', i.variant_id, 'variant_label', i.variant_label, 'quantity', i.quantity,
            'unit_price', i.unit_price, 'total_price', i.total_price, 'cake_message', i.cake_message,
            'extras', i.extras, 'note', i.note) order by i.created_at, i.id)
          from order_items i where i.order_id = p.id), '[]'::jsonb),
        'events', coalesce((
          select jsonb_agg(jsonb_build_object(
            'from_status', e.from_status, 'to_status', e.to_status,
            'actor_account', e.actor_account, 'actor_name', e.actor_name,
            'reason', e.reason, 'created_at', e.created_at) order by e.created_at, e.id)
          from order_status_events e where e.order_id = p.id), '[]'::jsonb)
      ) order by p.created_at desc, p.order_number desc)
      from page p
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.list_orders(text[], date, date, int, int, text, text) from public, anon, authenticated;
grant execute on function public.list_orders(text[], date, date, int, int, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- customer_order_json — 0021 + payment_method (the member's own order)
-- ---------------------------------------------------------------------------
create or replace function public.customer_order_json(p_order public.orders)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'order_number',       p_order.order_number,
    'status',             p_order.status,
    'is_demo',            p_order.is_demo,
    'payment_method',     p_order.payment_method,
    'delivery_type',      p_order.delivery_type,
    'branch_slug',        (select b.slug from branches b where b.id = p_order.branch_id),
    'delivery_date',      to_char(p_order.delivery_date, 'YYYY-MM-DD'),
    'delivery_time_slot', p_order.delivery_time_slot,
    'subtotal',           p_order.subtotal,
    'delivery_fee',       p_order.delivery_fee,
    'discount',           p_order.discount,
    'total',              p_order.total,
    'order_note',         p_order.order_note,
    'recipient_name',     p_order.recipient_name,
    'recipient_phone',    p_order.recipient_phone,
    'gift_note',          p_order.gift_note,
    'delivery_note',      p_order.delivery_note,
    'cancel_reason',      case when p_order.status = 'cancelled' then p_order.cancel_reason end,
    'cancelled_at',       case when p_order.status = 'cancelled' then p_order.cancelled_at end,
    'created_at',         p_order.created_at,
    'address', (
      select jsonb_build_object(
        'district', a.district, 'neighborhood', a.neighborhood, 'address_line', a.address_line,
        'building', a.building, 'floor', a.floor, 'apartment', a.apartment, 'note', a.note)
      from addresses a where a.id = p_order.address_id),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_name', i.product_name, 'variant_label', i.variant_label, 'quantity', i.quantity,
        'unit_price', i.unit_price, 'total_price', i.total_price, 'cake_message', i.cake_message,
        'extras', i.extras, 'note', i.note) order by i.created_at, i.id)
      from order_items i where i.order_id = p_order.id), '[]'::jsonb)
  );
$$;

revoke all on function public.customer_order_json(public.orders) from public, anon, authenticated;
grant execute on function public.customer_order_json(public.orders) to service_role;

-- ---------------------------------------------------------------------------
-- capability probe for the app
-- ---------------------------------------------------------------------------
create or replace function public.order_payment_methods_supported()
returns boolean
language sql
stable
as $$ select true $$;

revoke all on function public.order_payment_methods_supported() from public, anon, authenticated;
grant execute on function public.order_payment_methods_supported() to service_role;

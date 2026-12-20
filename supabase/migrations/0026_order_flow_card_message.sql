-- Funda 1959 — kısa sipariş akışı + doğum günü kartı mesajı, 2026-12-20.
-- Apply AFTER 0022 and 0024 (this file redefines list_orders from 0022 and
-- customer_order_json from 0024; applied before them, they would drop the
-- fields below). TEST project first (SQL editor). Safe to re-run.
--
--   * update_order_status (v3) = 0011 with the short flow:
--       new → confirmed → out_for_delivery → delivered   (adrese teslim)
--       new → confirmed → delivered                      (mağazadan teslim)
--     An order still in 'preparing' or 'ready' (older flow) moves on to
--     out_for_delivery / delivered. Cancel (with a 3–500 character reason),
--     closed states, the row lock (FOR UPDATE — a double click cannot move two
--     steps), the branch scope, the history rows and Funda Puan on cancel are
--     unchanged. The status values and their check stay as they are: no row
--     is rewritten, old history keeps 'preparing' / 'ready'.
--   * list_orders (admin) returns each item's `customization` (0001 column,
--     filled by create_order since 0021) — the "Doğum Günü Kartı" message is
--     its `card_message`.
--   * customer_order_json (Hesabım) returns each item's `card_message` only.
--   * order_flow_v2_supported() lets the app see this migration is in; until
--     then the panel keeps offering the long flow.
--   No order, item, price, stock, customer or payment row is changed.

-- ---------------------------------------------------------------------------
-- update_order_status (v3) — 0011 + the short flow
-- ---------------------------------------------------------------------------
create or replace function public.update_order_status(
  p_order_number  text,
  p_to_status     text,
  p_branch_slugs  text[],
  p_actor_account text,
  p_actor_name    text,
  p_reason        text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order       orders%rowtype;
  v_branch_slug text;
  v_next        text;
  v_reason      text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if nullif(btrim(coalesce(p_actor_account, '')), '') is null
     or nullif(btrim(coalesce(p_actor_name, '')), '') is null then
    raise exception 'missing_actor';
  end if;

  select * into v_order from orders where order_number = p_order_number for update;
  if not found then
    raise exception 'order_not_found';
  end if;

  select slug into v_branch_slug from branches where id = v_order.branch_id;
  if p_branch_slugs is not null and (v_branch_slug is null or not (v_branch_slug = any (p_branch_slugs))) then
    raise exception 'forbidden_branch';
  end if;

  if v_order.status in ('delivered', 'cancelled') then
    raise exception 'order_closed';
  end if;

  if p_to_status = 'cancelled' then
    if v_reason is null or length(v_reason) < 3 then
      raise exception 'cancel_reason_required';
    end if;
    if length(v_reason) > 500 then
      raise exception 'cancel_reason_too_long';
    end if;
  else
    -- 0026: Sipariş Alındı → Onaylandı → (Yolda, delivery only) → Teslim Edildi.
    -- An order left in a former in-between step (preparing / ready) moves on
    -- from there; nothing moves back to it.
    v_next := case v_order.status
      when 'new'              then 'confirmed'
      when 'confirmed'        then case v_order.delivery_type when 'delivery' then 'out_for_delivery' else 'delivered' end
      when 'preparing'        then case v_order.delivery_type when 'delivery' then 'out_for_delivery' else 'delivered' end
      when 'ready'            then case v_order.delivery_type when 'delivery' then 'out_for_delivery' else 'delivered' end
      when 'out_for_delivery' then 'delivered'
    end;
    if p_to_status is distinct from v_next then
      raise exception 'invalid_transition';
    end if;
    v_reason := null;
  end if;

  update orders
     set status        = p_to_status,
         cancel_reason = case when p_to_status = 'cancelled' then v_reason   else cancel_reason end,
         cancelled_by  = case when p_to_status = 'cancelled' then p_actor_name else cancelled_by end,
         cancelled_at  = case when p_to_status = 'cancelled' then now()      else cancelled_at end
   where id = v_order.id;

  insert into order_status_events (order_id, from_status, to_status, actor_account, actor_name, reason)
  values (v_order.id, v_order.status, p_to_status, p_actor_account, p_actor_name, v_reason);

  -- D38, D39: a cancelled order gives its spent points back and takes its earned points back
  if p_to_status = 'cancelled' then
    perform fp_on_order_cancelled(v_order.id);
  end if;

  return public.list_orders(null, null, null, 1, 0, p_order_number)->'rows'->0;
end;
$$;

revoke all on function public.update_order_status(text, text, text[], text, text, text) from public, anon, authenticated;
grant execute on function public.update_order_status(text, text, text[], text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- list_orders — 0022 + each item's customization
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
            'extras', i.extras, 'note', i.note,
            -- 0026: the line's customization (card_message — the "Doğum Günü Kartı" text)
            'customization', i.customization) order by i.created_at, i.id)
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
-- customer_order_json (v4) — 0024 + each item's card_message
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
    'payment_status',     p_order.payment_status,
    'points_redeemed',    p_order.points_redeemed,
    'invoice',            p_order.invoice,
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
        'product_id', i.product_id, 'product_slug', i.product_slug, 'variant_id', i.variant_id,
        'product_name', i.product_name, 'variant_label', i.variant_label, 'quantity', i.quantity,
        'unit_price', i.unit_price, 'total_price', i.total_price, 'cake_message', i.cake_message,
        'extras', i.extras, 'note', i.note,
        -- 0026: only the card message of the line, never any other stored key
        'card_message', case when jsonb_typeof(i.customization) = 'object'
                             then i.customization->>'card_message' end) order by i.created_at, i.id)
      from order_items i where i.order_id = p_order.id), '[]'::jsonb),
    -- the statuses the order really went through, with their time (never who changed them)
    'status_events', coalesce((
      select jsonb_agg(jsonb_build_object('status', e.to_status, 'at', e.created_at) order by e.created_at, e.id)
      from order_status_events e where e.order_id = p_order.id), '[]'::jsonb)
  );
$$;

revoke all on function public.customer_order_json(public.orders) from public, anon, authenticated;
grant execute on function public.customer_order_json(public.orders) to service_role;

-- ---------------------------------------------------------------------------
-- marker — the app asks this (service role) to know 0026 is in
-- ---------------------------------------------------------------------------
create or replace function public.order_flow_v2_supported()
returns boolean
language sql
stable
as $$ select true $$;

revoke all on function public.order_flow_v2_supported() from public, anon, authenticated;
grant execute on function public.order_flow_v2_supported() to service_role;

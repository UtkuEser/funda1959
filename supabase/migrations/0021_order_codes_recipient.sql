-- Funda 1959 — şube bazlı sipariş kodu, alıcı ("Başkasına gönderiyorum") ve
-- fatura bilgileri (sipariş akışı çalışması, 2026-12-18).
-- Apply AFTER 0011 (create_order v6 + Funda Puan) and 0020, TEST project
-- first, by pasting into the SQL editor. Safe to re-run: create table if not
-- exists / add column if not exists / drop + add constraint / create or
-- replace function / drop function + create.
--
--   * Order code = the preparing branch's 3-letter prefix + "-" + random
--     digits: GOP-48291, PNR-73512, INC-19634. The branch is the one
--     create_order already resolved (delivery: from the address; pickup: the
--     store the customer chose). Prefixes live in `order_code_prefixes`
--     (one row per branch — a new branch is one insert here).
--   * The digits come from gen_random_uuid() (the server's cryptographically
--     strong random source): never sequential, never guessable from another
--     code. 5 digits (10000–99999, 90 000 codes per branch).
--   * Every code ever handed out is kept in `order_code_registry` (primary
--     key = the code, append-only): unique at the database level, and a code
--     is never handed out again — not after a cancel, not after a row is
--     removed. Two orders at the same moment can't get the same code: the
--     second insert of a code waits for the first and then tries another.
--   * A branch moves to 6 digits on its own once 70 % of its 5-digit codes are
--     used, or after 8 collisions in a row; existing codes keep their length.
--   * The code is only the reference the customer sees. orders.id (uuid) and
--     every relation stay as they are; existing orders keep their codes
--     (FND-20261218-E95B); a later change of branch never changes a code.
--   * orders gets recipient_name / recipient_phone (both or neither),
--     gift_note, delivery_note and invoice (jsonb: type individual|corporate).
--   * list_orders gets p_search (case, spaces and dashes ignored) and returns
--     the new fields; customer_order_json returns them to the member too.
--     get_order_public (order tracking, no login) is unchanged: no personal data.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- prefixes, one row per branch
-- ---------------------------------------------------------------------------
create table if not exists public.order_code_prefixes (
  branch_slug text primary key references public.branches (slug) on update cascade,
  prefix      text not null unique,
  digits      integer not null default 5,
  updated_at  timestamptz not null default now()
);
alter table public.order_code_prefixes drop constraint if exists order_code_prefixes_prefix_shape;
alter table public.order_code_prefixes add constraint order_code_prefixes_prefix_shape check (prefix ~ '^[A-Z]{3}$');
alter table public.order_code_prefixes drop constraint if exists order_code_prefixes_digits_range;
alter table public.order_code_prefixes add constraint order_code_prefixes_digits_range check (digits between 5 and 9);

insert into public.order_code_prefixes (branch_slug, prefix) values
  ('gop', 'GOP'),
  ('panora', 'PNR'),
  ('incek', 'INC')
on conflict (branch_slug) do nothing;

alter table public.order_code_prefixes enable row level security;
revoke all on table public.order_code_prefixes from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- every code ever handed out — append-only
-- ---------------------------------------------------------------------------
create table if not exists public.order_code_registry (
  code       text primary key,
  prefix     text not null,
  digits     integer not null,
  created_at timestamptz not null default now()
);
create index if not exists order_code_registry_prefix_digits_idx on public.order_code_registry (prefix, digits);

create or replace function public.order_code_registry_append_only()
returns trigger
language plpgsql
as $$
begin
  raise exception 'order_code_registry_append_only';
end;
$$;

drop trigger if exists order_code_registry_append_only on public.order_code_registry;
create trigger order_code_registry_append_only
  before update or delete on public.order_code_registry
  for each row execute function public.order_code_registry_append_only();

alter table public.order_code_registry enable row level security;
revoke all on table public.order_code_registry from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- search key of a code: letters and digits only, upper case
-- ("gop 48291" / "GOP-48291" -> "GOP48291")
-- ---------------------------------------------------------------------------
create or replace function public.order_code_key(p text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- ---------------------------------------------------------------------------
-- generate_order_code — a new, never used code for the branch
-- ---------------------------------------------------------------------------
create or replace function public.generate_order_code(p_branch_slug text)
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_prefix   text;
  v_digits   integer;
  v_capacity bigint;
  v_used     bigint;
  v_number   bigint;
  v_code     text;
  v_misses   integer := 0;
  v_tries    integer := 0;
begin
  select prefix, digits into v_prefix, v_digits
  from order_code_prefixes where branch_slug = p_branch_slug;
  if v_prefix is null then
    raise exception 'order_code_prefix_missing';
  end if;

  loop
    v_capacity := (9 * (10::numeric ^ (v_digits - 1)))::bigint;  -- 5 digits: 90 000

    -- 70 % used, or 8 collisions in a row: one digit more, for good (codes already given keep theirs)
    select count(*) into v_used from order_code_registry where prefix = v_prefix and digits = v_digits;
    if v_used >= v_capacity * 0.7 or v_misses >= 8 then
      if v_digits >= 9 then
        raise exception 'order_code_capacity_exhausted';
      end if;
      update order_code_prefixes
         set digits = greatest(digits, v_digits + 1), updated_at = now()
       where branch_slug = p_branch_slug;
      v_digits := v_digits + 1;
      v_misses := 0;
      continue;
    end if;

    -- 48 random bits from gen_random_uuid() (strong random), into [10^(d-1), 10^d)
    v_number := (v_capacity / 9)
      + (('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))::bit(48)::bigint % v_capacity);
    v_code := v_prefix || '-' || v_number::text;

    insert into order_code_registry (code, prefix, digits)
    values (v_code, v_prefix, v_digits)
    on conflict (code) do nothing;
    if found then
      return v_code;
    end if;

    v_misses := v_misses + 1;
    v_tries := v_tries + 1;
    if v_tries >= 100 then
      raise exception 'order_code_generation_failed';
    end if;
  end loop;
end;
$$;

revoke all on function public.generate_order_code(text) from public, anon, authenticated;
grant execute on function public.generate_order_code(text) to service_role;

-- ---------------------------------------------------------------------------
-- orders: recipient + invoice
-- ---------------------------------------------------------------------------
alter table public.orders add column if not exists recipient_name  text;
alter table public.orders add column if not exists recipient_phone text;
alter table public.orders add column if not exists gift_note       text;
alter table public.orders add column if not exists delivery_note   text;
alter table public.orders add column if not exists invoice         jsonb;

alter table public.orders drop constraint if exists orders_recipient_pair;
alter table public.orders add constraint orders_recipient_pair
  check ((recipient_name is null) = (recipient_phone is null));
alter table public.orders drop constraint if exists orders_recipient_lengths;
alter table public.orders add constraint orders_recipient_lengths check (
  (recipient_name is null or char_length(recipient_name) between 3 and 120)
  and (recipient_phone is null or char_length(recipient_phone) between 7 and 30)
  and (gift_note is null or char_length(gift_note) <= 300)
  and (delivery_note is null or char_length(delivery_note) <= 300)
);
alter table public.orders drop constraint if exists orders_invoice_shape;
alter table public.orders add constraint orders_invoice_shape check (
  invoice is null
  or (jsonb_typeof(invoice) = 'object' and invoice->>'type' in ('individual', 'corporate'))
);

-- ---------------------------------------------------------------------------
-- create_order (v7) — v6 (0011) + the branch's order code + recipient + invoice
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
        recipient_name, recipient_phone, gift_note, delivery_note, invoice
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
        v_recipient_name, v_recipient_phone, v_gift_note, v_delivery_note, v_invoice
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
-- list_orders (v2) — v1 (0007) + p_search + recipient / invoice / member
-- (the old 6-argument function is dropped so calls can't be ambiguous;
-- update_order_status calls it with 6 arguments and gets p_search = null)
-- ---------------------------------------------------------------------------
drop function if exists public.list_orders(text[], date, date, int, int, text);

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
-- customer_order_json (v2) — v1 (0010) + the member's own recipient and notes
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

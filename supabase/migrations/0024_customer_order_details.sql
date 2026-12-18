-- Funda 1959 — Hesabım sipariş detayı, 2026-12-19.
-- Apply AFTER 0022 (0022 also redefines customer_order_json — applied later it
-- would drop the fields below). TEST project first (SQL editor). Safe to re-run.
--
--   * customer_order_json (v3) = 0022 + per item product_id / product_slug /
--     variant_id (Tekrar Sipariş Ver and the product photo), payment_status,
--     points_redeemed, invoice (the member's own invoice details) and
--     status_events (the statuses the order really went through, with their
--     time; never who changed them, never an admin note).
--   * Who may read: unchanged. list_customer_orders / get_customer_order (0010)
--     still return only rows where orders.customer_user_id = the signed-in
--     member's id (passed by the server from the verified session); the
--     functions stay service-role only. Guest orders are never linked by e-mail.
--   * customer_order_details_supported() lets the app see this migration is in.
--   No order, item, price or customer row is changed.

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
        'extras', i.extras, 'note', i.note) order by i.created_at, i.id)
      from order_items i where i.order_id = p_order.id), '[]'::jsonb),
    -- the statuses the order really went through, with their time (never who changed them)
    'status_events', coalesce((
      select jsonb_agg(jsonb_build_object('status', e.to_status, 'at', e.created_at) order by e.created_at, e.id)
      from order_status_events e where e.order_id = p_order.id), '[]'::jsonb)
  );
$$;

revoke all on function public.customer_order_json(public.orders) from public, anon, authenticated;
grant execute on function public.customer_order_json(public.orders) to service_role;

create or replace function public.customer_order_details_supported()
returns boolean
language sql
stable
as $$ select true $$;

revoke all on function public.customer_order_details_supported() from public, anon, authenticated;
grant execute on function public.customer_order_details_supported() to service_role;

notify pgrst, 'reload schema';

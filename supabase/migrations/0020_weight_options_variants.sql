-- Funda 1959 — gramaj (500 g / 750 g / 1 kg) and the products' own option
-- names (gerçek ürünlere geçiş, 2026-12-18).
-- Apply AFTER 0013 (catalog_products, order guard) and 0009 (product_prices),
-- TEST project first, by pasting into the SQL editor. Safe to re-run: create or
-- replace function / drop + add constraint / drop + create trigger.
--
-- The app side is src/lib/catalog/weight.ts and src/lib/pricing/prices.ts:
--   * a product sold by weight stores ONE price, its 1 kg price (size key
--     "1kg"). The customer chooses 500 g, 750 g or 1 kg; the 500 g and 750 g
--     prices are always worked out from the 1 kg price in force (a "Fiyatlar"
--     price for "1kg", else the catalog's), in kuruş, half a kuruş rounding up
--     (750 TL/kg -> 750 g = 562,50 TL). They are never stored: a product with a
--     "1kg" size may not also store "500g" / "750g", neither in `sizes` nor in
--     product_prices;
--   * until now the order guard (0013) accepted only a key listed in `sizes`,
--     so a 500 g / 750 g order of such a product was refused. Now it accepts
--     those two keys at exactly the worked-out price; everything else is as
--     before (published only, a listed size, its current price);
--   * an option may carry its own name ("Porsiyon", "250 g", "Büyük Boy (52
--     adet)"): `label`, 1–40 characters. Keys may be up to 40 characters
--     ("buyuk-boy-kutu-112-adet") in `sizes` and in product_prices;
--   * an option object holds only key, price and label.
-- Existing rows are checked again against the new rule (drop + add
-- constraint): a row that doesn't fit stops the migration, nothing changes.
-- Orders already placed are not touched (order_items keeps its own copy).

-- ---------------------------------------------------------------------------
-- price of a gram option from the 1 kg price — the same as weightPrice() in
-- src/lib/catalog/weight.ts: kuruş of the 1 kg price × grams / 1000, rounded
-- to the kuruş (half up), back to lira
-- ---------------------------------------------------------------------------
create or replace function public.catalog_weight_price(p_kg_price numeric, p_grams integer)
returns numeric
language sql
immutable
as $$
  select round(round(round(p_kg_price * 100) * p_grams / 1000.0) / 100, 2);
$$;

-- ---------------------------------------------------------------------------
-- shape check of `sizes`:
-- [{ "key": "1kg", "price": 750 }, { "key": "porsiyon", "price": 220, "label": "Porsiyon" }, …]
-- ---------------------------------------------------------------------------
create or replace function public.catalog_sizes_valid(p jsonb)
returns boolean
language sql
immutable
as $$
  select jsonb_typeof(p) = 'array'
     and jsonb_array_length(p) <= 6
     and not exists (
       select 1 from jsonb_array_elements(p) e
        where case
                when jsonb_typeof(e) <> 'object' then true
                else exists (select 1 from jsonb_object_keys(e) k where k not in ('key', 'price', 'label'))
                  or jsonb_typeof(e->'key') is distinct from 'string'
                  or (e->>'key') !~ '^([0-9a-z.-]{1,40})?$'
                  or (e ? 'label' and (jsonb_typeof(e->'label') is distinct from 'string'
                                       or length(btrim(e->>'label')) not between 1 and 40
                                       or e->>'label' <> btrim(e->>'label')))
                  or case jsonb_typeof(e->'price')
                       when 'number' then (e->>'price')::numeric <= 0
                                          or (e->>'price')::numeric > 100000
                                          or (e->>'price')::numeric <> round((e->>'price')::numeric, 2)
                       when 'null' then false
                       else e ? 'price' -- a string, object, … is wrong; no price key at all is a draft
                     end
              end)
     and (select count(distinct e->>'key') from jsonb_array_elements(p) e) = jsonb_array_length(p)
     and (not exists (select 1 from jsonb_array_elements(p) e where e->>'key' = '') or jsonb_array_length(p) = 1)
     -- sold by weight: 500 g and 750 g are worked out from the 1 kg price, never stored
     and not (p @> '[{"key": "1kg"}]' and (p @> '[{"key": "500g"}]' or p @> '[{"key": "750g"}]'));
$$;

-- every existing product checked again against the new rule
alter table public.catalog_products drop constraint if exists catalog_products_sizes_check;
alter table public.catalog_products add constraint catalog_products_sizes_check check (public.catalog_sizes_valid(sizes));

-- ---------------------------------------------------------------------------
-- order_items guard — 0013's rule plus the gram options of a product sold by
-- weight. A product added in the panel is ordered only while PUBLISHED, in one
-- of its sizes at its current price (a "Fiyatlar" price, else its catalog
-- price), or — with a "1kg" size — as 500 g / 750 g at the price worked out
-- from the 1 kg price in force. Code products (p1–p18) are not affected.
-- ---------------------------------------------------------------------------
create or replace function public.catalog_order_item_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p     catalog_products%rowtype;
  v_key   text := coalesce(nullif(new.variant_id, ''), '');
  v_size  jsonb;
  v_kg    jsonb;
  v_grams integer;
  v_price numeric;
begin
  select * into v_p from catalog_products where id = new.product_id;
  if not found then return new; end if;
  if v_p.status <> 'published' then raise exception 'product_unavailable'; end if;

  select e into v_size from jsonb_array_elements(v_p.sizes) e where e->>'key' = v_key;
  if v_size is not null then
    select pp.price into v_price from product_prices pp where pp.product_id = new.product_id and pp.variant_key = v_key;
    v_price := coalesce(v_price, (v_size->>'price')::numeric);
  else
    -- 500 g / 750 g: only for a product with a 1 kg price
    v_grams := case v_key when '500g' then 500 when '750g' then 750 end;
    select e into v_kg from jsonb_array_elements(v_p.sizes) e where e->>'key' = '1kg';
    if v_grams is null or v_kg is null then raise exception 'product_unavailable'; end if;
    select pp.price into v_price from product_prices pp where pp.product_id = new.product_id and pp.variant_key = '1kg';
    v_price := public.catalog_weight_price(coalesce(v_price, (v_kg->>'price')::numeric), v_grams);
  end if;

  if v_price is null or round(new.unit_price, 2) <> round(v_price, 2) then raise exception 'price_mismatch'; end if;
  return new;
end;
$$;

-- (the trigger order_items_catalog_guard from 0013 already calls this function)

-- ---------------------------------------------------------------------------
-- product_prices — keys up to 40 characters; no stored 500 g / 750 g price
-- for a product sold by weight (create_order compares a stored row with the
-- order's price, so such a row would make every 500 g / 750 g order fail)
-- ---------------------------------------------------------------------------
alter table public.product_prices drop constraint if exists product_prices_variant_key_format;
alter table public.product_prices add constraint product_prices_variant_key_format
  check (variant_key ~ '^[0-9a-z.-]{0,40}$');

create or replace function public.product_prices_weight_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.variant_key in ('500g', '750g')
     and exists (select 1 from catalog_products p where p.id = new.product_id and p.sizes @> '[{"key": "1kg"}]') then
    raise exception 'derived_weight_price';
  end if;
  return new;
end;
$$;

drop trigger if exists product_prices_weight_guard on public.product_prices;
create trigger product_prices_weight_guard
  before insert or update on public.product_prices
  for each row execute function public.product_prices_weight_guard();

-- ---------------------------------------------------------------------------
-- grants
-- ---------------------------------------------------------------------------
revoke all on function public.catalog_weight_price(numeric, integer) from public, anon, authenticated;
grant execute on function public.catalog_weight_price(numeric, integer) to service_role;
revoke all on function public.catalog_order_item_guard() from public, anon, authenticated;
revoke all on function public.product_prices_weight_guard() from public, anon, authenticated;

-- the API sees the change right away
notify pgrst, 'reload schema';

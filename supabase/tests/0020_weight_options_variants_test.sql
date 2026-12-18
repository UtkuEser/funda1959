-- Funda 1959 — Gramaj ve varyant adları (0020) rule tests.
-- Runs inside ONE transaction and ROLLS BACK at the end: nothing it creates is
-- kept (no product, photo row, price row or order). Paste into the SQL Editor
-- of the TEST project only (funda1959-test), after 0020 is applied. Every
-- check raises "FAIL: …" and stops on the first failure; "ok …" lines are
-- notices (the SQL Editor may not show them — no error at the end means every
-- check passed). Storage objects are not touched (only the registry rows).

begin;

do $$
begin
  if (select name from public.app_environment limit 1) is distinct from 'test' then
    raise exception 'DUR: bu test yalnızca funda1959-test içindir';
  end if;
end $$;

create function pg_temp.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then
    raise exception 'FAIL: %', p_label;
  end if;
  raise notice 'ok  %', p_label;
end $$;

create function pg_temp.raises(p_sql text, p_expected text, p_label text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm = p_expected
       or (p_expected = 'check_violation' and sqlstate = '23514') then
      raise notice 'ok  % (%)', p_label, p_expected;
      return;
    end if;
    raise exception 'FAIL: % — expected %, got %', p_label, p_expected, sqlerrm;
  end;
  raise exception 'FAIL: % — expected %, got no error', p_label, p_expected;
end $$;

create temp table t (k text primary key, v jsonb) on commit drop;

-- 1. price of a gram option (same as weightPrice() in src/lib/catalog/weight.ts) --
select pg_temp.ok(public.catalog_weight_price(750, 500) = 375.00 and public.catalog_weight_price(750, 750) = 562.50,
                  '750 TL/kg -> 500 g 375,00 / 750 g 562,50');
select pg_temp.ok(public.catalog_weight_price(1234.57, 500) = 617.29 and public.catalog_weight_price(1234.57, 750) = 925.93,
                  'kuruş: half a kuruş rounds up (617,285 -> 617,29; 925,9275 -> 925,93)');
select pg_temp.ok(public.catalog_weight_price(999.99, 750) = 749.99 and public.catalog_weight_price(1, 500) = 0.50,
                  'kuruş kept, never rounded to whole lira');
select pg_temp.ok(public.catalog_weight_price(800, 1000) = 800, '1000 g = the 1 kg price');

-- 2. shape of sizes ------------------------------------------------------------------
select pg_temp.ok(public.catalog_sizes_valid('[{"key":"porsiyon","price":220,"label":"Porsiyon"},{"key":"1kg","price":750}]'),
                  'an own option name (label) next to the 1 kg price');
select pg_temp.ok(public.catalog_sizes_valid('[{"key":"buyuk-boy-kutu-112-adet","price":1450,"label":"Büyük Boy Kutu (112 adet)"}]'),
                  'a key of 23 characters');
select pg_temp.ok(public.catalog_sizes_valid('[{"key":"","price":95,"label":"Adet"}]'), 'a single price with a name');
select pg_temp.ok(public.catalog_sizes_valid('[{"key":"500g","price":400}]'), 'an older product priced at 500 g only');
select pg_temp.ok(public.catalog_sizes_valid('[{"key":"4-6","price":null}]'), 'a draft may leave a price empty (as before)');
select pg_temp.ok(not public.catalog_sizes_valid('[{"key":"1kg","price":750},{"key":"500g","price":375}]'), '1 kg + a stored 500 g: refused');
select pg_temp.ok(not public.catalog_sizes_valid('[{"key":"1kg","price":750},{"key":"750g","price":560}]'), '1 kg + a stored 750 g: refused');
select pg_temp.ok(not public.catalog_sizes_valid(jsonb_build_array(jsonb_build_object('key', repeat('a', 41), 'price', 10))), 'a key over 40 characters: refused');
select pg_temp.ok(not public.catalog_sizes_valid('[{"key":"Büyük","price":10}]'), 'a key with capitals / Turkish letters: refused');
select pg_temp.ok(not public.catalog_sizes_valid(jsonb_build_array(jsonb_build_object('key', 'x', 'price', 10, 'label', repeat('a', 41)))), 'a name over 40 characters: refused');
select pg_temp.ok(not public.catalog_sizes_valid('[{"key":"x","price":10,"label":" Porsiyon"}]'), 'a name with spaces around it: refused');
select pg_temp.ok(not public.catalog_sizes_valid('[{"key":"x","price":10,"label":""}]'), 'an empty name: refused');
select pg_temp.ok(not public.catalog_sizes_valid('[{"key":"x","price":10,"label":5}]'), 'a name that is not text: refused');
select pg_temp.ok(not public.catalog_sizes_valid('[{"key":"x","price":10,"oldPrice":12}]'), 'any other property: refused');
select pg_temp.ok(not public.catalog_sizes_valid('[{"key":"x","price":10.005}]'), 'more than 2 decimals: refused (as before)');
select pg_temp.ok(not public.catalog_sizes_valid('[{"key":"x","price":10},{"key":"x","price":11}]'), 'a key twice: refused (as before)');
select pg_temp.ok(not public.catalog_sizes_valid('[1]'), 'an option that is not an object: refused');

-- 3. a product sold by weight, with an own option, published ------------------------
insert into t values ('img', public.catalog_register_image(jsonb_build_object(
  'actor_account', 'merkez', 'actor', 'Merkez Yönetim', 'client_upload_id', 'aaaaaaaa-0020-4000-8000-000000000001',
  'object_path', 'img/aaaaaaaa-0020-4000-8000-000000000001.webp', 'sha256', repeat('2', 64), 'mime', 'image/webp',
  'width', 1200, 'height', 1200, 'bytes', 250000)));
create function pg_temp.save(p_req text, p_slug text, p_sizes jsonb) returns jsonb language sql as $$
  select public.catalog_save_product(jsonb_build_object(
    'actor_account', 'merkez', 'actor', 'Merkez Yönetim', 'client_request_id', p_req, 'slug', p_slug,
    'fields', jsonb_build_object(
      'name', 'Sqltest ' || p_slug, 'category_slug', 'kuru-pasta',
      'short_description', 'Gramaj testi için geçici ürün', 'image_id', (select v->>'id' from t where k = 'img'),
      'sizes', p_sizes, 'branch_stock', '{"gop":true,"panora":true,"incek":true}'::jsonb)))
$$;
insert into t values ('kg', pg_temp.save('sqltest-0020-kg', 'sqltest-0020-kilo',
  '[{"key":"porsiyon","price":220,"label":"Porsiyon"},{"key":"1kg","price":750}]'));
insert into t values ('kg_pub', public.catalog_set_product_status(jsonb_build_object(
  'actor_account', 'merkez', 'actor', 'Merkez Yönetim', 'id', (select v->'product'->>'id' from t where k = 'kg'),
  'expected_version', 1, 'status', 'published')));
select pg_temp.ok((select v->>'status' = 'published' from t where k = 'kg_pub'), 'published with an own option name and a 1 kg price');
select pg_temp.ok((select sizes->0->>'label' = 'Porsiyon' from catalog_storefront_products where slug = 'sqltest-0020-kilo'),
                  'the option name reaches the storefront view');
select pg_temp.raises($q$select pg_temp.save('sqltest-0020-bad', 'sqltest-0020-bad', '[{"key":"1kg","price":750},{"key":"500g","price":375}]')$q$,
                      'check_violation', 'saving a stored 500 g next to the 1 kg price: refused');

-- an older product priced at 500 g only
insert into t values ('g5', pg_temp.save('sqltest-0020-500', 'sqltest-0020-yarim', '[{"key":"500g","price":400}]'));
select public.catalog_set_product_status(jsonb_build_object(
  'actor_account', 'merkez', 'actor', 'Merkez Yönetim', 'id', (select v->'product'->>'id' from t where k = 'g5'),
  'expected_version', 1, 'status', 'published'));

-- 4. orders --------------------------------------------------------------------------
insert into customers (full_name, phone, email) values ('Sqltest Kişi', '05551234567', 'sqltest-0020@example.com');
insert into orders (order_number, customer_id, delivery_type, delivery_date, delivery_time_slot, subtotal, total)
values ('SQLTEST-0020', (select id from customers where email = 'sqltest-0020@example.com' order by created_at desc limit 1),
        'pickup', current_date + 1, '10:00 – 11:00', 375, 375);
create function pg_temp.item(p_key text, p_variant text, p_price numeric) returns void language sql as $$
  insert into order_items (order_id, product_id, product_slug, product_name, variant_id, quantity, unit_price, total_price)
  values ((select id from orders where order_number = 'SQLTEST-0020'),
          coalesce((select v->'product'->>'id' from t where k = p_key), p_key), 'x', 'x', p_variant, 1, p_price, p_price)
$$;
select pg_temp.item('kg', '1kg', 750);
select pg_temp.ok(true, '1 kg at its price -> accepted');
select pg_temp.item('kg', '500g', 375);
select pg_temp.ok(true, '500 g at the worked-out price (375,00) -> accepted');
select pg_temp.item('kg', '750g', 562.50);
select pg_temp.ok(true, '750 g at the worked-out price (562,50) -> accepted');
select pg_temp.item('kg', 'porsiyon', 220);
select pg_temp.ok(true, 'own option (Porsiyon) at its price -> accepted');
select pg_temp.raises($q$select pg_temp.item('kg', '500g', 376)$q$, 'price_mismatch', '500 g at a made-up price');
select pg_temp.raises($q$select pg_temp.item('kg', '750g', 562)$q$, 'price_mismatch', '750 g rounded to whole lira');
select pg_temp.raises($q$select pg_temp.item('kg', '250g', 187.5)$q$, 'product_unavailable', 'a gram option that is not offered (250 g)');
select pg_temp.raises($q$select pg_temp.item('kg', '1.5kg', 1125)$q$, 'product_unavailable', '1,5 kg (no longer sold)');
select pg_temp.raises($q$select pg_temp.item('kg', null, 750)$q$, 'product_unavailable', 'no option chosen');

-- a "Fiyatlar" price for 1 kg moves 500 g / 750 g with it
insert into product_prices (product_id, variant_key, price, updated_by)
values ((select v->'product'->>'id' from t where k = 'kg'), '1kg', 820.40, 'Merkez Yönetim');
select pg_temp.item('kg', '500g', 410.20);
select pg_temp.ok(true, '"Fiyatlar" 1 kg price 820,40 -> 500 g 410,20 accepted');
select pg_temp.item('kg', '750g', 615.30);
select pg_temp.ok(true, '"Fiyatlar" 1 kg price 820,40 -> 750 g 615,30 accepted');
select pg_temp.raises($q$select pg_temp.item('kg', '500g', 375)$q$, 'price_mismatch', '500 g at the old catalog-based price');

-- product_prices: no stored 500 g / 750 g for a product sold by weight; long keys fit
select pg_temp.raises($q$insert into product_prices (product_id, variant_key, price, updated_by)
                        values ((select v->'product'->>'id' from t where k = 'kg'), '500g', 400, 'Merkez Yönetim')$q$,
                      'derived_weight_price', 'a stored 500 g price for a product sold by weight');
select pg_temp.raises($q$update product_prices set variant_key = '750g'
                        where product_id = (select v->'product'->>'id' from t where k = 'kg') and variant_key = '1kg'$q$,
                      'derived_weight_price', 'renaming a price row to 750 g');
insert into product_prices (product_id, variant_key, price, updated_by)
values ((select v->'product'->>'id' from t where k = 'kg'), 'porsiyon', 230, 'Merkez Yönetim');
select pg_temp.item('kg', 'porsiyon', 230);
select pg_temp.ok(true, 'own option with a "Fiyatlar" price -> accepted');
insert into product_prices (product_id, variant_key, price, updated_by) values ('p999', 'buyuk-boy-kutu-112-adet', 10, 'Merkez Yönetim');
select pg_temp.ok(true, 'a price key of 23 characters fits');
select pg_temp.raises($q$insert into product_prices (product_id, variant_key, price, updated_by) values ('p998', repeat('a', 41), 10, 'Merkez Yönetim')$q$,
                      'check_violation', 'a price key over 40 characters');

-- the older 500 g-only product: as before
select pg_temp.item('g5', '500g', 400);
select pg_temp.ok(true, '500 g-only product at its stored price -> accepted');
select pg_temp.raises($q$select pg_temp.item('g5', '750g', 600)$q$, 'product_unavailable', '750 g of a product without a 1 kg price');

-- code products are not affected
select pg_temp.item('p999', '500g', 1);
select pg_temp.ok(true, 'a code product id (p999): this guard does not apply');
select pg_temp.ok((select count(*) = 9 from order_items where order_id = (select id from orders where order_number = 'SQLTEST-0020')),
                  'every accepted line was stored, every refused one was not');

-- 5. access --------------------------------------------------------------------------
select pg_temp.ok(not has_function_privilege('anon', 'public.catalog_weight_price(numeric, integer)', 'execute')
                  and not has_function_privilege('authenticated', 'public.catalog_weight_price(numeric, integer)', 'execute')
                  and has_function_privilege('service_role', 'public.catalog_weight_price(numeric, integer)', 'execute'),
                  'anon / authenticated: no access; service role: yes');
select pg_temp.ok(exists (select 1 from pg_trigger where tgname = 'order_items_catalog_guard' and not tgisinternal)
                  and exists (select 1 from pg_trigger where tgname = 'product_prices_weight_guard' and not tgisinternal),
                  'both guards in place');

do $$ begin raise notice 'ALL GRAMAJ / VARIANT CHECKS PASSED'; end $$;

rollback;

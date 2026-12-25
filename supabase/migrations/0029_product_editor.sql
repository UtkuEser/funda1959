-- Funda 1959 — ürün yönetim paneli: yeni ürün alanları, tek kayıt, değişiklik kaydı, 2026-12-25.
-- Apply AFTER 0027 (campaign_products) and 0028 (product_badges); any order with
-- 0026. TEST project first (SQL editor). Safe to re-run.
--
--   * product_details gets the fields that lived in the code or nowhere: long
--     description, storage, information and delivery texts, the business's own
--     allergens, sales unit, default option, options taken off sale, extra and
--     option photos, order options, delivery type, display order, SEO texts and
--     the main photo's alt text. All of them start EMPTY: an empty field means
--     "as the site does it today".
--   * product_editor_state(id) / save_product_editor(p_payload): everything the
--     panel edits of one product, read and saved together. Only the fields that
--     were changed are sent and written; each is compared with what the panel had
--     read, so a change somebody else made meanwhile is never overwritten. One
--     transaction: all or nothing. Only for actor_account = 'merkez'.
--   * product_change_log: who changed what and when, with the value before — also
--     for changes made in the price list, by Excel or in Şube Stokları.
--   * product_storefront_extras: the new fields come along in `content` — still one
--     read for the whole catalog.
--   * a photo used as an extra or option photo is never cleaned up; a product may
--     have 12 options (was 6).
--   No product, price, stock, category, text, photo, badge, campaign or order is touched.

do $$
begin
  if to_regprocedure('public.set_product_campaigns(jsonb)') is null then
    raise exception 'Önce 0027_campaign_products.sql uygulanmalı.';
  end if;
  if to_regprocedure('public.save_product_badges(jsonb)') is null then
    raise exception 'Önce 0028_product_badges.sql uygulanmalı.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- product_details — the new fields
-- ---------------------------------------------------------------------------
alter table public.product_details add column if not exists long_description   text;
alter table public.product_details add column if not exists storage_info       text;
alter table public.product_details add column if not exists info_note          text;
alter table public.product_details add column if not exists delivery_note      text;
alter table public.product_details add column if not exists custom_contains    text[]  not null default '{}';
alter table public.product_details add column if not exists custom_may_contain text[]  not null default '{}';
alter table public.product_details add column if not exists sales_unit         text;
alter table public.product_details add column if not exists default_option     text;
alter table public.product_details add column if not exists paused_sizes       jsonb   not null default '[]'::jsonb;
alter table public.product_details add column if not exists gallery            jsonb   not null default '[]'::jsonb;
alter table public.product_details add column if not exists image_alt          text;
alter table public.product_details add column if not exists candle             boolean;
alter table public.product_details add column if not exists card               boolean;
alter table public.product_details add column if not exists order_note         boolean;
alter table public.product_details add column if not exists delivery_type      text;
alter table public.product_details add column if not exists display_order      integer;
alter table public.product_details add column if not exists seo_title          text;
alter table public.product_details add column if not exists seo_description    text;

comment on column public.product_details.default_option is 'Seçili gelen seçenek (sizes.key, 500g / 750g dahil). Boş: otomatik (yalnız gramajlı üründe 1 kg).';
comment on column public.product_details.paused_sizes is 'Satıştan kaldırılan seçenekler (adı ve fiyatıyla); sizes içinde olmadıkları için hiçbir yerde satılmazlar.';
comment on column public.product_details.gallery is 'Ek görseller, sırayla: [{"image": uuid, "alt": metin|null, "option": seçenek|null}]. option doluysa yalnız o seçenekte gösterilir.';
comment on column public.product_details.candle is 'Mum seçeneği. Boş: kategoriye göre otomatik.';
comment on column public.product_details.card is 'Kutlama kartı ve mesajı. Boş: kategoriye göre otomatik.';
comment on column public.product_details.order_note is 'Ürün notu alanı. Boş: otomatik.';
comment on column public.product_details.delivery_type is 'Boş: adrese ve mağazadan; address: yalnız adrese; pickup: yalnız mağazadan.';
comment on column public.product_details.display_order is 'Gösterim sırası: küçük sayı önce; boş olanlar bugünkü sırayla sonra gelir.';

-- a list of the business's own allergen names: 2–60 characters each, none twice, at most 12
create or replace function public.product_own_allergens_ok(p text[])
returns boolean
language sql
immutable
as $$
  select coalesce(cardinality(p), 0) <= 12
    and coalesce(bool_and(x is not null and x = btrim(x) and length(x) between 2 and 60), true)
    and count(*) = count(distinct lower(x))
  from unnest(p) x;
$$;

-- the extra photos: known keys only, a uuid each, no photo twice for the same option, at most 40
create or replace function public.product_gallery_ok(p jsonb)
returns boolean
language sql
immutable
as $$
  select case when jsonb_typeof(p) <> 'array' then false else
    jsonb_array_length(p) <= 40
    and not exists (
      select 1 from jsonb_array_elements(p) e
       where case when jsonb_typeof(e) <> 'object' then true else
               exists (select 1 from jsonb_object_keys(e) k where k not in ('image', 'alt', 'option'))
               or coalesce(e->>'image', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
               or coalesce(jsonb_typeof(e->'alt'), 'null') not in ('string', 'null')
               or length(coalesce(e->>'alt', '')) > 160
               or coalesce(jsonb_typeof(e->'option'), 'null') not in ('string', 'null')
               or coalesce(e->>'option', 'x') !~ '^[0-9a-z.-]{1,40}$'
             end)
    and (select count(*) = count(distinct (e->>'image', coalesce(e->>'option', ''))) from jsonb_array_elements(p) e)
  end;
$$;

-- a product may have 12 options (0020: 6); every other rule as in 0020
create or replace function public.catalog_sizes_valid(p jsonb)
returns boolean
language sql
immutable
as $$
  select jsonb_typeof(p) = 'array'
     and jsonb_array_length(p) <= 12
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

alter table public.product_details drop constraint if exists product_details_editor_texts_check;
alter table public.product_details add constraint product_details_editor_texts_check
  check ((long_description is null or (length(btrim(long_description)) > 0 and length(long_description) <= 4000))
     and (storage_info     is null or (length(btrim(storage_info)) > 0     and length(storage_info) <= 1000))
     and (info_note        is null or (length(btrim(info_note)) > 0        and length(info_note) <= 1000))
     and (delivery_note    is null or (length(btrim(delivery_note)) > 0    and length(delivery_note) <= 1000))
     and (sales_unit       is null or (length(btrim(sales_unit)) > 0       and length(sales_unit) <= 20))
     and (image_alt        is null or (length(btrim(image_alt)) > 0        and length(image_alt) <= 160))
     and (seo_title        is null or (length(btrim(seo_title)) > 0        and length(seo_title) <= 120))
     and (seo_description  is null or (length(btrim(seo_description)) > 0  and length(seo_description) <= 320)));
alter table public.product_details drop constraint if exists product_details_editor_values_check;
alter table public.product_details add constraint product_details_editor_values_check
  check ((default_option is null or default_option ~ '^[0-9a-z.-]{1,40}$')
     and (delivery_type is null or delivery_type in ('address', 'pickup'))
     and (display_order is null or display_order between 1 and 9999)
     and public.catalog_sizes_valid(paused_sizes)
     and public.product_gallery_ok(gallery));
-- own allergens follow the others: only on a declared product, never in both lists
alter table public.product_details drop constraint if exists product_details_own_allergens_check;
alter table public.product_details add constraint product_details_own_allergens_check
  check (public.product_own_allergens_ok(custom_contains)
     and public.product_own_allergens_ok(custom_may_contain)
     and not (custom_contains && custom_may_contain)
     and (allergen_status = 'declared' or (cardinality(custom_contains) = 0 and cardinality(custom_may_contain) = 0)));

-- ---------------------------------------------------------------------------
-- catalog_claim_orphan_images — as in 0013, but a photo used as an extra or
-- option photo is in use too
-- ---------------------------------------------------------------------------
create or replace function public.catalog_claim_orphan_images(p_actor_account text, p_min_age_minutes integer)
returns text[]
language plpgsql
security definer
set search_path = public
as $$
declare
  v_paths text[];
begin
  if p_actor_account is distinct from 'merkez' then raise exception 'forbidden'; end if;
  with gone as (
    delete from catalog_product_images i
     where i.created_at <= now() - make_interval(mins => greatest(coalesce(p_min_age_minutes, 1440), 0))
       and not exists (select 1 from catalog_products p where p.image_id = i.id)
       and not exists (select 1 from product_details d
                        where d.gallery <> '[]'::jsonb
                          and d.gallery @> jsonb_build_array(jsonb_build_object('image', i.id::text)))
    returning i.object_path
  )
  select coalesce(array_agg(object_path order by object_path), '{}') into v_paths from gone;
  return v_paths;
end;
$$;

-- ---------------------------------------------------------------------------
-- read view (server only) — columns as 0028, then `content`: the new fields that
-- are filled in (null when none is, as for every product today)
-- ---------------------------------------------------------------------------
create or replace view public.product_storefront_extras
with (security_invoker = true) as
with t as (
  select a.product_id,
         (array_agg(pt.id order by pt.sort_order, pt.name))[1] as tag_id,
         (array_agg(pt.name order by pt.sort_order, pt.name))[1] as tag_name,
         max(a.updated_at) as updated_at,
         jsonb_agg(jsonb_build_object('name', pt.name, 'seed_key', pt.seed_key)
                   || case when pt.seed_key = 'world-flavours'
                        then jsonb_build_object('country', a.country, 'note', a.note, 'position', a.position)
                        else '{}'::jsonb end
                   order by pt.sort_order, pt.name) as tags
  from public.product_tag_assignments a
  join public.product_tags pt on pt.id = a.tag_id and pt.is_active
  group by a.product_id
)
select coalesce(d.product_id, t.product_id) as product_id,
       d.product_code,
       d.ingredients,
       coalesce(d.allergen_status, 'unknown') as allergen_status,
       coalesce(d.allergens_contains, '{}') as allergens_contains,
       coalesce(d.allergens_may_contain, '{}') as allergens_may_contain,
       coalesce(d.nuts_contains, '{}') as nuts_contains,
       coalesce(d.nuts_may_contain, '{}') as nuts_may_contain,
       d.lactose,
       d.allergen_warning,
       coalesce(d.version, 0) as version,
       t.tag_id,
       t.tag_name,
       greatest(d.updated_at, t.updated_at) as updated_at,
       coalesce(t.tags, '[]'::jsonb) as tags,
       nullif(jsonb_strip_nulls(jsonb_build_object(
         'longDescription', d.long_description,
         'storageInfo', d.storage_info,
         'infoNote', d.info_note,
         'deliveryNote', d.delivery_note,
         'customContains', case when cardinality(d.custom_contains) > 0 then to_jsonb(d.custom_contains) end,
         'customMayContain', case when cardinality(d.custom_may_contain) > 0 then to_jsonb(d.custom_may_contain) end,
         'salesUnit', d.sales_unit,
         'defaultOption', d.default_option,
         'imageAlt', d.image_alt,
         'candle', d.candle,
         'card', d.card,
         'orderNote', d.order_note,
         'deliveryType', d.delivery_type,
         'displayOrder', d.display_order,
         'seoTitle', d.seo_title,
         'seoDescription', d.seo_description,
         'gallery', case when d.gallery <> '[]'::jsonb then (
             select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('path', i.object_path, 'alt', g.e->>'alt', 'option', g.e->>'option')) order by g.ord)
               from jsonb_array_elements(d.gallery) with ordinality g(e, ord)
               join public.catalog_product_images i on i.id = (g.e->>'image')::uuid) end
       )), '{}'::jsonb) as content
from public.product_details d
full join t on t.product_id = d.product_id;

revoke all on table public.product_storefront_extras from public, anon, authenticated;
grant select on public.product_storefront_extras to service_role;

-- ---------------------------------------------------------------------------
-- product_change_log — who, when, which field, the value before and after.
-- Written by triggers, so every way of changing a product leaves its line.
-- ---------------------------------------------------------------------------
create table if not exists public.product_change_log (
  id         bigint      generated always as identity primary key,
  product_id text        not null,
  source     text        not null,
  field      text        not null,
  old_value  jsonb,
  new_value  jsonb,
  changed_by text        not null,
  changed_at timestamptz not null default now()
);

comment on table public.product_change_log is 'Ürün değişiklik kaydı: kim, ne zaman, hangi alan, önceki ve yeni değer. Yalnız tetikleyiciler yazar.';
create index if not exists product_change_log_product_idx on public.product_change_log (product_id, id desc);

alter table public.product_change_log enable row level security;
revoke all on table public.product_change_log from public, anon, authenticated, service_role;
grant select on public.product_change_log to service_role;

create or replace function public.product_change_log_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  v_new jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  v_row jsonb := v_old || v_new;
  -- the panel's save says who acts; otherwise the row does (a removed row can't)
  v_by  text := coalesce(nullif(current_setting('funda.actor', true), ''), v_new->>'updated_by', 'bilinmiyor');
begin
  if tg_table_name = 'catalog_products' and tg_op = 'INSERT' then
    insert into product_change_log (product_id, source, field, new_value, changed_by)
    values (v_new->>'id', tg_table_name, 'created', v_new->'name', v_by);
    return null;
  end if;
  -- a product being created: its first values are not changes
  if current_setting('funda.new_product', true) = 'on' then return null; end if;

  if tg_table_name = 'product_prices' then
    if v_old->'price' is distinct from v_new->'price' then
      insert into product_change_log (product_id, source, field, old_value, new_value, changed_by)
      values (v_row->>'product_id', tg_table_name, 'price:' || (v_row->>'variant_key'), v_old->'price', v_new->'price', v_by);
    end if;
  elsif tg_table_name = 'branch_product_status' then
    if tg_op = 'UPDATE' and v_old->'is_active' is distinct from v_new->'is_active' then
      insert into product_change_log (product_id, source, field, old_value, new_value, changed_by)
      values (v_row->>'product_id', tg_table_name, 'stock:' || (v_row->>'branch_slug'), v_old->'is_active', v_new->'is_active', v_by);
    end if;
  elsif tg_table_name = 'product_tag_assignments' then
    if v_old->'country' is distinct from v_new->'country' or v_old->'note' is distinct from v_new->'note' or tg_op <> 'UPDATE' then
      insert into product_change_log (product_id, source, field, old_value, new_value, changed_by)
      select v_row->>'product_id', tg_table_name, 'label',
             case when tg_op <> 'INSERT' then jsonb_strip_nulls(jsonb_build_object('name', n.name, 'country', v_old->'country', 'note', v_old->'note')) end,
             case when tg_op <> 'DELETE' then jsonb_strip_nulls(jsonb_build_object('name', n.name, 'country', v_new->'country', 'note', v_new->'note')) end,
             v_by
        from (select coalesce((select t.name from product_tags t where t.id = (v_row->>'tag_id')::uuid), v_row->>'tag_id') as name) n;
    end if;
  else
    insert into product_change_log (product_id, source, field, old_value, new_value, changed_by)
    select v_row->>(case tg_table_name when 'catalog_products' then 'id' else 'product_id' end), tg_table_name, k,
           nullif(v_old->k, 'null'::jsonb), nullif(v_new->k, 'null'::jsonb), v_by
      from jsonb_object_keys(v_row) k
     where v_old->k is distinct from v_new->k
       and k <> all (array['id', 'product_id', 'version', 'client_request_id', 'created_at', 'created_by', 'updated_at', 'updated_by',
                           'published_at', 'published_by', 'unpublished_at', 'unpublished_by'])
       -- once published the branches' own rows count, and they leave their own lines
       and not (k = 'branch_stock' and v_new->>'published_at' is not null)
       -- a first details row: its empty fields are not changes
       and not (tg_op = 'INSERT' and coalesce(v_new->k, 'null'::jsonb) in ('null'::jsonb, '[]'::jsonb, '{}'::jsonb, '"unknown"'::jsonb));
  end if;
  return null;
end;
$$;

drop trigger if exists catalog_products_change_log on public.catalog_products;
create trigger catalog_products_change_log after insert or update on public.catalog_products
  for each row execute function public.product_change_log_row();
drop trigger if exists product_details_change_log on public.product_details;
create trigger product_details_change_log after insert or update on public.product_details
  for each row execute function public.product_change_log_row();
drop trigger if exists product_prices_change_log on public.product_prices;
create trigger product_prices_change_log after insert or update or delete on public.product_prices
  for each row execute function public.product_change_log_row();
drop trigger if exists product_tag_assignments_change_log on public.product_tag_assignments;
create trigger product_tag_assignments_change_log after insert or update or delete on public.product_tag_assignments
  for each row execute function public.product_change_log_row();
drop trigger if exists branch_product_status_change_log on public.branch_product_status;
create trigger branch_product_status_change_log after update on public.branch_product_status
  for each row execute function public.product_change_log_row();

-- ---------------------------------------------------------------------------
-- product_editor_state — one product as the panel edits it.
--   fields: what can be changed (save_product_editor takes the same names)
--   meta:   what is only shown
-- An option's price is the one in effect: a price set in the list
-- (product_prices) before the catalog's own.
-- ---------------------------------------------------------------------------
create or replace function public.product_editor_state(p_id text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'fields',
    jsonb_build_object(
      'name', p.name,
      'categorySlug', p.category_slug,
      'shortDescription', p.short_description,
      'longDescription', d.long_description,
      'published', p.status = 'published',
      'displayOrder', d.display_order,
      'isNew', p.is_new,
      'isGift', p.is_gift,
      'productCode', d.product_code,
      'ingredients', d.ingredients,
      'allergens', jsonb_build_object(
        'status', coalesce(d.allergen_status, 'unknown'),
        'contains', to_jsonb(coalesce(d.allergens_contains, '{}')),
        'mayContain', to_jsonb(coalesce(d.allergens_may_contain, '{}')),
        'nutsContain', to_jsonb(coalesce(d.nuts_contains, '{}')),
        'nutsMayContain', to_jsonb(coalesce(d.nuts_may_contain, '{}')),
        'customContains', to_jsonb(coalesce(d.custom_contains, '{}')),
        'customMayContain', to_jsonb(coalesce(d.custom_may_contain, '{}')),
        'lactose', d.lactose,
        'warning', d.allergen_warning),
      'allergenNote', p.allergens,
      'storageInfo', d.storage_info,
      'infoNote', d.info_note)
    || jsonb_build_object(
      'salesUnit', d.sales_unit,
      'options', coalesce((
        select jsonb_agg(jsonb_build_object('key', o.e->>'key', 'label', o.e->'label', 'price', coalesce(to_jsonb(pp.price), o.e->'price'), 'on', o.is_on)
                         order by o.is_on desc, o.ord)
          from (select s.e, s.ord, true as is_on from jsonb_array_elements(p.sizes) with ordinality s(e, ord)
                union all
                select s.e, s.ord, false from jsonb_array_elements(coalesce(d.paused_sizes, '[]'::jsonb)) with ordinality s(e, ord)
                 where not p.sizes @> jsonb_build_array(jsonb_build_object('key', s.e->>'key'))) o
          left join product_prices pp on pp.product_id = p.id and pp.variant_key = o.e->>'key'), '[]'::jsonb),
      'defaultOption', d.default_option,
      'imageId', p.image_id,
      'imageAlt', d.image_alt,
      'gallery', coalesce((
        select jsonb_agg(jsonb_build_object('image', g.e->>'image', 'alt', g.e->>'alt', 'option', g.e->>'option') order by g.ord)
          from jsonb_array_elements(d.gallery) with ordinality g(e, ord)), '[]'::jsonb),
      'labelIds', coalesce((
        select jsonb_agg(a.tag_id order by a.tag_id) from product_tag_assignments a join product_tags t on t.id = a.tag_id
         where a.product_id = p.id and (t.seed_key is null or t.seed_key not in ('chef-signature', 'world-flavours', 'best-seller'))), '[]'::jsonb),
      'badges', (select jsonb_build_object('chef', b->'chef', 'bestseller', b->'bestseller', 'world', b->'world') from product_badges(p.id) b),
      'campaignIds', coalesce((select jsonb_agg(cp.campaign_id order by cp.campaign_id) from campaign_products cp where cp.product_id = p.id), '[]'::jsonb),
      'cakeMessage', p.cake_message,
      'card', d.card,
      'candle', d.candle,
      'orderNote', d.order_note,
      'deliveryType', d.delivery_type,
      'deliveryNote', d.delivery_note,
      'branchStock', p.branch_stock || case when p.published_at is null then '{}'::jsonb else coalesce((
        select jsonb_object_agg(s.branch_slug, s.is_active) from branch_product_status s where s.product_id = p.id), '{}'::jsonb) end,
      'seoTitle', d.seo_title,
      'seoDescription', d.seo_description),
    'meta', jsonb_build_object(
      'id', p.id, 'slug', p.slug, 'slugLocked', p.published_at is not null, 'status', p.status,
      'createdAt', p.created_at, 'createdBy', p.created_by,
      'updatedAt', greatest(p.updated_at, d.updated_at),
      'updatedBy', case when d.updated_at > p.updated_at then d.updated_by else p.updated_by end,
      'publishedAt', p.published_at,
      -- the photos' object paths, by id
      'images', coalesce((
        select jsonb_object_agg(i.id, i.object_path) from catalog_product_images i
         where i.id = p.image_id
            or i.id in (select (g->>'image')::uuid from jsonb_array_elements(d.gallery) g)), '{}'::jsonb)))
  from catalog_products p
  left join product_details d on d.product_id = p.id
  where p.id = p_id;
$$;

-- ---------------------------------------------------------------------------
-- save_product_editor — a new product, or the changed fields of one
-- p_payload: { actor_account, actor,
--              id?: text                  -- left out: a new product (a draft)
--              client_request_id?: text   -- required for a new one; the same id twice: one product
--              slugs?: [text, ...]        -- addresses to try, for a product never published
--              from: { field: value, … }  -- what the panel had read, for each field in `to`
--              to:   { field: value, … } }
-- Refusals: forbidden, not_found, invalid_fields, invalid_request_id,
--   slug_taken, image_not_found, code_taken, incomplete, tag_not_found,
--   country_required, version_conflict (detail: the field).
-- Returns product_editor_state(id) plus { duplicate }.
-- ---------------------------------------------------------------------------
create or replace function public.save_product_editor(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor    text := nullif(btrim(coalesce(p_payload->>'actor', '')), '');
  v_id       text := nullif(btrim(coalesce(p_payload->>'id', '')), '');
  v_req      text := btrim(coalesce(p_payload->>'client_request_id', ''));
  v_from     jsonb := coalesce(p_payload->'from', '{}'::jsonb);
  v_to       jsonb := coalesce(p_payload->'to', '{}'::jsonb);
  v_new      boolean := false;
  v_cur      jsonb;
  v_row      catalog_products%rowtype;
  v_det      product_details%rowtype;
  v_key      text;
  v_slug     text;
  v_sizes    jsonb;
  v_paused   jsonb;
  v_allergen jsonb := p_payload->'to'->'allergens';
  v_badges   jsonb;
begin
  if p_payload->>'actor_account' is distinct from 'merkez' or v_actor is null then raise exception 'forbidden'; end if;
  if jsonb_typeof(v_from) <> 'object' or jsonb_typeof(v_to) <> 'object' then raise exception 'invalid_fields'; end if;
  perform set_config('funda.actor', v_actor, true);

  if v_id is null then
    if length(v_req) not between 8 and 80 then raise exception 'invalid_request_id'; end if;
    -- the same request twice (retry, double click): the product the first one made, nothing written again
    perform pg_advisory_xact_lock(hashtextextended('catalog_product_request:' || v_req, 0));
    select * into v_row from catalog_products where client_request_id = v_req;
    if found then return product_editor_state(v_row.id) || '{"duplicate": true}'::jsonb; end if;
    select s into v_slug from jsonb_array_elements_text(coalesce(p_payload->'slugs', '[]'::jsonb)) with ordinality x(s, ord)
     where not exists (select 1 from catalog_products where slug = s) order by ord limit 1;
    if v_slug is null then raise exception 'slug_taken'; end if;
    v_new := true;
    perform set_config('funda.new_product', 'on', true);
    begin
      insert into catalog_products (id, slug, name, client_request_id, created_by, updated_by)
      values ('n' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), v_slug, btrim(coalesce(v_to->>'name', '')), v_req, v_actor, v_actor)
      returning * into v_row;
    exception
      when unique_violation then raise exception 'slug_taken';
      when check_violation then raise exception 'invalid_fields';
    end;
    v_id := v_row.id;
  else
    -- one save at a time per product; the badges' own save waits here too
    select * into v_row from catalog_products where id = v_id for update;
    if not found then raise exception 'not_found'; end if;
    perform 1 from product_details where product_id = v_id for update;
    perform pg_advisory_xact_lock(hashtextextended('product-badges:' || v_id, 0));
  end if;

  v_cur := product_editor_state(v_id)->'fields';
  for v_key in select jsonb_object_keys(v_to) loop
    if not v_cur ? v_key then raise exception 'invalid_fields'; end if;
    -- somebody changed this field after the panel read it: theirs is not overwritten
    if not v_new and v_cur->v_key is distinct from v_from->v_key then
      raise exception 'version_conflict' using detail = v_key;
    end if;
  end loop;
  select * into v_det from product_details where product_id = v_id;

  begin
    if v_to ? 'options' then
      -- on sale: `sizes`; off sale: kept apart, where nothing that sells can see them.
      -- A price that wasn't changed keeps the catalog price it has (the list may show another one in effect).
      select coalesce(jsonb_agg(q.item order by q.ord) filter (where q.is_on), '[]'::jsonb),
             coalesce(jsonb_agg(q.item order by q.ord) filter (where not q.is_on), '[]'::jsonb)
        into v_sizes, v_paused
        from (
          select x.ord, coalesce((x.e->>'on')::boolean, true) as is_on,
                 jsonb_strip_nulls(jsonb_build_object('key', x.e->>'key', 'label', nullif(btrim(coalesce(x.e->>'label', '')), '')))
                 || jsonb_build_object('price', case when was.e is not null and own.e is not null and was.e->'price' is not distinct from x.e->'price'
                                                     then own.e->'price' else x.e->'price' end) as item
            from jsonb_array_elements(v_to->'options') with ordinality x(e, ord)
            left join lateral (select o as e from jsonb_array_elements(v_cur->'options') o where o->>'key' = x.e->>'key' limit 1) was on true
            left join lateral (select s as e from jsonb_array_elements(v_row.sizes || coalesce(v_det.paused_sizes, '[]'::jsonb)) s
                                where s->>'key' = x.e->>'key' limit 1) own on true
        ) q;
      if not catalog_sizes_valid(v_sizes) then raise exception 'invalid_fields'; end if;
      -- a price set in the list follows a change made here (else the site would go on with the old one)
      update product_prices pp set price = (o->>'price')::numeric, updated_by = v_actor
        from jsonb_array_elements(v_to->'options') o
       where pp.product_id = v_id and pp.variant_key = o->>'key'
         and jsonb_typeof(o->'price') = 'number' and pp.price <> (o->>'price')::numeric;
    end if;

    if v_to ?| array['name', 'categorySlug', 'shortDescription', 'isNew', 'isGift', 'allergenNote', 'options', 'imageId', 'cakeMessage', 'branchStock'] then
      -- the address follows the name only until the product is published the first time
      v_slug := v_row.slug;
      if v_to ? 'name' and not v_new and v_row.published_at is null and jsonb_array_length(coalesce(p_payload->'slugs', '[]'::jsonb)) > 0
         and not (p_payload->'slugs') ? v_row.slug then
        select s into v_slug from jsonb_array_elements_text(p_payload->'slugs') with ordinality x(s, ord)
         where not exists (select 1 from catalog_products where slug = s and id <> v_id) order by ord limit 1;
        if v_slug is null then raise exception 'slug_taken'; end if;
      end if;
      update catalog_products set
        slug = v_slug,
        name = case when v_to ? 'name' then btrim(v_to->>'name') else name end,
        category_slug = case when v_to ? 'categorySlug' then nullif(v_to->>'categorySlug', '') else category_slug end,
        short_description = case when v_to ? 'shortDescription' then btrim(coalesce(v_to->>'shortDescription', '')) else short_description end,
        is_new = case when v_to ? 'isNew' then (v_to->>'isNew')::boolean else is_new end,
        is_gift = case when v_to ? 'isGift' then (v_to->>'isGift')::boolean else is_gift end,
        allergens = case when v_to ? 'allergenNote' then nullif(btrim(coalesce(v_to->>'allergenNote', '')), '') else allergens end,
        sizes = case when v_to ? 'options' then v_sizes else sizes end,
        image_id = case when v_to ? 'imageId' then nullif(v_to->>'imageId', '')::uuid else image_id end,
        cake_message = case when v_to ? 'cakeMessage' then (v_to->>'cakeMessage')::boolean else cake_message end,
        branch_stock = case when v_to ? 'branchStock' then v_to->'branchStock' else branch_stock end,
        version = version + 1,
        updated_by = v_actor
      where id = v_id
      returning * into v_row;
      -- after the first publish the branches' own rows are the stock
      if v_to ? 'branchStock' and v_row.published_at is not null then
        insert into branch_product_status (branch_slug, product_id, is_active, updated_by)
        select e.key, v_id, e.value::boolean, v_actor from jsonb_each_text(v_to->'branchStock') e
        on conflict (branch_slug, product_id) do update
          set is_active = excluded.is_active, updated_by = excluded.updated_by
          where branch_product_status.is_active is distinct from excluded.is_active;
      end if;
    end if;

    if v_to ?| array['longDescription', 'displayOrder', 'productCode', 'ingredients', 'allergens', 'storageInfo', 'infoNote', 'salesUnit', 'options',
                     'defaultOption', 'imageAlt', 'gallery', 'card', 'candle', 'orderNote', 'deliveryType', 'deliveryNote', 'seoTitle', 'seoDescription'] then
      if exists (select 1 from jsonb_array_elements(case when v_to ? 'gallery' then v_to->'gallery' else '[]'::jsonb end) g
                  where not exists (select 1 from catalog_product_images i where i.id::text = g->>'image')) then
        raise exception 'image_not_found';
      end if;
      insert into product_details (product_id, updated_by) values (v_id, v_actor) on conflict (product_id) do nothing;
      update product_details set
        long_description = case when v_to ? 'longDescription' then nullif(btrim(coalesce(v_to->>'longDescription', '')), '') else long_description end,
        display_order = case when v_to ? 'displayOrder' then (v_to->>'displayOrder')::integer else display_order end,
        product_code = case when v_to ? 'productCode' then nullif(btrim(coalesce(v_to->>'productCode', '')), '') else product_code end,
        ingredients = case when v_to ? 'ingredients' then nullif(btrim(coalesce(v_to->>'ingredients', '')), '') else ingredients end,
        storage_info = case when v_to ? 'storageInfo' then nullif(btrim(coalesce(v_to->>'storageInfo', '')), '') else storage_info end,
        info_note = case when v_to ? 'infoNote' then nullif(btrim(coalesce(v_to->>'infoNote', '')), '') else info_note end,
        delivery_note = case when v_to ? 'deliveryNote' then nullif(btrim(coalesce(v_to->>'deliveryNote', '')), '') else delivery_note end,
        sales_unit = case when v_to ? 'salesUnit' then nullif(btrim(coalesce(v_to->>'salesUnit', '')), '') else sales_unit end,
        paused_sizes = case when v_to ? 'options' then v_paused else paused_sizes end,
        default_option = case when v_to ? 'defaultOption' then nullif(v_to->>'defaultOption', '') else default_option end,
        image_alt = case when v_to ? 'imageAlt' then nullif(btrim(coalesce(v_to->>'imageAlt', '')), '') else image_alt end,
        gallery = case when v_to ? 'gallery' then v_to->'gallery' else gallery end,
        card = case when v_to ? 'card' then (v_to->>'card')::boolean else card end,
        candle = case when v_to ? 'candle' then (v_to->>'candle')::boolean else candle end,
        order_note = case when v_to ? 'orderNote' then (v_to->>'orderNote')::boolean else order_note end,
        delivery_type = case when v_to ? 'deliveryType' then nullif(v_to->>'deliveryType', '') else delivery_type end,
        seo_title = case when v_to ? 'seoTitle' then nullif(btrim(coalesce(v_to->>'seoTitle', '')), '') else seo_title end,
        seo_description = case when v_to ? 'seoDescription' then nullif(btrim(coalesce(v_to->>'seoDescription', '')), '') else seo_description end,
        allergen_status = case when v_to ? 'allergens' then coalesce(v_allergen->>'status', 'unknown') else allergen_status end,
        allergens_contains = case when v_to ? 'allergens' then array(select jsonb_array_elements_text(coalesce(v_allergen->'contains', '[]'::jsonb))) else allergens_contains end,
        allergens_may_contain = case when v_to ? 'allergens' then array(select jsonb_array_elements_text(coalesce(v_allergen->'mayContain', '[]'::jsonb))) else allergens_may_contain end,
        nuts_contains = case when v_to ? 'allergens' then array(select jsonb_array_elements_text(coalesce(v_allergen->'nutsContain', '[]'::jsonb))) else nuts_contains end,
        nuts_may_contain = case when v_to ? 'allergens' then array(select jsonb_array_elements_text(coalesce(v_allergen->'nutsMayContain', '[]'::jsonb))) else nuts_may_contain end,
        custom_contains = case when v_to ? 'allergens' then array(select jsonb_array_elements_text(coalesce(v_allergen->'customContains', '[]'::jsonb))) else custom_contains end,
        custom_may_contain = case when v_to ? 'allergens' then array(select jsonb_array_elements_text(coalesce(v_allergen->'customMayContain', '[]'::jsonb))) else custom_may_contain end,
        lactose = case when v_to ? 'allergens' then nullif(v_allergen->>'lactose', '') else lactose end,
        allergen_warning = case when v_to ? 'allergens' then nullif(btrim(coalesce(v_allergen->>'warning', '')), '') else allergen_warning end,
        version = version + 1,
        updated_by = v_actor
      where product_id = v_id;
    end if;
  exception
    when unique_violation then raise exception 'code_taken';
    when foreign_key_violation then raise exception 'image_not_found';
    when check_violation then
      raise exception '%', case when sqlerrm like '%catalog_products_complete%' then 'incomplete' else 'invalid_fields' end;
    when invalid_text_representation or not_null_violation or numeric_value_out_of_range or invalid_parameter_value then
      raise exception 'invalid_fields';
  end;

  -- labels, badges and campaigns: through their own functions and rules
  if v_to ? 'labelIds' then
    perform save_product_extras(jsonb_build_object('actor_account', 'merkez', 'actor', v_actor, 'product_id', v_id,
                                                   'tag', jsonb_build_object('label_ids', v_to->'labelIds')));
  end if;
  if v_to ? 'badges' then
    if jsonb_typeof(v_to->'badges') <> 'object' then raise exception 'invalid_fields'; end if;
    select coalesce(jsonb_object_agg(b.key, b.value), '{}'::jsonb) into v_badges
      from jsonb_each(v_to->'badges') b where b.value is distinct from v_cur->'badges'->b.key and b.key in ('chef', 'bestseller', 'world');
    perform save_product_badges(jsonb_build_object('actor_account', 'merkez', 'actor', v_actor, 'product_id', v_id,
                                                   'stamp', product_badges(v_id)->>'stamp') || v_badges);
  end if;
  if v_to ? 'campaignIds' then
    perform set_product_campaigns(jsonb_build_object('actor_account', 'merkez', 'actor', v_actor, 'product_id', v_id,
      'add', coalesce((select jsonb_agg(x) from jsonb_array_elements(v_to->'campaignIds') x where not (v_cur->'campaignIds') @> x), '[]'::jsonb),
      'remove', coalesce((select jsonb_agg(x) from jsonb_array_elements(v_cur->'campaignIds') x where not (v_to->'campaignIds') @> x), '[]'::jsonb)));
    if not v_new then
      insert into product_change_log (product_id, source, field, old_value, new_value, changed_by)
      values (v_id, 'campaign_products', 'campaigns', v_cur->'campaignIds', v_to->'campaignIds', v_actor);
    end if;
  end if;

  -- on / off the site last, on what was just saved
  if v_to ? 'published' and (v_to->'published') is distinct from (v_cur->'published') then
    perform catalog_set_product_status(jsonb_build_object('actor_account', 'merkez', 'actor', v_actor, 'id', v_id,
      'expected_version', (select version from catalog_products where id = v_id),
      'status', case when (v_to->>'published')::boolean then 'published' else 'unpublished' end));
  end if;

  return product_editor_state(v_id) || '{"duplicate": false}'::jsonb;
end;
$$;

-- ---------------------------------------------------------------------------
-- the marker the app asks for
-- ---------------------------------------------------------------------------
create or replace function public.product_editor_supported()
returns boolean
language sql
stable
as $$ select true $$;

-- ---------------------------------------------------------------------------
-- grants: the server only
-- ---------------------------------------------------------------------------
revoke all on function public.product_own_allergens_ok(text[]) from public, anon, authenticated;
grant execute on function public.product_own_allergens_ok(text[]) to service_role;
revoke all on function public.product_gallery_ok(jsonb) from public, anon, authenticated;
grant execute on function public.product_gallery_ok(jsonb) to service_role;
revoke all on function public.catalog_claim_orphan_images(text, integer) from public, anon, authenticated;
grant execute on function public.catalog_claim_orphan_images(text, integer) to service_role;
revoke all on function public.product_change_log_row() from public, anon, authenticated;
revoke all on function public.product_editor_state(text) from public, anon, authenticated;
grant execute on function public.product_editor_state(text) to service_role;
revoke all on function public.save_product_editor(jsonb) from public, anon, authenticated;
grant execute on function public.save_product_editor(jsonb) to service_role;
revoke all on function public.product_editor_supported() from public, anon, authenticated;
grant execute on function public.product_editor_supported() to service_role;

-- the API sees the change right away
notify pgrst, 'reload schema';

-- Funda 1959 — ürün rozetleri panelden: ülke, hikâye satırı ve sıra, 2026-12-24.
-- Apply AFTER 0023 (labels) — any order with 0026 and 0027. TEST project first
-- (SQL editor). Safe to re-run until 0029 is in (it builds on this file; after it
-- there is nothing left to do here and the file stops at once).
--
--   * product_tag_assignments gets country, note and position. They belong to the
--     "Dünya Lezzetleri" badge of a product (seed_key world-flavours) and go with it
--     when the badge is taken off.
--   * The countries and story lines of the 13 products of the collection move from
--     the code into those columns — only where the product carries the badge and has
--     no country yet, so running the file again never undoes a change made in the panel.
--   * product_badges(id) / save_product_badges(p_payload): the three badges of a
--     product, read and saved on their own, only for actor_account = 'merkez';
--     Dünya Lezzetleri needs a country; refused when the badges changed meanwhile.
--   * save_product_extras: tag { label_ids } replaces only the text labels and
--     leaves the badges alone; tag { tag_ids } (Excel) still writes all of them, but
--     can't put Dünya Lezzetleri on a product without a country.
--   * The three badges can't be deleted or renamed as if they were text labels; the
--     chef's one is called "Şefin İmza Lezzeti" from here on (it was "Şefin Seçimi").
--   * product_storefront_extras: the badge's country, note and position come along
--     in `tags` — one read for the whole catalog, as before.
--   * product_badges_supported() lets the app see this migration is in.
--   No product, category, price, stock, photo, text or order is touched.

do $$
begin
  if to_regprocedure('public.product_editor_supported()') is not null then
    raise exception '0028 zaten uygulanmış (0029 da). Bu dosyayı yeniden çalıştırmaya gerek yok; hiçbir şey değiştirilmedi.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- country, note, position
-- ---------------------------------------------------------------------------
alter table public.product_tag_assignments add column if not exists country text;
alter table public.product_tag_assignments add column if not exists note text;
alter table public.product_tag_assignments add column if not exists position integer;

-- the collection's eight countries (src/lib/catalog/world-flavours.ts): Almanya, Fransa, Avusturya, İsviçre,
-- Endonezya, Arjantin, İtalya, İran — the ones the shop has a flag for
alter table public.product_tag_assignments drop constraint if exists product_tag_assignments_country_check;
alter table public.product_tag_assignments add constraint product_tag_assignments_country_check
  check (country is null or country in ('de', 'fr', 'at', 'ch', 'id', 'ar', 'it', 'ir'));
alter table public.product_tag_assignments drop constraint if exists product_tag_assignments_note_check;
alter table public.product_tag_assignments add constraint product_tag_assignments_note_check
  check (note is null or (length(btrim(note)) > 0 and length(note) <= 300));

comment on column public.product_tag_assignments.country is 'Dünya Lezzetleri rozetinin ülkesi (ISO 3166 kodu, küçük harf).';
comment on column public.product_tag_assignments.note is 'Dünya Lezzetleri: ürün sayfasındaki kısa hikâye satırı.';
comment on column public.product_tag_assignments.position is 'Dünya Lezzetleri koleksiyonundaki sıra.';

-- the chef's badge has one name everywhere (the products that carry it keep it)
update public.product_tags
   set name = 'Şefin İmza Lezzeti', name_key = 'şefin imza lezzeti', updated_by = 'migration 0028'
 where seed_key = 'chef-signature'
   and name_key in ('şefin seçimi', 'şefin imza ürünü')
   and not exists (select 1 from public.product_tags x where x.name_key = 'şefin imza lezzeti');

-- a badge deleted as a label before this migration comes back as a definition (no product gets it)
insert into public.product_tags (name, name_key, sort_order, seed_key, created_by, updated_by)
values
  ('Şefin İmza Lezzeti', 'şefin imza lezzeti', 1, 'chef-signature', 'migration 0028', 'migration 0028'),
  ('Dünya Lezzetleri',  'dünya lezzetleri',  2, 'world-flavours',  'migration 0028', 'migration 0028'),
  ('Çok Satanlar',      'çok satanlar',      7, 'best-seller',     'migration 0028', 'migration 0028')
on conflict do nothing;

-- the collection's countries and lines, as the code has them (names for reading only)
with v (product_id, country, position, note) as (values
  ('nddae69329b70', 'de', 1, 'Adını Fransızca "Forêt Noire"dan, yani Kara Orman''dan alan klasik: çikolatalı krema, pandispanya ve vişnenin buluşması.'), -- Vişneli Franuar
  ('n90059c47ac6e', 'fr', 2, 'Fransız şarlot geleneğinin kestaneli yorumu; pastacı kreması, pandispanya ve kestane.'), -- Şarlot Kestane
  ('ne09d0b12ac5f', 'fr', 3, 'Adını çilekten (fraise) alan Fransız klasiği; pandispanya, pastacı kreması ve çilek.'), -- Çilekli Fraiser
  ('n34ddc9e3625e', 'at', 4, 'Viyana''nın en bilinen pastasından ilhamla; fındıklı çikolatalı kek, kayısı marmelatı ve parlak kaplama.'), -- Sacher
  ('n9f908d9f7182', 'ch', 5, 'Fındıklı bezenin çıtırlığı, çikolatalı krema ve orman meyvelerinin ferahlığı.'), -- Budapeşte
  ('n85dec5bf8639', 'id', 6, 'Endonezya''nın bayram sofralarının vazgeçilmezi; tereyağlı hamur ve ananas.'), -- Nastar
  ('n2fe4f7912f03', 'ar', 7, 'İki yumuşak bisküvi arasında süt reçeli; portakal kabuğu ve fildişi kuvertürle.'), -- Alfajor
  ('n273cf533a515', 'it', 8, 'İtalyanca "hanımın öpücükleri" anlamındaki adıyla; fındıklı iki küçük bisküvi, ortasında kuvertür.'), -- Baci di Dama
  ('n54ede434a450', 'ch', 9, 'Basel''in geleneksel kurabiyesi; badem unu, kakao, bitter kuvertür, tarçın ve karanfil.'), -- Basler Brunsli
  ('n841434a43070', 'ir', 10, 'Kakule ve cevizle hazırlanan, mayalı hamurdan yumuşak dokulu geleneksel kurabiye.'), -- Kuliçe (Irak Kurabiyesi)
  ('ne19c5d44d588', 'at', 11, 'Linz''in tarihi tarifinden ilhamla; bademli, tarçınlı, limon kabuklu hamur ve frambuaz dolgu.'), -- Linzer
  ('n156ed1f737c3', 'fr', 12, 'Fransızca "langue de chat", yani "kedi dili"nden adını alan ince bisküvi; elma marmelatı ve kuvertürle.'), -- Landoşe
  ('n1f24db29356a', 'de', 13, 'Nürnberg''in bayram kurabiyesinden ilhamla; bal, badem, fındık, tarçın, zencefil ve karanfil.') -- Elisenlebkuchen
)
update public.product_tag_assignments a
   set country = v.country, note = v.note, position = v.position
  from v, public.product_tags t
 where a.product_id = v.product_id
   and t.id = a.tag_id and t.seed_key = 'world-flavours'
   and a.country is null;

-- ---------------------------------------------------------------------------
-- read view (server only) — columns as 0023, `tags` with the badge's country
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
       coalesce(t.tags, '[]'::jsonb) as tags
from public.product_details d
full join t on t.product_id = d.product_id;

revoke all on table public.product_storefront_extras from public, anon, authenticated;
grant select on public.product_storefront_extras to service_role;

-- ---------------------------------------------------------------------------
-- product_badges — what a product carries now. `stamp` changes whenever one of
-- them does; a save has to name the stamp it was made from. `bestseller` is also
-- true for the older flag on the product (catalog_products.is_best_seller),
-- because the shop shows both the same way.
-- ---------------------------------------------------------------------------
create or replace function public.product_badges(p_id text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with b as (
    select t.seed_key, a.country, a.note
    from product_tag_assignments a join product_tags t on t.id = a.tag_id
    where a.product_id = p_id and t.seed_key in ('chef-signature', 'world-flavours', 'best-seller')
  ),
  p as (
    select coalesce((select is_best_seller from catalog_products where id = p_id), false) as flag,
           (select version from catalog_products where id = p_id) as version
  ),
  s as (
    select exists (select 1 from b where seed_key = 'chef-signature') as chef,
           exists (select 1 from b where seed_key = 'best-seller') or p.flag as bestseller,
           (select jsonb_build_object('country', country, 'note', note) from b where seed_key = 'world-flavours') as world,
           p.version
    from p
  )
  select jsonb_build_object(
           'product_id', p_id, 'chef', chef, 'bestseller', bestseller, 'world', world, 'product_version', version,
           'stamp', md5(chef::text || '|' || bestseller::text || '|' || coalesce(world::text, '-')))
  from s;
$$;

-- ---------------------------------------------------------------------------
-- save_product_badges — one product's badges, all or nothing. Merkez only.
-- p_payload: { actor_account, actor, product_id, stamp,
--              chef?: boolean, bestseller?: boolean,
--              world?: null | { country, note? } }
-- A key left out is not changed (`note` too). Returns product_badges(product_id).
-- ---------------------------------------------------------------------------
create or replace function public.save_product_badges(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor   text := nullif(btrim(coalesce(p_payload->>'actor', '')), '');
  v_id      text := coalesce(p_payload->>'product_id', '');
  v_world   jsonb := p_payload->'world';
  v_country text;
  v_note    text;
  v_tag     uuid;
  v_key     text;
  v_seed    text;
begin
  if p_payload->>'actor_account' is distinct from 'merkez' or v_actor is null then
    raise exception 'forbidden';
  end if;
  if v_id !~ '^(p[0-9]{1,3}|n[0-9a-f]{12})$'
     or (v_id like 'n%' and not exists (select 1 from catalog_products where id = v_id)) then
    raise exception 'invalid_product';
  end if;

  -- everything is checked before anything is written
  foreach v_key in array array['chef', 'bestseller'] loop
    if p_payload ? v_key and jsonb_typeof(p_payload->v_key) is distinct from 'boolean' then raise exception 'invalid_fields'; end if;
  end loop;
  if p_payload ? 'world' and jsonb_typeof(v_world) not in ('null', 'object') then raise exception 'invalid_fields'; end if;
  if jsonb_typeof(v_world) = 'object' then
    v_country := lower(btrim(coalesce(v_world->>'country', '')));
    if v_country not in ('de', 'fr', 'at', 'ch', 'id', 'ar', 'it', 'ir') then raise exception 'country_required'; end if;
    v_note := nullif(btrim(regexp_replace(coalesce(v_world->>'note', ''), '\s+', ' ', 'g')), '');
    if length(v_note) > 300 then raise exception 'invalid_fields'; end if;
  end if;

  -- one save at a time per product, and only on top of what the panel showed
  perform pg_advisory_xact_lock(hashtextextended('product-badges:' || v_id, 0));
  if product_badges(v_id)->>'stamp' is distinct from p_payload->>'stamp' then raise exception 'version_conflict'; end if;

  foreach v_key in array array['chef', 'bestseller'] loop
    continue when not p_payload ? v_key;
    v_seed := case v_key when 'chef' then 'chef-signature' else 'best-seller' end;
    select id into v_tag from product_tags where seed_key = v_seed;
    if v_tag is null then raise exception 'tag_not_found'; end if;
    if (p_payload->>v_key)::boolean then
      insert into product_tag_assignments (product_id, tag_id, updated_by)
      values (v_id, v_tag, v_actor)
      on conflict (product_id, tag_id) do nothing;
    else
      delete from product_tag_assignments where product_id = v_id and tag_id = v_tag;
      if v_key = 'bestseller' then
        -- the older flag means the same badge: off is off
        update catalog_products
           set is_best_seller = false, version = version + 1, updated_by = v_actor
         where id = v_id and is_best_seller;
      end if;
    end if;
  end loop;

  if p_payload ? 'world' then
    select id into v_tag from product_tags where seed_key = 'world-flavours';
    if v_tag is null then raise exception 'tag_not_found'; end if;
    if jsonb_typeof(v_world) = 'null' then
      delete from product_tag_assignments where product_id = v_id and tag_id = v_tag;
    else
      insert into product_tag_assignments as a (product_id, tag_id, country, note, position, updated_by)
      values (v_id, v_tag, v_country, v_note,
              (select coalesce(max(position), 0) + 1 from product_tag_assignments where tag_id = v_tag), v_actor)
      on conflict (product_id, tag_id) do update
        set country = excluded.country,
            note = case when v_world ? 'note' then excluded.note else a.note end,
            position = coalesce(a.position, excluded.position),
            updated_by = excluded.updated_by
        where a.country is distinct from excluded.country
           or a.position is null
           or (v_world ? 'note' and a.note is distinct from excluded.note);
    end if;
  end if;

  return product_badges(v_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- save_product_extras — 0023, with the badges kept apart from the text labels
-- p_payload: { actor_account, actor, product_id, expected_version,
--              details?: { ... as 0018 },
--              tag?: { label_ids: [uuid, ...] }   the text labels; badges stay
--                  | { tag_ids: [uuid, ...] }     every label and badge (Excel)
--                  | { tag_id: uuid | null } }   an app from before 0023
-- ---------------------------------------------------------------------------
create or replace function public.save_product_extras(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor   text := nullif(btrim(coalesce(p_payload->>'actor', '')), '');
  v_id      text := coalesce(p_payload->>'product_id', '');
  v_d       jsonb := p_payload->'details';
  v_t       jsonb := p_payload->'tag';
  v_exp     integer;
  v_cur     product_details%rowtype;
  v_tag     uuid;
  v_tags    uuid[];
  v_out     jsonb;
begin
  if p_payload->>'actor_account' is distinct from 'merkez' or v_actor is null then
    raise exception 'forbidden';
  end if;
  if v_id !~ '^(p[0-9]{1,3}|n[0-9a-f]{12})$' then raise exception 'invalid_product'; end if;

  if v_d is not null and jsonb_typeof(v_d) = 'object' then
    if jsonb_typeof(p_payload->'expected_version') is distinct from 'number' then raise exception 'version_conflict'; end if;
    v_exp := (p_payload->>'expected_version')::integer;
    select * into v_cur from product_details where product_id = v_id for update;
    if coalesce(v_cur.version, 0) <> v_exp then raise exception 'version_conflict'; end if;

    begin
      insert into product_details as pd (product_id, product_code, ingredients, allergen_status,
                                   allergens_contains, allergens_may_contain, nuts_contains, nuts_may_contain,
                                   lactose, allergen_warning, version, updated_by)
      values (
        v_id,
        nullif(btrim(coalesce(v_d->>'product_code', '')), ''),
        nullif(btrim(coalesce(v_d->>'ingredients', '')), ''),
        coalesce(v_d->>'allergen_status', 'unknown'),
        coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(v_d->'contains', '[]')) x), '{}'),
        coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(v_d->'may_contain', '[]')) x), '{}'),
        coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(v_d->'nuts_contains', '[]')) x), '{}'),
        coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(v_d->'nuts_may_contain', '[]')) x), '{}'),
        nullif(v_d->>'lactose', ''),
        nullif(btrim(coalesce(v_d->>'warning', '')), ''),
        1,
        v_actor)
      on conflict (product_id) do update
        set product_code = excluded.product_code,
            ingredients = excluded.ingredients,
            allergen_status = excluded.allergen_status,
            allergens_contains = excluded.allergens_contains,
            allergens_may_contain = excluded.allergens_may_contain,
            nuts_contains = excluded.nuts_contains,
            nuts_may_contain = excluded.nuts_may_contain,
            lactose = excluded.lactose,
            allergen_warning = excluded.allergen_warning,
            version = pd.version + 1,
            updated_by = excluded.updated_by;
    exception
      when unique_violation then raise exception 'code_taken';
      when check_violation then raise exception 'invalid_fields';
    end;
  end if;

  if v_t is not null and jsonb_typeof(v_t) = 'object' then
    if v_t ? 'label_ids' or v_t ? 'tag_ids' then
      if jsonb_typeof(coalesce(v_t->'label_ids', v_t->'tag_ids')) is distinct from 'array'
         or jsonb_array_length(coalesce(v_t->'label_ids', v_t->'tag_ids')) > 20 then
        raise exception 'tag_not_found';
      end if;
      begin
        select coalesce(array_agg(distinct x::uuid), '{}') into v_tags
        from jsonb_array_elements_text(coalesce(v_t->'label_ids', v_t->'tag_ids')) x;
      exception when invalid_text_representation then raise exception 'tag_not_found';
      end;
      if exists (select 1 from unnest(v_tags) u where not exists (select 1 from product_tags t where t.id = u)) then
        raise exception 'tag_not_found';
      end if;
      if v_t ? 'label_ids' then
        -- only the text labels: a badge is neither added nor taken off here
        if exists (select 1 from product_tags t where t.id = any (v_tags)
                   and t.seed_key in ('chef-signature', 'world-flavours', 'best-seller')) then
          raise exception 'tag_not_found';
        end if;
        delete from product_tag_assignments a
         where a.product_id = v_id and not (a.tag_id = any (v_tags))
           and not exists (select 1 from product_tags t where t.id = a.tag_id
                           and t.seed_key in ('chef-signature', 'world-flavours', 'best-seller'));
      else
        -- every label of the product: the list replaces what it had; [] = etiketsiz
        if exists (select 1 from product_tags t where t.id = any (v_tags) and t.seed_key = 'world-flavours'
                   and not exists (select 1 from product_tag_assignments a where a.product_id = v_id and a.tag_id = t.id)) then
          raise exception 'country_required';
        end if;
        delete from product_tag_assignments where product_id = v_id and not (tag_id = any (v_tags));
      end if;
      insert into product_tag_assignments (product_id, tag_id, updated_by)
      select v_id, u, v_actor from unnest(v_tags) u
      on conflict (product_id, tag_id) do nothing;
    elsif jsonb_typeof(v_t->'tag_id') = 'null' or v_t->'tag_id' is null then
      delete from product_tag_assignments where product_id = v_id;
    else
      -- one label (an app from before 0023): it replaces the product's labels
      begin
        v_tag := (v_t->>'tag_id')::uuid;
      exception when invalid_text_representation then raise exception 'tag_not_found';
      end;
      if not exists (select 1 from product_tags where id = v_tag) then raise exception 'tag_not_found'; end if;
      if exists (select 1 from product_tags t where t.id = v_tag and t.seed_key = 'world-flavours'
                 and not exists (select 1 from product_tag_assignments a where a.product_id = v_id and a.tag_id = t.id)) then
        raise exception 'country_required';
      end if;
      delete from product_tag_assignments where product_id = v_id and tag_id <> v_tag;
      insert into product_tag_assignments (product_id, tag_id, updated_by)
      values (v_id, v_tag, v_actor)
      on conflict (product_id, tag_id) do nothing;
    end if;
  end if;

  v_out := coalesce((select to_jsonb(d) from product_details d where d.product_id = v_id),
                    jsonb_build_object('product_id', v_id, 'version', 0))
           || jsonb_build_object(
                'assigned_tag_id', (select a.tag_id from product_tag_assignments a join product_tags t on t.id = a.tag_id
                                    where a.product_id = v_id order by t.sort_order, t.name limit 1),
                'assigned_tag_ids', coalesce((select jsonb_agg(a.tag_id order by a.tag_id) from product_tag_assignments a
                                              where a.product_id = v_id), '[]'::jsonb));
  return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- the three badges are not text labels: never deleted, never renamed (their
-- on / off switch, is_active, still works through save_product_tag)
-- ---------------------------------------------------------------------------
create or replace function public.product_badge_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.seed_key in ('chef-signature', 'world-flavours', 'best-seller') then
    if tg_op = 'DELETE' then raise exception 'badge_protected'; end if;
    if new.seed_key is distinct from old.seed_key
       or (new.name is distinct from old.name and new.updated_by not like 'migration %') then
      raise exception 'badge_protected';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists product_tags_badge_guard on public.product_tags;
create trigger product_tags_badge_guard
  before update or delete on public.product_tags
  for each row execute function public.product_badge_guard();

-- ---------------------------------------------------------------------------
-- the app asks this to know the migration is in
-- ---------------------------------------------------------------------------
create or replace function public.product_badges_supported()
returns boolean
language sql
stable
as $$ select true $$;

-- ---------------------------------------------------------------------------
-- grants: the server only
-- ---------------------------------------------------------------------------
revoke all on function public.product_badges(text) from public, anon, authenticated;
grant execute on function public.product_badges(text) to service_role;
revoke all on function public.save_product_badges(jsonb) from public, anon, authenticated;
grant execute on function public.save_product_badges(jsonb) to service_role;
revoke all on function public.save_product_extras(jsonb) from public, anon, authenticated;
grant execute on function public.save_product_extras(jsonb) to service_role;
revoke all on function public.product_badge_guard() from public, anon, authenticated;
revoke all on function public.product_badges_supported() from public, anon, authenticated;
grant execute on function public.product_badges_supported() to service_role;

notify pgrst, 'reload schema';

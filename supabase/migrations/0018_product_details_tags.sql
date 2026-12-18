-- Funda 1959 — product details (ingredients, allergens, product code) and
-- premium product labels ("Ürün Etiketi"), plus a private bucket for large
-- Excel imports.
-- Apply with the Supabase CLI (`supabase db push`) or paste into the SQL editor,
-- TEST project first. Depends on 0001 (set_updated_at). Works for both the
-- code products (p1–p18) and the products added in the panel (0013, ids
-- n + 12 hex) without a foreign key to either: a code product has no table.
-- Safe to re-run: create ... if not exists / drop + add constraint / drop +
-- create trigger / create or replace / insert ... on conflict.
--
-- What it stores (src/lib/catalog/allergens.ts and tags.ts are the app side):
--   * product_details — one row per product that has any of: a product code
--     (unique; the Excel key), ingredients text, allergen information. Allergen
--     ids are checked for shape only, so a new allergen needs no migration;
--     the app refuses ids it doesn't know. "contains" and "may contain" never
--     overlap; a tree-nut kind needs "tree_nuts"; status "unknown" = nothing
--     declared (the storefront then never says "allergen-free");
--   * lactose is its own column, not the milk allergen;
--   * product_tags — the labels (6 initial definitions; NO product gets one);
--   * product_tag_assignments — at most one label per product (primary key =
--     product). Deleting a label deletes its assignments, never a product;
--   * written only from the server for Merkez (RPCs below, actor_account must
--     be 'merkez'); RLS on, no policies, nothing granted to anon / authenticated.

-- ---------------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------------
create or replace function public.product_detail_ids_ok(p_ids text[])
returns boolean
language sql
immutable
as $$
  select coalesce(bool_and(x ~ '^[a-z][a-z0-9_]{1,30}$'), true)
    and coalesce(cardinality(p_ids), 0) <= 40
    and coalesce(cardinality(p_ids), 0) = (select count(distinct y) from unnest(p_ids) y)
  from unnest(p_ids) x;
$$;

-- ---------------------------------------------------------------------------
-- product_details
-- ---------------------------------------------------------------------------
create table if not exists public.product_details (
  product_id            text        primary key,
  product_code          text,
  ingredients           text,
  allergen_status       text        not null default 'unknown',
  allergens_contains    text[]      not null default '{}',
  allergens_may_contain text[]      not null default '{}',
  nuts_contains         text[]      not null default '{}',
  nuts_may_contain      text[]      not null default '{}',
  lactose               text,
  allergen_warning      text,
  version               integer     not null default 1,
  updated_by            text        not null,
  updated_at            timestamptz not null default now()
);

create unique index if not exists product_details_code_key on public.product_details (product_code) where product_code is not null;

alter table public.product_details drop constraint if exists product_details_product_check;
alter table public.product_details add constraint product_details_product_check
  check (product_id ~ '^(p[0-9]{1,3}|n[0-9a-f]{12})$');
alter table public.product_details drop constraint if exists product_details_code_check;
alter table public.product_details add constraint product_details_code_check
  check (product_code is null or product_code ~ '^[A-Z0-9][A-Z0-9._-]{0,39}$');
alter table public.product_details drop constraint if exists product_details_text_check;
alter table public.product_details add constraint product_details_text_check
  check ((ingredients is null or (length(btrim(ingredients)) > 0 and length(ingredients) <= 2000))
     and (allergen_warning is null or (length(btrim(allergen_warning)) > 0 and length(allergen_warning) <= 500)));
alter table public.product_details drop constraint if exists product_details_status_check;
alter table public.product_details add constraint product_details_status_check
  check (allergen_status in ('unknown', 'declared'));
alter table public.product_details drop constraint if exists product_details_lists_check;
alter table public.product_details add constraint product_details_lists_check
  check (public.product_detail_ids_ok(allergens_contains)
     and public.product_detail_ids_ok(allergens_may_contain)
     and public.product_detail_ids_ok(nuts_contains)
     and public.product_detail_ids_ok(nuts_may_contain)
     and not (allergens_contains && allergens_may_contain)
     and not (nuts_contains && nuts_may_contain)
     and (cardinality(nuts_contains) = 0 or 'tree_nuts' = any (allergens_contains))
     and (cardinality(nuts_may_contain) = 0 or 'tree_nuts' = any (allergens_contains || allergens_may_contain)));
alter table public.product_details drop constraint if exists product_details_lactose_check;
alter table public.product_details add constraint product_details_lactose_check
  check (lactose is null or lactose in ('contains', 'free'));
alter table public.product_details drop constraint if exists product_details_unknown_check;
alter table public.product_details add constraint product_details_unknown_check
  check (allergen_status = 'declared'
      or (cardinality(allergens_contains) = 0 and cardinality(allergens_may_contain) = 0
          and cardinality(nuts_contains) = 0 and cardinality(nuts_may_contain) = 0 and lactose is null));
alter table public.product_details drop constraint if exists product_details_by_check;
alter table public.product_details add constraint product_details_by_check check (length(btrim(updated_by)) > 0);

drop trigger if exists product_details_set_updated_at on public.product_details;
create trigger product_details_set_updated_at
  before update on public.product_details
  for each row execute function public.set_updated_at();

alter table public.product_details enable row level security;
revoke all on table public.product_details from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- product_tags + assignments
-- ---------------------------------------------------------------------------
create table if not exists public.product_tags (
  id         uuid        primary key default gen_random_uuid(),
  name       text        not null,
  name_key   text        not null,
  is_active  boolean     not null default true,
  sort_order integer     not null default 0,
  seed_key   text,
  created_by text        not null,
  created_at timestamptz not null default now(),
  updated_by text        not null,
  updated_at timestamptz not null default now()
);

create unique index if not exists product_tags_name_key on public.product_tags (name_key);
create unique index if not exists product_tags_seed_key on public.product_tags (seed_key) where seed_key is not null;

alter table public.product_tags drop constraint if exists product_tags_name_check;
alter table public.product_tags add constraint product_tags_name_check
  check (length(btrim(name)) between 2 and 28 and name = btrim(name) and length(name_key) > 0);

drop trigger if exists product_tags_set_updated_at on public.product_tags;
create trigger product_tags_set_updated_at
  before update on public.product_tags
  for each row execute function public.set_updated_at();

create table if not exists public.product_tag_assignments (
  product_id text        primary key,
  tag_id     uuid        not null references public.product_tags (id) on delete cascade,
  updated_by text        not null,
  updated_at timestamptz not null default now()
);

create index if not exists product_tag_assignments_tag_idx on public.product_tag_assignments (tag_id);

alter table public.product_tag_assignments drop constraint if exists product_tag_assignments_product_check;
alter table public.product_tag_assignments add constraint product_tag_assignments_product_check
  check (product_id ~ '^(p[0-9]{1,3}|n[0-9a-f]{12})$');

drop trigger if exists product_tag_assignments_set_updated_at on public.product_tag_assignments;
create trigger product_tag_assignments_set_updated_at
  before update on public.product_tag_assignments
  for each row execute function public.set_updated_at();

alter table public.product_tags enable row level security;
alter table public.product_tag_assignments enable row level security;
revoke all on table public.product_tags from public, anon, authenticated;
revoke all on table public.product_tag_assignments from public, anon, authenticated;

-- the six initial labels: definitions only. name_key is the app's Turkish
-- lower-case form (tags.ts tagNameKey), written here literally because
-- Postgres lower() depends on the database's collation.
insert into public.product_tags (name, name_key, sort_order, seed_key, created_by, updated_by)
values
  ('Şefin İmza Ürünü',  'şefin imza ürünü',  1, 'chef-signature',  'migration 0018', 'migration 0018'),
  ('Dünya Lezzetleri',  'dünya lezzetleri',  2, 'world-flavours',  'migration 0018', 'migration 0018'),
  ('Funda Klasiği',     'funda klasiği',     3, 'funda-classic',   'migration 0018', 'migration 0018'),
  ('Mevsime Özel',      'mevsime özel',      4, 'seasonal',        'migration 0018', 'migration 0018'),
  ('Yeni Lezzet',       'yeni lezzet',       5, 'new-flavour',     'migration 0018', 'migration 0018'),
  ('Sınırlı Üretim',    'sınırlı üretim',    6, 'limited',         'migration 0018', 'migration 0018')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- read views (server only)
-- ---------------------------------------------------------------------------
-- storefront: per product its details and its ACTIVE label (if any)
create or replace view public.product_storefront_extras
with (security_invoker = true) as
select coalesce(d.product_id, a.product_id) as product_id,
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
       t.id   as tag_id,
       t.name as tag_name,
       greatest(d.updated_at, a.updated_at) as updated_at
from public.product_details d
full join (select a.* from public.product_tag_assignments a join public.product_tags t on t.id = a.tag_id and t.is_active) a
  on a.product_id = d.product_id
left join public.product_tags t on t.id = a.tag_id;

-- the panel: every label with how many products carry it
create or replace view public.product_tags_admin
with (security_invoker = true) as
select t.id, t.name, t.is_active, t.sort_order, t.updated_at,
       (select count(*) from public.product_tag_assignments a where a.tag_id = t.id)::int as product_count
from public.product_tags t;

revoke all on table public.product_storefront_extras from public, anon, authenticated;
revoke all on table public.product_tags_admin from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- save_product_extras — Merkez only. Details and label in one transaction.
-- p_payload: { actor_account, actor, product_id, expected_version,
--              details?: { product_code, ingredients, allergen_status,
--                          contains, may_contain, nuts_contains,
--                          nuts_may_contain, lactose, warning },
--              tag?: { tag_id | null } }
-- expected_version: the version read (0 = the product has no details row yet).
-- A key left out is not changed. Returns the product's row of the view.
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
    if jsonb_typeof(v_t->'tag_id') = 'null' or v_t->'tag_id' is null then
      delete from product_tag_assignments where product_id = v_id;
    else
      begin
        v_tag := (v_t->>'tag_id')::uuid;
      exception when invalid_text_representation then raise exception 'tag_not_found';
      end;
      if not exists (select 1 from product_tags where id = v_tag) then raise exception 'tag_not_found'; end if;
      insert into product_tag_assignments (product_id, tag_id, updated_by)
      values (v_id, v_tag, v_actor)
      on conflict (product_id) do update
        set tag_id = excluded.tag_id, updated_by = excluded.updated_by
        where product_tag_assignments.tag_id is distinct from excluded.tag_id;
    end if;
  end if;

  v_out := coalesce((select to_jsonb(d) from product_details d where d.product_id = v_id),
                    jsonb_build_object('product_id', v_id, 'version', 0))
           || jsonb_build_object('assigned_tag_id', (select tag_id from product_tag_assignments where product_id = v_id));
  return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- save_product_tag — create (no id) or rename / (de)activate (id). Merkez only.
-- p_payload: { actor_account, actor, id?, name?, active?, sort_order? }
-- ---------------------------------------------------------------------------
create or replace function public.save_product_tag(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text := nullif(btrim(coalesce(p_payload->>'actor', '')), '');
  v_name  text := nullif(regexp_replace(btrim(coalesce(p_payload->>'name', '')), '\s+', ' ', 'g'), '');
  v_key   text := nullif(btrim(coalesce(p_payload->>'name_key', '')), '');
  v_row   product_tags%rowtype;
  v_id    uuid;
begin
  if p_payload->>'actor_account' is distinct from 'merkez' or v_actor is null then
    raise exception 'forbidden';
  end if;
  if v_name is not null and (length(v_name) < 2 or length(v_name) > 28) then raise exception 'invalid_name'; end if;

  begin
    if p_payload ? 'id' and jsonb_typeof(p_payload->'id') = 'string' then
      v_id := (p_payload->>'id')::uuid;
      update product_tags
         set name = coalesce(v_name, name),
             name_key = case when v_name is null then name_key else coalesce(v_key, lower(v_name)) end,
             is_active = coalesce((p_payload->>'active')::boolean, is_active),
             sort_order = coalesce((p_payload->>'sort_order')::integer, sort_order),
             updated_by = v_actor
       where id = v_id
      returning * into v_row;
      if not found then raise exception 'tag_not_found'; end if;
    else
      if v_name is null then raise exception 'invalid_name'; end if;
      insert into product_tags (name, name_key, is_active, sort_order, created_by, updated_by)
      values (v_name, coalesce(v_key, lower(v_name)), coalesce((p_payload->>'active')::boolean, true),
              coalesce((p_payload->>'sort_order')::integer, (select coalesce(max(sort_order), 0) + 1 from product_tags)),
              v_actor, v_actor)
      returning * into v_row;
    end if;
  exception
    when unique_violation then raise exception 'name_taken';
    when invalid_text_representation then raise exception 'tag_not_found';
    when check_violation then raise exception 'invalid_name';
  end;

  return jsonb_build_object('id', v_row.id, 'name', v_row.name, 'is_active', v_row.is_active,
                            'sort_order', v_row.sort_order, 'updated_at', v_row.updated_at,
                            'product_count', (select count(*) from product_tag_assignments where tag_id = v_row.id));
end;
$$;

-- ---------------------------------------------------------------------------
-- delete_product_tag — the label and its assignments go; products stay.
-- p_payload: { actor_account, actor, id } -> { removed_assignments }
-- ---------------------------------------------------------------------------
create or replace function public.delete_product_tag(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text := nullif(btrim(coalesce(p_payload->>'actor', '')), '');
  v_id    uuid;
  v_n     integer;
begin
  if p_payload->>'actor_account' is distinct from 'merkez' or v_actor is null then
    raise exception 'forbidden';
  end if;
  begin
    v_id := (p_payload->>'id')::uuid;
  exception when invalid_text_representation then raise exception 'tag_not_found';
  end;
  select count(*) into v_n from product_tag_assignments where tag_id = v_id;
  delete from product_tags where id = v_id;
  if not found then raise exception 'tag_not_found'; end if;
  return jsonb_build_object('removed_assignments', v_n);
end;
$$;

-- ---------------------------------------------------------------------------
-- product-imports — PRIVATE bucket for Excel files larger than a request
-- body may be (the panel uploads with a one-time signed URL the server
-- creates for Merkez; the server reads it back with the service role). No
-- policies: anon / authenticated can't list, read or write.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-imports', 'product-imports', false, 52428800,
        array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- grants
-- ---------------------------------------------------------------------------
revoke all on function public.save_product_extras(jsonb) from public, anon, authenticated;
grant execute on function public.save_product_extras(jsonb) to service_role;
revoke all on function public.save_product_tag(jsonb) from public, anon, authenticated;
grant execute on function public.save_product_tag(jsonb) to service_role;
revoke all on function public.delete_product_tag(jsonb) from public, anon, authenticated;
grant execute on function public.delete_product_tag(jsonb) to service_role;
grant select on public.product_storefront_extras to service_role;
grant select on public.product_tags_admin to service_role;
grant select on public.product_details, public.product_tags, public.product_tag_assignments to service_role;

-- the API sees the new tables and functions right away
notify pgrst, 'reload schema';

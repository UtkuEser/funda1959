-- Funda 1959 — QR menu (in-store menu at /qr-menu), managed by Merkez
-- Apply with the Supabase CLI (`supabase db push`) or paste into the SQL editor,
-- TEST project first. Depends on 0001 (set_updated_at) and 0004
-- (app_environment). Safe to re-run: create ... if not exists / drop + add
-- constraint / drop + create trigger / create or replace / insert ... on conflict.
--
-- Rules:
--   * INDEPENDENT of the shop: no reference to catalog_products,
--     product_prices, branch_product_status or orders, and nothing here is read
--     by the shop, the cart or an order. A QR menu price or visibility change
--     never changes a shop price, a stock status or an order;
--   * two levels: main categories ("sections": Kahvaltılar, Başlangıçlar, …,
--     shown on the opening page with their own photo) hold categories
--     (Çorbalar, Aperatifler, …), which hold items. A category belongs to one
--     section or to none (then listed under "Diğer"). Every level has its own
--     sort order and published flag. An item has one base price, optional extra options with their own
--     price (e.g. "Dondurmalı" 390 next to the base 300) and an optional short
--     note (e.g. a choice to make when ordering). The public menu shows an
--     item only when the item AND its category are published (view
--     qr_menu_public) and, for a category in a section, that section is
--     published too; a published category with no visible item doesn't
--     appear;
--   * there is NO delete (like the shop's panel products, D45): an entry is
--     taken off the menu by unpublishing it;
--   * photos: objects in the public Storage bucket `qr-menu-images` under
--     items/<uuid>.<ext> (items) and sections/<uuid>.<ext> (main categories);
--     one object per upload, never reused (unique image_path). The app checks each file's content before storing
--     it and deletes the replaced object after the save;
--   * writes only from the server (service role, RPCs below) and only for
--     Merkez (actor_account 'merkez'); RLS on, no policies, nothing granted to
--     anon / authenticated. The public menu is read by the server through the
--     view, also with the service role.

-- ---------------------------------------------------------------------------
-- shape check: options = [{ "label": "Dondurmalı", "price": 390 }, …]
-- (at most 6, labels 1–40 characters and distinct, prices like the base price)
-- ---------------------------------------------------------------------------
create or replace function public.qr_menu_options_valid(p jsonb)
returns boolean
language sql
immutable
as $$
  select jsonb_typeof(p) = 'array'
     and jsonb_array_length(p) <= 6
     and not exists (
       select 1 from jsonb_array_elements(p) e
        where jsonb_typeof(e) <> 'object'
           or exists (select 1 from jsonb_object_keys(e) k where k not in ('label', 'price'))
           or jsonb_typeof(e->'label') is distinct from 'string'
           or length(btrim(e->>'label')) not between 1 and 40
           or e->>'label' <> btrim(e->>'label')
           or case jsonb_typeof(e->'price')
                when 'number' then (e->>'price')::numeric <= 0
                                   or (e->>'price')::numeric > 100000
                                   or (e->>'price')::numeric <> round((e->>'price')::numeric, 2)
                else true
              end)
     and (select count(distinct lower(e->>'label')) from jsonb_array_elements(p) e) = jsonb_array_length(p);
$$;

-- ---------------------------------------------------------------------------
-- qr_menu_sections — the main categories of the opening page
-- ---------------------------------------------------------------------------
create table if not exists public.qr_menu_sections (
  id                uuid        primary key default gen_random_uuid(),
  -- the section's address: /qr-menu/<slug>; set once, from the name
  slug              text        not null,
  name              text        not null,
  sort_order        integer     not null default 0,
  image_path        text,
  is_published      boolean     not null default false,
  version           integer     not null default 1,
  client_request_id text        not null,
  created_at        timestamptz not null default now(),
  created_by        text        not null,
  updated_at        timestamptz not null default now(),
  updated_by        text        not null
);

alter table public.qr_menu_sections drop constraint if exists qr_menu_sections_slug_check;
alter table public.qr_menu_sections add constraint qr_menu_sections_slug_check
  check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 40);
alter table public.qr_menu_sections drop constraint if exists qr_menu_sections_slug_key;
alter table public.qr_menu_sections add constraint qr_menu_sections_slug_key unique (slug);
alter table public.qr_menu_sections drop constraint if exists qr_menu_sections_name_check;
alter table public.qr_menu_sections add constraint qr_menu_sections_name_check
  check (length(btrim(name)) between 1 and 40 and name = btrim(name));
alter table public.qr_menu_sections drop constraint if exists qr_menu_sections_image_check;
alter table public.qr_menu_sections add constraint qr_menu_sections_image_check
  check (image_path is null
         or image_path ~ '^sections/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$');
alter table public.qr_menu_sections drop constraint if exists qr_menu_sections_image_key;
alter table public.qr_menu_sections add constraint qr_menu_sections_image_key unique (image_path);
alter table public.qr_menu_sections drop constraint if exists qr_menu_sections_request_key;
alter table public.qr_menu_sections add constraint qr_menu_sections_request_key unique (client_request_id);
alter table public.qr_menu_sections drop constraint if exists qr_menu_sections_request_check;
alter table public.qr_menu_sections add constraint qr_menu_sections_request_check check (length(client_request_id) between 8 and 80);
alter table public.qr_menu_sections drop constraint if exists qr_menu_sections_by_check;
alter table public.qr_menu_sections add constraint qr_menu_sections_by_check
  check (length(btrim(created_by)) > 0 and length(btrim(updated_by)) > 0);

create unique index if not exists qr_menu_sections_name_key on public.qr_menu_sections (lower(name));

drop trigger if exists qr_menu_sections_set_updated_at on public.qr_menu_sections;
create trigger qr_menu_sections_set_updated_at
  before update on public.qr_menu_sections
  for each row execute function public.set_updated_at();

alter table public.qr_menu_sections enable row level security;
revoke all on table public.qr_menu_sections from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- qr_menu_categories (the sub-categories of a section)
-- ---------------------------------------------------------------------------
create table if not exists public.qr_menu_categories (
  id                uuid        primary key default gen_random_uuid(),
  name              text        not null,
  sort_order        integer     not null default 0,
  -- its main category; null = in none (listed under "Diğer")
  section_id        uuid,
  is_published      boolean     not null default false,
  version           integer     not null default 1,
  client_request_id text        not null,
  created_at        timestamptz not null default now(),
  created_by        text        not null,
  updated_at        timestamptz not null default now(),
  updated_by        text        not null
);

-- a table created by an earlier draft of this file gets the section link
alter table public.qr_menu_categories add column if not exists section_id uuid;
alter table public.qr_menu_categories drop constraint if exists qr_menu_categories_section_fkey;
alter table public.qr_menu_categories add constraint qr_menu_categories_section_fkey
  foreign key (section_id) references public.qr_menu_sections (id) on delete restrict;
create index if not exists qr_menu_categories_section_idx on public.qr_menu_categories (section_id, sort_order);

alter table public.qr_menu_categories drop constraint if exists qr_menu_categories_name_check;
alter table public.qr_menu_categories add constraint qr_menu_categories_name_check
  check (length(btrim(name)) between 1 and 60 and name = btrim(name));
alter table public.qr_menu_categories drop constraint if exists qr_menu_categories_request_key;
alter table public.qr_menu_categories add constraint qr_menu_categories_request_key unique (client_request_id);
alter table public.qr_menu_categories drop constraint if exists qr_menu_categories_request_check;
alter table public.qr_menu_categories add constraint qr_menu_categories_request_check check (length(client_request_id) between 8 and 80);
alter table public.qr_menu_categories drop constraint if exists qr_menu_categories_by_check;
alter table public.qr_menu_categories add constraint qr_menu_categories_by_check
  check (length(btrim(created_by)) > 0 and length(btrim(updated_by)) > 0);

-- two categories with the same name (case ignored) would be ambiguous on the menu
create unique index if not exists qr_menu_categories_name_key on public.qr_menu_categories (lower(name));
create index if not exists qr_menu_categories_sort_idx on public.qr_menu_categories (sort_order, name);

drop trigger if exists qr_menu_categories_set_updated_at on public.qr_menu_categories;
create trigger qr_menu_categories_set_updated_at
  before update on public.qr_menu_categories
  for each row execute function public.set_updated_at();

alter table public.qr_menu_categories enable row level security;
revoke all on table public.qr_menu_categories from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- qr_menu_items
-- ---------------------------------------------------------------------------
create table if not exists public.qr_menu_items (
  id                uuid          primary key default gen_random_uuid(),
  category_id       uuid          not null references public.qr_menu_categories (id) on delete restrict,
  name              text          not null,
  description       text,
  price             numeric(10,2) not null,
  options           jsonb         not null default '[]'::jsonb,
  note              text,
  image_path        text,
  sort_order        integer       not null default 0,
  is_published      boolean       not null default false,
  version           integer       not null default 1,
  client_request_id text          not null,
  created_at        timestamptz   not null default now(),
  created_by        text          not null,
  updated_at        timestamptz   not null default now(),
  updated_by        text          not null
);

alter table public.qr_menu_items drop constraint if exists qr_menu_items_name_check;
alter table public.qr_menu_items add constraint qr_menu_items_name_check
  check (length(btrim(name)) between 1 and 80 and name = btrim(name));
-- a table created by an earlier draft of this file gets the later columns
alter table public.qr_menu_items add column if not exists options jsonb not null default '[]'::jsonb;
alter table public.qr_menu_items add column if not exists note text;

alter table public.qr_menu_items drop constraint if exists qr_menu_items_description_check;
alter table public.qr_menu_items add constraint qr_menu_items_description_check
  check (description is null or (length(btrim(description)) between 1 and 500 and description = btrim(description)));
alter table public.qr_menu_items drop constraint if exists qr_menu_items_options_check;
alter table public.qr_menu_items add constraint qr_menu_items_options_check check (public.qr_menu_options_valid(options));
alter table public.qr_menu_items drop constraint if exists qr_menu_items_note_check;
alter table public.qr_menu_items add constraint qr_menu_items_note_check
  check (note is null or (length(btrim(note)) between 1 and 200 and note = btrim(note)));
alter table public.qr_menu_items drop constraint if exists qr_menu_items_price_check;
alter table public.qr_menu_items add constraint qr_menu_items_price_check check (price > 0 and price <= 100000);
alter table public.qr_menu_items drop constraint if exists qr_menu_items_image_check;
alter table public.qr_menu_items add constraint qr_menu_items_image_check
  check (image_path is null
         or image_path ~ '^items/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$');
alter table public.qr_menu_items drop constraint if exists qr_menu_items_image_key;
alter table public.qr_menu_items add constraint qr_menu_items_image_key unique (image_path);
alter table public.qr_menu_items drop constraint if exists qr_menu_items_request_key;
alter table public.qr_menu_items add constraint qr_menu_items_request_key unique (client_request_id);
alter table public.qr_menu_items drop constraint if exists qr_menu_items_request_check;
alter table public.qr_menu_items add constraint qr_menu_items_request_check check (length(client_request_id) between 8 and 80);
alter table public.qr_menu_items drop constraint if exists qr_menu_items_by_check;
alter table public.qr_menu_items add constraint qr_menu_items_by_check
  check (length(btrim(created_by)) > 0 and length(btrim(updated_by)) > 0);

create index if not exists qr_menu_items_category_sort_idx on public.qr_menu_items (category_id, sort_order, name);

drop trigger if exists qr_menu_items_set_updated_at on public.qr_menu_items;
create trigger qr_menu_items_set_updated_at
  before update on public.qr_menu_items
  for each row execute function public.set_updated_at();

alter table public.qr_menu_items enable row level security;
revoke all on table public.qr_menu_items from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- qr_menu_public / qr_menu_public_sections — the ONLY reads the public menu
-- makes: published items of published categories (in a published section, or
-- in none), and the published sections. No audit fields, no hidden entries.
-- ---------------------------------------------------------------------------
create or replace view public.qr_menu_public
with (security_invoker = true) as
  select c.id as category_id, c.name as category_name, c.sort_order as category_sort,
         i.id, i.name, i.description, i.price, i.options, i.note, i.image_path, i.sort_order,
         c.section_id as category_section_id
    from public.qr_menu_categories c
    join public.qr_menu_items i on i.category_id = c.id
    left join public.qr_menu_sections s on s.id = c.section_id
   where c.is_published and i.is_published and (c.section_id is null or s.is_published);

create or replace view public.qr_menu_public_sections
with (security_invoker = true) as
  select s.id, s.slug, s.name, s.sort_order, s.image_path
    from public.qr_menu_sections s
   where s.is_published;

revoke all on table public.qr_menu_public from public, anon, authenticated;
grant select on table public.qr_menu_public to service_role;
revoke all on table public.qr_menu_public_sections from public, anon, authenticated;
grant select on table public.qr_menu_public_sections to service_role;

-- ---------------------------------------------------------------------------
-- qr_menu_admin_state — everything (hidden entries too), for the Merkez panel
-- ---------------------------------------------------------------------------
create or replace function public.qr_menu_admin_state()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'sections', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'slug', s.slug, 'name', s.name, 'sort_order', s.sort_order,
               'image_path', s.image_path, 'is_published', s.is_published,
               'version', s.version, 'updated_at', s.updated_at, 'updated_by', s.updated_by)
             order by s.sort_order, s.name, s.id)
        from qr_menu_sections s), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'name', c.name, 'sort_order', c.sort_order, 'section_id', c.section_id,
               'is_published', c.is_published,
               'version', c.version, 'updated_at', c.updated_at, 'updated_by', c.updated_by)
             order by c.sort_order, c.name, c.id)
        from qr_menu_categories c), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'category_id', i.category_id, 'name', i.name, 'description', i.description,
               'price', i.price, 'options', i.options, 'note', i.note,
               'image_path', i.image_path, 'sort_order', i.sort_order,
               'is_published', i.is_published, 'version', i.version,
               'updated_at', i.updated_at, 'updated_by', i.updated_by)
             order by i.sort_order, i.name, i.id)
        from qr_menu_items i), '[]'::jsonb));
$$;

-- ---------------------------------------------------------------------------
-- qr_menu_place_item (internal) — put one item at a 1-based position in its
-- category (null = keep its place, or last if it just moved there) and
-- renumber the category 10, 20, 30, … Sort order only: versions don't change,
-- so an edit form open on another item is not invalidated.
-- ---------------------------------------------------------------------------
create or replace function public.qr_menu_place_item(p_item uuid, p_position integer, p_append boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_category uuid;
  v_ids      uuid[];
  v_pos      integer;
begin
  select category_id into v_category from qr_menu_items where id = p_item;
  if v_category is null then return; end if;
  if p_position is null and not p_append then
    -- keep the current order, just make the numbers regular
    select array_agg(id order by sort_order, name, id) into v_ids from qr_menu_items where category_id = v_category;
  else
    select coalesce(array_agg(id order by sort_order, name, id), '{}') into v_ids
      from qr_menu_items where category_id = v_category and id <> p_item;
    v_pos := least(greatest(coalesce(p_position, cardinality(v_ids) + 1), 1), cardinality(v_ids) + 1);
    v_ids := v_ids[1:v_pos - 1] || p_item || v_ids[v_pos:];
  end if;
  update qr_menu_items i
     set sort_order = o.n * 10
    from unnest(v_ids) with ordinality as o(id, n)
   where i.id = o.id and i.sort_order is distinct from o.n * 10;
end;
$$;

-- ---------------------------------------------------------------------------
-- qr_menu_save_section — a main category: create (same client_request_id ->
-- same row) or update (expected_version must match). Merkez only.
-- p_payload: { actor_account, actor, client_request_id?, id?, expected_version?,
--              name, slug (create only; the address never changes), is_published,
--              image: "keep" | "set" | "remove", image_path (for "set") }
-- Answer: { saved_id, duplicate, previous_image_path, state } — the app
-- deletes previous_image_path after this commits.
-- ---------------------------------------------------------------------------
create or replace function public.qr_menu_save_section(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text := nullif(btrim(coalesce(p_payload->>'actor', '')), '');
  v_req   text := btrim(coalesce(p_payload->>'client_request_id', ''));
  v_id    uuid;
  v_name  text := btrim(coalesce(p_payload->>'name', ''));
  v_slug  text := btrim(coalesce(p_payload->>'slug', ''));
  v_pub   boolean := coalesce((p_payload->>'is_published')::boolean, false);
  v_image text := coalesce(p_payload->>'image', 'keep');
  v_path  text := nullif(p_payload->>'image_path', '');
  v_row   qr_menu_sections%rowtype;
  v_prev  text;
begin
  if p_payload->>'actor_account' is distinct from 'merkez' or v_actor is null then
    raise exception 'forbidden';
  end if;
  if v_image not in ('keep', 'set', 'remove') or (v_image = 'set') <> (v_path is not null) then
    raise exception 'invalid_fields';
  end if;
  begin
    v_id := nullif(btrim(coalesce(p_payload->>'id', '')), '')::uuid;
  exception when invalid_text_representation then
    raise exception 'not_found';
  end;

  if v_id is null then
    if length(v_req) not between 8 and 80 then raise exception 'invalid_request_id'; end if;
    perform pg_advisory_xact_lock(hashtextextended('qr_menu_section_request:' || v_req, 0));
    select * into v_row from qr_menu_sections where client_request_id = v_req;
    if found then
      return jsonb_build_object('saved_id', v_row.id, 'duplicate', true, 'previous_image_path', null,
                                'state', public.qr_menu_admin_state());
    end if;
    if exists (select 1 from qr_menu_sections where lower(name) = lower(v_name) or slug = v_slug) then
      raise exception 'name_taken';
    end if;
    insert into qr_menu_sections (slug, name, sort_order, image_path, is_published, client_request_id, created_by, updated_by)
    values (v_slug, v_name, coalesce((select max(sort_order) from qr_menu_sections), 0) + 10,
            case when v_image = 'set' then v_path end, v_pub, v_req, v_actor, v_actor)
    returning * into v_row;
    return jsonb_build_object('saved_id', v_row.id, 'duplicate', false, 'previous_image_path', null,
                              'state', public.qr_menu_admin_state());
  end if;

  select * into v_row from qr_menu_sections where id = v_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_row.version is distinct from (p_payload->>'expected_version')::integer then raise exception 'version_conflict'; end if;
  if exists (select 1 from qr_menu_sections where lower(name) = lower(v_name) and id <> v_id) then raise exception 'name_taken'; end if;
  v_prev := case when v_image in ('set', 'remove') then v_row.image_path end;
  update qr_menu_sections
     set name = v_name, is_published = v_pub,
         image_path = case v_image when 'keep' then image_path when 'set' then v_path else null end,
         version = version + 1, updated_by = v_actor
   where id = v_id;
  return jsonb_build_object('saved_id', v_id, 'duplicate', false, 'previous_image_path', v_prev,
                            'state', public.qr_menu_admin_state());
end;
$$;

-- ---------------------------------------------------------------------------
-- qr_menu_save_category — create (same client_request_id -> same row) or
-- update (expected_version must match). Merkez only.
-- p_payload: { actor_account, actor, client_request_id?, id?, expected_version?,
--              name, is_published, section_id? (left out on an update =
--              unchanged; null = no main category) }
-- ---------------------------------------------------------------------------
create or replace function public.qr_menu_save_category(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text := nullif(btrim(coalesce(p_payload->>'actor', '')), '');
  v_req   text := btrim(coalesce(p_payload->>'client_request_id', ''));
  v_id    uuid;
  v_name  text := btrim(coalesce(p_payload->>'name', ''));
  v_pub   boolean := coalesce((p_payload->>'is_published')::boolean, false);
  v_sec   uuid;
  v_row   qr_menu_categories%rowtype;
begin
  if p_payload->>'actor_account' is distinct from 'merkez' or v_actor is null then
    raise exception 'forbidden';
  end if;
  begin
    v_id := nullif(btrim(coalesce(p_payload->>'id', '')), '')::uuid;
  exception when invalid_text_representation then
    raise exception 'not_found';
  end;
  begin
    v_sec := nullif(btrim(coalesce(p_payload->>'section_id', '')), '')::uuid;
  exception when invalid_text_representation then
    raise exception 'section_not_found';
  end;
  if v_sec is not null and not exists (select 1 from qr_menu_sections where id = v_sec) then
    raise exception 'section_not_found';
  end if;

  if v_id is null then
    if length(v_req) not between 8 and 80 then raise exception 'invalid_request_id'; end if;
    perform pg_advisory_xact_lock(hashtextextended('qr_menu_category_request:' || v_req, 0));
    select * into v_row from qr_menu_categories where client_request_id = v_req;
    if found then
      return jsonb_build_object('saved_id', v_row.id, 'duplicate', true, 'state', public.qr_menu_admin_state());
    end if;
    if exists (select 1 from qr_menu_categories where lower(name) = lower(v_name)) then raise exception 'name_taken'; end if;
    insert into qr_menu_categories (name, sort_order, section_id, is_published, client_request_id, created_by, updated_by)
    values (v_name, coalesce((select max(sort_order) from qr_menu_categories), 0) + 10, v_sec, v_pub, v_req, v_actor, v_actor)
    returning * into v_row;
    return jsonb_build_object('saved_id', v_row.id, 'duplicate', false, 'state', public.qr_menu_admin_state());
  end if;

  select * into v_row from qr_menu_categories where id = v_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_row.version is distinct from (p_payload->>'expected_version')::integer then raise exception 'version_conflict'; end if;
  if exists (select 1 from qr_menu_categories where lower(name) = lower(v_name) and id <> v_id) then raise exception 'name_taken'; end if;
  update qr_menu_categories
     set name = v_name, is_published = v_pub,
         section_id = case when p_payload ? 'section_id' then v_sec else section_id end,
         version = version + 1, updated_by = v_actor
   where id = v_id;
  return jsonb_build_object('saved_id', v_id, 'duplicate', false, 'state', public.qr_menu_admin_state());
end;
$$;

-- ---------------------------------------------------------------------------
-- qr_menu_save_item — create (same client_request_id -> same row) or update
-- (expected_version must match). Merkez only.
-- p_payload: { actor_account, actor, client_request_id?, id?, expected_version?,
--              category_id, name, description, price, is_published,
--              options?, note? (left out on an update = unchanged),
--              image: "keep" | "set" | "remove", image_path (for "set"),
--              position (1-based, null = keep / last) }
-- Answer: { saved_id, duplicate, previous_image_path, state } — the app
-- deletes previous_image_path (no row uses it any more) after this commits.
-- ---------------------------------------------------------------------------
create or replace function public.qr_menu_save_item(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor    text := nullif(btrim(coalesce(p_payload->>'actor', '')), '');
  v_req      text := btrim(coalesce(p_payload->>'client_request_id', ''));
  v_id       uuid;
  v_category uuid;
  v_image    text := coalesce(p_payload->>'image', 'keep');
  v_path     text := nullif(p_payload->>'image_path', '');
  v_pos      integer := nullif(p_payload->>'position', '')::integer;
  v_desc     text := nullif(btrim(coalesce(p_payload->>'description', '')), '');
  v_note     text := nullif(btrim(coalesce(p_payload->>'note', '')), '');
  v_row      qr_menu_items%rowtype;
  v_prev     text;
begin
  if p_payload->>'actor_account' is distinct from 'merkez' or v_actor is null then
    raise exception 'forbidden';
  end if;
  if v_image not in ('keep', 'set', 'remove') or (v_image = 'set') <> (v_path is not null) then
    raise exception 'invalid_fields';
  end if;
  if v_pos is not null and v_pos < 1 then raise exception 'invalid_fields'; end if;
  begin
    v_id := nullif(btrim(coalesce(p_payload->>'id', '')), '')::uuid;
    v_category := nullif(btrim(coalesce(p_payload->>'category_id', '')), '')::uuid;
  exception when invalid_text_representation then
    raise exception 'category_not_found';
  end;
  -- the category must exist; lock it so a reorder of its items waits for us
  perform 1 from qr_menu_categories where id = v_category for update;
  if not found then raise exception 'category_not_found'; end if;

  if v_id is null then
    if length(v_req) not between 8 and 80 then raise exception 'invalid_request_id'; end if;
    perform pg_advisory_xact_lock(hashtextextended('qr_menu_item_request:' || v_req, 0));
    select * into v_row from qr_menu_items where client_request_id = v_req;
    if found then
      return jsonb_build_object('saved_id', v_row.id, 'duplicate', true, 'previous_image_path', null,
                                'state', public.qr_menu_admin_state());
    end if;
    insert into qr_menu_items (category_id, name, description, price, options, note, image_path, sort_order, is_published,
                               client_request_id, created_by, updated_by)
    values (v_category, btrim(coalesce(p_payload->>'name', '')), v_desc, (p_payload->>'price')::numeric,
            coalesce(p_payload->'options', '[]'::jsonb), v_note,
            case when v_image = 'set' then v_path end,
            coalesce((select max(sort_order) from qr_menu_items where category_id = v_category), 0) + 10,
            coalesce((p_payload->>'is_published')::boolean, false), v_req, v_actor, v_actor)
    returning * into v_row;
    perform public.qr_menu_place_item(v_row.id, v_pos, false);
    return jsonb_build_object('saved_id', v_row.id, 'duplicate', false, 'previous_image_path', null,
                              'state', public.qr_menu_admin_state());
  end if;

  select * into v_row from qr_menu_items where id = v_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_row.version is distinct from (p_payload->>'expected_version')::integer then raise exception 'version_conflict'; end if;
  v_prev := case when v_image in ('set', 'remove') then v_row.image_path end;
  update qr_menu_items
     set category_id = v_category,
         name = btrim(coalesce(p_payload->>'name', '')),
         description = v_desc,
         price = (p_payload->>'price')::numeric,
         options = case when p_payload ? 'options' then coalesce(p_payload->'options', '[]'::jsonb) else options end,
         note = case when p_payload ? 'note' then v_note else note end,
         image_path = case v_image when 'keep' then image_path when 'set' then v_path else null end,
         is_published = coalesce((p_payload->>'is_published')::boolean, false),
         version = version + 1,
         updated_by = v_actor
   where id = v_id;
  -- moved to another category without a position: last there; the old category is renumbered
  perform public.qr_menu_place_item(v_id, v_pos, v_row.category_id <> v_category);
  if v_row.category_id <> v_category then
    perform public.qr_menu_place_item(
      (select id from qr_menu_items where category_id = v_row.category_id order by sort_order, name, id limit 1), null, false);
  end if;
  return jsonb_build_object('saved_id', v_id, 'duplicate', false, 'previous_image_path', v_prev,
                            'state', public.qr_menu_admin_state());
end;
$$;

-- ---------------------------------------------------------------------------
-- qr_menu_reorder — the full new order of the categories, or of one
-- category's items. The list must name exactly the current entries (someone
-- added or moved one meanwhile -> order_conflict). Merkez only.
-- p_payload: { actor_account, actor, kind: "sections" | "categories" | "items", category_id?, ids: [uuid, …] }
-- ---------------------------------------------------------------------------
create or replace function public.qr_menu_reorder(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor    text := nullif(btrim(coalesce(p_payload->>'actor', '')), '');
  v_kind     text := p_payload->>'kind';
  v_ids      uuid[];
  v_current  uuid[];
  v_category uuid;
begin
  if p_payload->>'actor_account' is distinct from 'merkez' or v_actor is null then
    raise exception 'forbidden';
  end if;
  if jsonb_typeof(p_payload->'ids') is distinct from 'array' then raise exception 'invalid_fields'; end if;
  begin
    select coalesce(array_agg(e::uuid order by o), '{}') into v_ids
      from jsonb_array_elements_text(p_payload->'ids') with ordinality as t(e, o);
    v_category := nullif(btrim(coalesce(p_payload->>'category_id', '')), '')::uuid;
  exception when invalid_text_representation then
    raise exception 'invalid_fields';
  end;
  if cardinality(v_ids) <> (select count(distinct x) from unnest(v_ids) x) then raise exception 'invalid_fields'; end if;

  if v_kind = 'sections' then
    perform 1 from qr_menu_sections for update;
    select coalesce(array_agg(id order by id), '{}') into v_current from qr_menu_sections;
    if v_current is distinct from (select coalesce(array_agg(x order by x), '{}') from unnest(v_ids) x) then
      raise exception 'order_conflict';
    end if;
    update qr_menu_sections s set sort_order = o.n * 10
      from unnest(v_ids) with ordinality as o(id, n)
     where s.id = o.id and s.sort_order is distinct from o.n * 10;
  elsif v_kind = 'categories' then
    perform 1 from qr_menu_categories for update;
    select coalesce(array_agg(id order by id), '{}') into v_current from qr_menu_categories;
    if v_current is distinct from (select coalesce(array_agg(x order by x), '{}') from unnest(v_ids) x) then
      raise exception 'order_conflict';
    end if;
    update qr_menu_categories c set sort_order = o.n * 10
      from unnest(v_ids) with ordinality as o(id, n)
     where c.id = o.id and c.sort_order is distinct from o.n * 10;
  elsif v_kind = 'items' then
    perform 1 from qr_menu_categories where id = v_category for update;
    if not found then raise exception 'category_not_found'; end if;
    select coalesce(array_agg(id order by id), '{}') into v_current from qr_menu_items where category_id = v_category;
    if v_current is distinct from (select coalesce(array_agg(x order by x), '{}') from unnest(v_ids) x) then
      raise exception 'order_conflict';
    end if;
    update qr_menu_items i set sort_order = o.n * 10
      from unnest(v_ids) with ordinality as o(id, n)
     where i.id = o.id and i.sort_order is distinct from o.n * 10;
  else
    raise exception 'invalid_fields';
  end if;
  return jsonb_build_object('state', public.qr_menu_admin_state());
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage bucket for the photos: public read (menu photos are public
-- content), at most 4 MB, JPEG / PNG / WebP. No storage.objects policies:
-- only the server (service role) uploads or deletes.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('qr-menu-images', 'qr-menu-images', true, 4194304, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- grants
-- ---------------------------------------------------------------------------
revoke all on function public.qr_menu_admin_state() from public, anon, authenticated;
grant execute on function public.qr_menu_admin_state() to service_role;
revoke all on function public.qr_menu_place_item(uuid, integer, boolean) from public, anon, authenticated;
revoke all on function public.qr_menu_save_section(jsonb) from public, anon, authenticated;
grant execute on function public.qr_menu_save_section(jsonb) to service_role;
revoke all on function public.qr_menu_save_category(jsonb) from public, anon, authenticated;
grant execute on function public.qr_menu_save_category(jsonb) to service_role;
revoke all on function public.qr_menu_save_item(jsonb) from public, anon, authenticated;
grant execute on function public.qr_menu_save_item(jsonb) to service_role;
revoke all on function public.qr_menu_reorder(jsonb) from public, anon, authenticated;
grant execute on function public.qr_menu_reorder(jsonb) to service_role;

-- the API sees the new tables and functions right away
notify pgrst, 'reload schema';

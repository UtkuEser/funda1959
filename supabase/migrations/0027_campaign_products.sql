-- Funda 1959 — kampanyaya dahil ürünler, 2026-12-24.
-- Apply AFTER 0005 (campaigns.seed_key) and 0013 (catalog_products); any order
-- with 0026. TEST project first (SQL editor). Safe to re-run.
--
--   * campaign_products: which products a campaign covers, chosen by Merkez in
--     the panel (Kampanyalar > Kampanyayı Düzenle). A product's price, stock,
--     category or text is never read from or written to here.
--   * First run only: "4 Al 3 Öde" (seed_key cmp_4_al_3_ode) starts with every
--     product of Kase Tatlıları, on sale or not — exactly what the cart counts
--     today. Every other campaign starts without a selection. Running the file
--     again never touches a selection made since.
--   * save_campaign(p_payload): the campaign's fields and its products in ONE
--     transaction, only for actor_account = 'merkez', refused when somebody else
--     changed the campaign meanwhile (expected_updated_at).
--   * set_product_campaigns(p_payload): one product in / out of campaigns (the
--     product's own screen), the same rules.
--   * campaign_products_supported(): lets the app see this migration is in.
--     Until then the app keeps counting the whole Kase Tatlıları category.
--   No product, price, stock, category, order or existing campaign row changes.

-- ---------------------------------------------------------------------------
-- campaign_products
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.campaign_products') is null then
    create table public.campaign_products (
      campaign_id  uuid        not null references public.campaigns (id) on delete cascade,
      -- a panel product (n + 12 hex) or a code product (p1…), as in the other product tables
      product_id   text        not null,
      added_by     text        not null,
      added_at     timestamptz not null default now(),
      constraint campaign_products_pkey primary key (campaign_id, product_id),
      constraint campaign_products_product_check check (product_id ~ '^(p[0-9]{1,3}|n[0-9a-f]{12})$'),
      constraint campaign_products_by_check check (length(btrim(added_by)) > 0)
    );

    -- the starting selection of "4 Al 3 Öde": today's rule, written down
    insert into public.campaign_products (campaign_id, product_id, added_by)
    select c.id, p.id, 'migration 0027'
      from public.campaigns c
      join public.catalog_products p on p.category_slug = 'kase-tatlilari'
     where c.seed_key = 'cmp_4_al_3_ode';
  end if;
end;
$$;

comment on table public.campaign_products is
  'Kampanyaya dahil ürünler (panelden seçilir). 4 Al 3 Öde yalnız bu ürünlerde geçerlidir.';

create index if not exists campaign_products_product_idx on public.campaign_products (product_id);

alter table public.campaign_products enable row level security;
revoke all on table public.campaign_products from public, anon, authenticated, service_role;
-- the server only reads the table; writing goes through the functions below
grant select on public.campaign_products to service_role;

-- ---------------------------------------------------------------------------
-- save_campaign — a campaign and its products, saved whole or not at all
-- p_payload: { actor_account, actor,
--              id?: uuid                       -- left out: a new campaign
--              expected_updated_at?: text      -- the updated_at the panel read; required with id
--              fields: { title, description, image, image_has_text?, start_at, end_at,
--                        cta_label, cta_href, active, branch_ids: [..], priority },
--              product_ids?: [text, ...] }     -- left out: the selection stays as it is
-- returns { id, updated_at, product_ids }
-- ---------------------------------------------------------------------------
create or replace function public.save_campaign(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor     text  := nullif(btrim(coalesce(p_payload->>'actor', '')), '');
  v_f         jsonb := p_payload->'fields';
  v_p         jsonb := p_payload->'product_ids';
  v_id        uuid;
  v_cur       campaigns%rowtype;
  v_expected  timestamptz;
  v_start     timestamptz;
  v_end       timestamptz;
  v_branches  text[];
  v_products  text[];
begin
  if p_payload->>'actor_account' is distinct from 'merkez' or v_actor is null then
    raise exception 'forbidden';
  end if;
  if v_f is null or jsonb_typeof(v_f) <> 'object' then raise exception 'invalid_fields'; end if;

  -- the fields, checked before anything is written
  begin
    v_start := (v_f->>'start_at')::timestamptz;
    v_end   := (v_f->>'end_at')::timestamptz;
    v_id    := nullif(p_payload->>'id', '')::uuid;
    v_expected := nullif(p_payload->>'expected_updated_at', '')::timestamptz;
    perform (v_f->>'active')::boolean, (v_f->>'priority')::integer, (v_f->>'image_has_text')::boolean;
  exception when others then
    raise exception 'invalid_fields';
  end;
  if nullif(btrim(coalesce(v_f->>'title', '')), '') is null
     or v_start is null or v_end is null or v_end <= v_start
     or v_f->>'active' is null or v_f->>'priority' is null
     or jsonb_typeof(v_f->'branch_ids') is distinct from 'array' then
    raise exception 'invalid_fields';
  end if;

  select coalesce(array_agg(distinct x), '{}') into v_branches from jsonb_array_elements_text(v_f->'branch_ids') x;
  if cardinality(v_branches) = 0
     or ('all' = any (v_branches) and cardinality(v_branches) > 1)
     or exists (select 1 from unnest(v_branches) b
                 where b <> 'all' and not exists (select 1 from branches br where br.slug = b)) then
    raise exception 'invalid_fields';
  end if;

  if v_p is not null and jsonb_typeof(v_p) <> 'null' then
    if jsonb_typeof(v_p) <> 'array' or jsonb_array_length(v_p) > 2000 then raise exception 'invalid_product'; end if;
    select coalesce(array_agg(distinct x), '{}') into v_products from jsonb_array_elements_text(v_p) x;
    if exists (select 1 from unnest(v_products) x
                where x is null
                   or x !~ '^(p[0-9]{1,3}|n[0-9a-f]{12})$'
                   or (x ~ '^n' and not exists (select 1 from catalog_products cp where cp.id = x))) then
      raise exception 'invalid_product';
    end if;
  end if;

  if v_id is null then
    insert into campaigns (title, description, image, image_has_text, start_at, end_at, cta_label, cta_href, active, branch_ids, priority)
    values (btrim(v_f->>'title'), coalesce(v_f->>'description', ''), coalesce(v_f->>'image', ''),
            coalesce((v_f->>'image_has_text')::boolean, false), v_start, v_end,
            coalesce(v_f->>'cta_label', ''), coalesce(v_f->>'cta_href', ''),
            (v_f->>'active')::boolean, v_branches, (v_f->>'priority')::integer)
    returning id into v_id;
  else
    select * into v_cur from campaigns where id = v_id for update;
    if not found then raise exception 'not_found'; end if;
    -- somebody saved this campaign (or its products) after the panel read it
    if v_expected is null or v_cur.updated_at is distinct from v_expected then raise exception 'version_conflict'; end if;
    update campaigns
       set title = btrim(v_f->>'title'),
           description = coalesce(v_f->>'description', ''),
           image = coalesce(v_f->>'image', ''),
           image_has_text = coalesce((v_f->>'image_has_text')::boolean, v_cur.image_has_text),
           start_at = v_start,
           end_at = v_end,
           cta_label = coalesce(v_f->>'cta_label', ''),
           cta_href = coalesce(v_f->>'cta_href', ''),
           active = (v_f->>'active')::boolean,
           branch_ids = v_branches,
           priority = (v_f->>'priority')::integer
     where id = v_id;
  end if;

  if v_products is not null then
    -- only the difference is written: a product that stays keeps who added it and when
    delete from campaign_products where campaign_id = v_id and not (product_id = any (v_products));
    insert into campaign_products (campaign_id, product_id, added_by)
    select v_id, x, v_actor from unnest(v_products) x
    on conflict (campaign_id, product_id) do nothing;
  end if;

  return (select jsonb_build_object(
            'id', c.id,
            'updated_at', c.updated_at,
            'product_ids', coalesce((select jsonb_agg(cp.product_id order by cp.product_id) from campaign_products cp where cp.campaign_id = c.id), '[]'::jsonb))
            from campaigns c where c.id = v_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- set_product_campaigns — one product in / out of campaigns
-- p_payload: { actor_account, actor, product_id, add?: [uuid, ...], remove?: [uuid, ...] }
-- returns { product_id, campaign_ids }
-- ---------------------------------------------------------------------------
create or replace function public.set_product_campaigns(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor    text := nullif(btrim(coalesce(p_payload->>'actor', '')), '');
  v_product  text := coalesce(p_payload->>'product_id', '');
  v_add      uuid[];
  v_remove   uuid[];
  v_changed  uuid[] := '{}';
  v_ids      uuid[];
begin
  if p_payload->>'actor_account' is distinct from 'merkez' or v_actor is null then
    raise exception 'forbidden';
  end if;
  if v_product !~ '^(p[0-9]{1,3}|n[0-9a-f]{12})$'
     or (v_product ~ '^n' and not exists (select 1 from catalog_products cp where cp.id = v_product)) then
    raise exception 'invalid_product';
  end if;
  begin
    select coalesce(array_agg(distinct x::uuid), '{}') into v_add
      from jsonb_array_elements_text(case when jsonb_typeof(p_payload->'add') = 'array' then p_payload->'add' else '[]'::jsonb end) x;
    select coalesce(array_agg(distinct x::uuid), '{}') into v_remove
      from jsonb_array_elements_text(case when jsonb_typeof(p_payload->'remove') = 'array' then p_payload->'remove' else '[]'::jsonb end) x;
  exception when invalid_text_representation then
    raise exception 'not_found';
  end;
  if v_add && v_remove then raise exception 'invalid_fields'; end if;
  if exists (select 1 from unnest(v_add || v_remove) u where not exists (select 1 from campaigns c where c.id = u)) then
    raise exception 'not_found';
  end if;

  -- the campaigns in a fixed order, so two saves at once never wait on each other
  perform 1 from campaigns where id = any (v_add || v_remove) order by id for update;

  with gone as (
    delete from campaign_products where product_id = v_product and campaign_id = any (v_remove) returning campaign_id
  ) select coalesce(array_agg(campaign_id), '{}') into v_ids from gone;
  v_changed := v_changed || v_ids;
  with came as (
    insert into campaign_products (campaign_id, product_id, added_by)
    select u, v_product, v_actor from unnest(v_add) u
    on conflict (campaign_id, product_id) do nothing
    returning campaign_id
  ) select coalesce(array_agg(campaign_id), '{}') into v_ids from came;
  v_changed := v_changed || v_ids;
  -- a campaign form open elsewhere sees that its products changed (updated_at is its version)
  update campaigns set updated_at = now() where id = any (v_changed);

  return jsonb_build_object(
    'product_id', v_product,
    'campaign_ids', coalesce((select jsonb_agg(cp.campaign_id order by cp.campaign_id) from campaign_products cp where cp.product_id = v_product), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- the marker the app asks for
-- ---------------------------------------------------------------------------
create or replace function public.campaign_products_supported()
returns boolean
language sql
stable
set search_path = public
as $$ select true $$;

revoke all on function public.save_campaign(jsonb) from public, anon, authenticated;
revoke all on function public.set_product_campaigns(jsonb) from public, anon, authenticated;
revoke all on function public.campaign_products_supported() from public, anon, authenticated;
grant execute on function public.save_campaign(jsonb) to service_role;
grant execute on function public.set_product_campaigns(jsonb) to service_role;
grant execute on function public.campaign_products_supported() to service_role;

-- PostgREST reads the new table and functions
notify pgrst, 'reload schema';

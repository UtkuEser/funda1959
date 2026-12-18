-- Funda 1959 — ürün etiketleri: bir ürüne birden fazla etiket, 2026-12-18.
-- Apply AFTER 0018 (any order with 0021/0022), TEST project first (SQL editor). Safe to re-run.
--
--   * product_tag_assignments: the key becomes (product_id, tag_id) — a product
--     can carry several labels (Şefin Seçimi + Dünya Lezzetleri + Çok Satanlar).
--     Existing assignments stay as they are.
--   * Three labels are icons on the product photo; the app knows them by
--     seed_key: chef-signature (Şefin Seçimi), world-flavours (Dünya
--     Lezzetleri), best-seller (Çok Satanlar, new here).
--   * "Şefin İmza Ürünü" (0018) is renamed "Şefin Seçimi" — only if it still
--     has its 0018 name and no other label is called that.
--   * save_product_extras accepts tag: { tag_ids: [...] } (every label of the
--     product); the older tag: { tag_id } still works and replaces them.
--   * product_storefront_extras gets `tags` (every active label, in order);
--     tag_id / tag_name stay (the first label) for an older app.
--   * product_tags_admin gets seed_key.
--   * product_tags_multi_supported() lets the app see this migration is in.
--   No product, category, price, stock or order is touched.

-- ---------------------------------------------------------------------------
-- key: (product_id, tag_id)
-- ---------------------------------------------------------------------------
do $$
declare
  v_cols int;
begin
  select array_length(c.conkey, 1) into v_cols
  from pg_constraint c
  where c.conrelid = 'public.product_tag_assignments'::regclass and c.contype = 'p';
  if v_cols is distinct from 2 then
    if v_cols is not null then
      execute (select format('alter table public.product_tag_assignments drop constraint %I', c.conname)
               from pg_constraint c where c.conrelid = 'public.product_tag_assignments'::regclass and c.contype = 'p');
    end if;
    alter table public.product_tag_assignments add constraint product_tag_assignments_pkey primary key (product_id, tag_id);
  end if;
end;
$$;

create index if not exists product_tag_assignments_product_idx on public.product_tag_assignments (product_id);

-- ---------------------------------------------------------------------------
-- the icon labels
-- ---------------------------------------------------------------------------
update public.product_tags
   set name = 'Şefin Seçimi', name_key = 'şefin seçimi', updated_by = 'migration 0023'
 where seed_key = 'chef-signature'
   and name = 'Şefin İmza Ürünü'
   and not exists (select 1 from public.product_tags where name_key = 'şefin seçimi');

insert into public.product_tags (name, name_key, sort_order, seed_key, created_by, updated_by)
values ('Çok Satanlar', 'çok satanlar', 7, 'best-seller', 'migration 0023', 'migration 0023')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- read views (server only) — columns of 0018 first, in their order
-- ---------------------------------------------------------------------------
create or replace view public.product_storefront_extras
with (security_invoker = true) as
with t as (
  select a.product_id,
         (array_agg(pt.id order by pt.sort_order, pt.name))[1] as tag_id,
         (array_agg(pt.name order by pt.sort_order, pt.name))[1] as tag_name,
         max(a.updated_at) as updated_at,
         jsonb_agg(jsonb_build_object('name', pt.name, 'seed_key', pt.seed_key) order by pt.sort_order, pt.name) as tags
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

create or replace view public.product_tags_admin
with (security_invoker = true) as
select t.id, t.name, t.is_active, t.sort_order, t.updated_at,
       (select count(*) from public.product_tag_assignments a where a.tag_id = t.id)::int as product_count,
       t.seed_key
from public.product_tags t;

revoke all on table public.product_storefront_extras from public, anon, authenticated;
revoke all on table public.product_tags_admin from public, anon, authenticated;
grant select on public.product_storefront_extras to service_role;
grant select on public.product_tags_admin to service_role;

-- ---------------------------------------------------------------------------
-- save_product_extras — 0018 + several labels
-- p_payload: { actor_account, actor, product_id, expected_version,
--              details?: { ... as 0018 },
--              tag?: { tag_ids: [uuid, ...] } | { tag_id: uuid | null } }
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
    if v_t ? 'tag_ids' then
      -- every label of the product (0023): the list replaces what it had; [] = etiketsiz
      if jsonb_typeof(v_t->'tag_ids') is distinct from 'array' or jsonb_array_length(v_t->'tag_ids') > 20 then
        raise exception 'tag_not_found';
      end if;
      begin
        select coalesce(array_agg(distinct x::uuid), '{}') into v_tags
        from jsonb_array_elements_text(v_t->'tag_ids') x;
      exception when invalid_text_representation then raise exception 'tag_not_found';
      end;
      if exists (select 1 from unnest(v_tags) u where not exists (select 1 from product_tags t where t.id = u)) then
        raise exception 'tag_not_found';
      end if;
      delete from product_tag_assignments where product_id = v_id and not (tag_id = any (v_tags));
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
-- the app asks this to know the migration is in
-- ---------------------------------------------------------------------------
create or replace function public.product_tags_multi_supported()
returns boolean
language sql
stable
as $$ select true $$;

revoke all on function public.save_product_extras(jsonb) from public, anon, authenticated;
grant execute on function public.save_product_extras(jsonb) to service_role;
revoke all on function public.product_tags_multi_supported() from public, anon, authenticated;
grant execute on function public.product_tags_multi_supported() to service_role;

notify pgrst, 'reload schema';

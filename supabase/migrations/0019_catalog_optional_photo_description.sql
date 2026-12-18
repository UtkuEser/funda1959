-- Funda 1959 — a published product no longer needs a short description or a
-- photo (gerçek ürünlere geçiş, 2026-12-17).
-- Apply AFTER 0013 (catalog_products), TEST project first, by pasting into the
-- SQL editor. Safe to re-run: drop + add constraint / create or replace.
--
-- Why: the product Excel has no descriptions (nothing is made up) and not
-- every product has a photo yet. The storefront shows no description text and,
-- for a product without a photo, the Funda logo on cream; a photo can be added
-- later. Category, every size priced and the three branches' stock are still
-- required to publish. Nothing else changes.

-- once published (also after unpublishing) a product stays complete —
-- without the description and photo requirement
alter table public.catalog_products drop constraint if exists catalog_products_complete;
alter table public.catalog_products add constraint catalog_products_complete
  check (status = 'draft'
         or (category_slug is not null
             and public.catalog_sizes_complete(sizes)
             and branch_stock ?& array['gop', 'panora', 'incek']
             and published_at is not null));

-- the storefront reads products without a photo too (image_path null)
create or replace view public.catalog_storefront_products
with (security_invoker = true) as
  select p.id, p.slug, p.name, p.category_slug, p.short_description, i.object_path as image_path,
         p.sizes, p.allergens, p.cake_message, p.is_new, p.is_best_seller, p.is_gift, p.branch_stock,
         p.updated_at, p.published_at
    from public.catalog_products p
    left join public.catalog_product_images i on i.id = p.image_id
   where p.status = 'published';

revoke all on table public.catalog_storefront_products from public, anon, authenticated;
grant select on table public.catalog_storefront_products to service_role;

-- publish / unpublish — as in 0013, publishing without the description and photo checks
create or replace function public.catalog_set_product_status(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor  text := nullif(btrim(coalesce(p_payload->>'actor', '')), '');
  v_status text := p_payload->>'status';
  v_row    catalog_products%rowtype;
begin
  if p_payload->>'actor_account' is distinct from 'merkez' or v_actor is null then
    raise exception 'forbidden';
  end if;
  if v_status is null or v_status not in ('published', 'unpublished') then raise exception 'invalid_status'; end if;

  select * into v_row from catalog_products where id = p_payload->>'id' for update;
  if not found then raise exception 'not_found'; end if;
  if (p_payload->>'expected_version')::int is distinct from v_row.version then raise exception 'version_conflict'; end if;
  if v_row.status = v_status then
    return public.catalog_product_json(v_row.id); -- already so: nothing changes
  end if;

  if v_status = 'published' then
    if v_row.category_slug is null
       or not public.catalog_sizes_complete(v_row.sizes)
       or not (v_row.branch_stock ?& array['gop', 'panora', 'incek']) then
      raise exception 'incomplete';
    end if;
    update catalog_products set
      status = 'published',
      published_at = coalesce(published_at, now()),
      published_by = coalesce(published_by, v_actor),
      version = v_row.version + 1,
      updated_by = v_actor
    where id = v_row.id;
    -- stock: the panel's choice where a branch has no row yet (a later stock change is kept)
    insert into branch_product_status (branch_slug, product_id, is_active, updated_by)
    select e.key, v_row.id, e.value::boolean, v_actor from jsonb_each_text(v_row.branch_stock) e
    on conflict (branch_slug, product_id) do nothing;
  else
    if v_row.status <> 'published' then raise exception 'not_published'; end if;
    update catalog_products set
      status = 'unpublished',
      unpublished_at = now(),
      unpublished_by = v_actor,
      version = v_row.version + 1,
      updated_by = v_actor
    where id = v_row.id;
  end if;
  return public.catalog_product_json(v_row.id);
end;
$$;

revoke all on function public.catalog_set_product_status(jsonb) from public, anon, authenticated;
grant execute on function public.catalog_set_product_status(jsonb) to service_role;

-- the API sees the change right away
notify pgrst, 'reload schema';

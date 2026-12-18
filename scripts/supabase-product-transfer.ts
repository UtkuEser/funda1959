/**
 * Supabase ürün aktarımı (Aşama 2) — the files that move the local product
 * preview (LOCAL_PRODUCT_PREVIEW) into the TEST project. Writes only local
 * files; never connects to a database or to Storage:
 *
 *   node_modules/.bin/jiti scripts/supabase-product-transfer.ts <test-state.json> <out-dir>
 *
 * <test-state.json>: the old products / photo rows read (read-only) from
 * TEST: { old: [{ id, slug, image_id }], imgs: [{ id, object_path }] }.
 *
 * <out-dir> gets:
 *   2_gorseller/img/<uuid>.<ext> the photos, renamed for the product-images bucket
 *   1_ON_KONTROL.sql             read-only check BEFORE: backups, what goes, what stays, photos uploaded
 *   3_GECIS.sql                  ONE transaction: guards, backup, old products out, new in, checks
 *   4_KONTROL.sql                read-only check after 3_GECIS.sql
 *   GERI_ALMA.sql                back to the state before 3_GECIS.sql (from its backup)
 *   manifest.json                every product, photo and option as written
 *
 * Rules (nothing is made up): ids, addresses, names, categories, options and
 * prices exactly as in .data/local-product-preview.json; ingredients,
 * allergens and product codes from .data/local-product-preview-extras.json;
 * every product published, active in all three branches (as the preview
 * shows them); a product without a photo has none (the site shows the logo).
 * The photo's id, upload id and object name are derived from the product id
 * and the file's sha256, so making the files again gives the same names.
 */
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { checkDraft, publishProblems, IMAGE_RULES, imageProblem } from "../src/lib/catalog/rules";
import { registryEntry, PRODUCT_REGISTRY } from "../src/lib/catalog/product-registry";
import { checkDetails } from "../src/lib/catalog/allergens";

const ROOT = path.resolve(__dirname, "..");
const [statePath, outDir] = process.argv.slice(2);
if (!statePath || !outDir) {
  console.error("Kullanım: node_modules/.bin/jiti scripts/supabase-product-transfer.ts <test-state.json> <çıktı-klasörü>");
  process.exit(1);
}

const ACTOR = "Excel aktarımı 2026-12-18";
const BACKUP = "aktarim_yedek_20261218";
// the storefront lists by published_at, then id: one second per product keeps the preview's order
const PUBLISHED_BASE = Date.parse("2026-12-18T06:00:00.000Z");

type Preview = { generatedAt: string; products: { id: string; slug: string; name: string; categorySlug: string; sizes: { key: string; price: number; label?: string }[]; image: string | null; isGift?: boolean }[] };
type DetailRow = {
  product_code: string | null; ingredients: string | null; allergen_status: string; allergens_contains: string[]; allergens_may_contain: string[];
  nuts_contains: string[]; nuts_may_contain: string[]; lactose: string | null; allergen_warning: string | null;
};
type Extras = { details: Record<string, DetailRow> };
type TestState = { old: { id: string; slug: string; image_id: string | null }[]; imgs: { id: string; object_path: string }[] };

const preview = JSON.parse(readFileSync(path.join(ROOT, ".data/local-product-preview.json"), "utf8")) as Preview;
const extras = JSON.parse(readFileSync(path.join(ROOT, ".data/local-product-preview-extras.json"), "utf8")) as Extras;
const state = JSON.parse(readFileSync(statePath, "utf8")) as TestState;

const problems: { id: string; name: string; problem: string }[] = [];
const fail = (p: { id: string; name: string }, problem: string) => problems.push({ id: p.id, name: p.name, problem });

/* ---------------------------------------------------------------- photos */

const MIME: Record<string, "image/webp" | "image/jpeg" | "image/png"> = { ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png" };

/** width / height / animated from the file's own header (WebP, PNG, JPEG) */
function imageInfo(b: Buffer, mime: string): { width: number; height: number; animated: boolean } | null {
  if (mime === "image/webp") {
    if (b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WEBP") return null;
    const kind = b.toString("ascii", 12, 16);
    if (kind === "VP8 ") return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff, animated: false };
    if (kind === "VP8L") {
      const [b0, b1, b2, b3] = [b[21], b[22], b[23], b[24]];
      return { width: 1 + (((b1 & 0x3f) << 8) | b0), height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)), animated: false };
    }
    if (kind === "VP8X") return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3), animated: (b[20] & 0x02) !== 0 };
    return null;
  }
  if (mime === "image/png") {
    if (b.readUInt32BE(0) !== 0x89504e47) return null;
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), animated: b.includes(Buffer.from("acTL")) };
  }
  if (mime === "image/jpeg") {
    let i = 2;
    while (i < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7), animated: false };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}

/** a v4-shaped uuid from a hash, so the same product and file always get the same names */
function uuidFrom(seed: string): string {
  const h = createHash("sha256").update(seed).digest("hex").split("");
  h[12] = "4";
  h[16] = "89ab"[parseInt(h[16], 16) & 3];
  const s = h.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
}

/* -------------------------------------------------------------- products */

type ImageRow = { id: string; client_upload_id: string; object_path: string; sha256: string; mime: string; width: number; height: number; bytes: number; uploaded_by: string; source: string };
type ProductRow = {
  id: string; slug: string; status: "published"; name: string; category_slug: string; short_description: string; image_id: string | null;
  sizes: { key: string; price: number; label?: string }[]; branch_stock: Record<string, boolean>; allergens: null;
  cake_message: boolean; is_new: boolean; is_best_seller: boolean; is_gift: boolean; version: 1; client_request_id: string;
  created_by: string; updated_by: string; published_at: string; published_by: string;
};

const images: ImageRow[] = [];
const products: ProductRow[] = [];
const details: Record<string, unknown>[] = [];
const files: { from: string; to: string }[] = [];
const seenIds = new Set<string>();
const seenSlugs = new Set<string>();
const seenCodes = new Set<string>();
const registryBySlug = new Map(PRODUCT_REGISTRY.map((e) => [e.slug, e]));

preview.products.forEach((p, i) => {
  if (!/^n[0-9a-f]{12}$/.test(p.id)) return fail(p, "kimlik veritabanı biçimine uymuyor");
  if (seenIds.has(p.id)) return fail(p, "kimlik iki kez var");
  if (seenSlugs.has(p.slug)) return fail(p, `adres iki kez var (${p.slug})`);
  seenIds.add(p.id);
  seenSlugs.add(p.slug);

  // the panel's own rules (also 0013 / 0019 / 0020's): a product the panel could save and publish
  const draft = checkDraft({ name: p.name, categorySlug: p.categorySlug, shortDescription: "", imageId: null, sizes: p.sizes, branchStock: { gop: true, panora: true, incek: true }, isGift: p.isGift ?? false });
  if (!draft.ok) return fail(p, `panel kuralı: ${Object.values(draft.errors).join(" ")}`);
  if (draft.slug !== p.slug && !registryBySlug.has(p.slug)) return fail(p, `adres adla uyuşmuyor (${p.slug} ≠ ${draft.slug})`);
  const publish = publishProblems(draft.value);
  if (Object.keys(publish).length > 0) return fail(p, `yayın koşulu: ${Object.values(publish).join(" ")}`);
  // the options exactly as in the preview (order, names, prices): nothing re-sorted or renamed
  if (JSON.stringify(draft.value.sizes) !== JSON.stringify(p.sizes)) return fail(p, "seçenekler kurallardan geçerken değişti");

  // permanent code: the registry's, the same in the extras
  const reg = registryBySlug.get(p.slug);
  const d = extras.details[p.id];
  if (!reg) return fail(p, "kalıcı ürün kodu listesinde yok");
  if (!d) return fail(p, "içindekiler / alerjen kaydı yok");
  if (d.product_code !== reg.code) return fail(p, `ürün kodu uyuşmuyor (${d.product_code} ≠ ${reg.code})`);
  if (registryEntry(reg.code)?.category !== p.categorySlug) return fail(p, `kategori kod listesindekinden farklı (${p.categorySlug} ≠ ${reg.category})`);
  if (seenCodes.has(reg.code)) return fail(p, `ürün kodu iki kez var (${reg.code})`);
  seenCodes.add(reg.code);
  const checked = checkDetails({
    productCode: d.product_code,
    ingredients: d.ingredients ?? null,
    allergens: {
      status: d.allergen_status, contains: d.allergens_contains, mayContain: d.allergens_may_contain,
      nutsContain: d.nuts_contains, nutsMayContain: d.nuts_may_contain, lactose: d.lactose, warning: d.allergen_warning,
    },
  });
  if (!checked.ok) return fail(p, `alerjen bilgisi: ${Object.values(checked.errors).join(" ")}`);

  // photo
  let imageId: string | null = null;
  if (p.image) {
    const file = path.join(ROOT, "public", p.image);
    const ext = path.extname(file).toLowerCase();
    const mime = MIME[ext];
    let bytes: Buffer;
    try {
      bytes = readFileSync(file);
    } catch {
      return fail(p, `görsel dosyası yok (${p.image})`);
    }
    if (!mime) return fail(p, `görsel türü desteklenmiyor (${ext})`);
    const info = imageInfo(bytes, mime);
    if (!info) return fail(p, "görsel okunamadı");
    const problem = imageProblem({ ...info, bytes: bytes.length });
    if (problem) return fail(p, `görsel: ${problem}`);
    const sha = createHash("sha256").update(bytes).digest("hex");
    const uuid = uuidFrom(`funda-product-image:${p.id}:${sha}`);
    const objectPath = `img/${uuid}${ext === ".jpeg" ? ".jpg" : ext}`;
    imageId = uuid;
    images.push({ id: uuid, client_upload_id: uuid, object_path: objectPath, sha256: sha, mime, width: info.width, height: info.height, bytes: bytes.length, uploaded_by: ACTOR, source: p.image });
    files.push({ from: file, to: objectPath });
  }

  products.push({
    id: p.id, slug: p.slug, status: "published", name: p.name, category_slug: p.categorySlug, short_description: "", image_id: imageId,
    sizes: p.sizes, branch_stock: { gop: true, panora: true, incek: true }, allergens: null,
    cake_message: false, is_new: false, is_best_seller: false, is_gift: p.isGift ?? false, version: 1,
    client_request_id: `aktarim-2026-12-18-${p.id}`, created_by: ACTOR, updated_by: ACTOR,
    published_at: new Date(PUBLISHED_BASE + i * 1000).toISOString(), published_by: ACTOR,
  });
  details.push({
    product_id: p.id, product_code: d.product_code, ingredients: d.ingredients ?? null,
    allergen_status: d.allergen_status, allergens_contains: d.allergens_contains, allergens_may_contain: d.allergens_may_contain,
    nuts_contains: d.nuts_contains, nuts_may_contain: d.nuts_may_contain, lactose: d.lactose ?? null, allergen_warning: d.allergen_warning ?? null,
    version: 1, updated_by: ACTOR,
  });
});
void IMAGE_RULES;

const ok = new Set(products.map((p) => p.id));
const branchRows = products.flatMap((p) => ["gop", "panora", "incek"].map((b) => ({ branch_slug: b, product_id: p.id, is_active: true, updated_by: ACTOR })));

/* ------------------------------------------------------------- old rows */

const oldIds = state.old.map((p) => p.id).sort();
const oldImageIds = state.imgs.map((i) => i.id).sort();
const newIds = products.map((p) => p.id).sort();
const clash = oldIds.filter((id) => ok.has(id));
if (clash.length) throw new Error(`eski ve yeni ürün kimliği aynı: ${clash.join(", ")}`);

/* ------------------------------------------------------------------ SQL */

const sqlList = (xs: string[]) => (xs.length ? `array[${xs.map((x) => `'${x}'`).join(", ")}]::text[]` : "array[]::text[]");
const uuidList = (xs: string[]) => (xs.length ? `array[${xs.map((x) => `'${x}'`).join(", ")}]::uuid[]` : "array[]::uuid[]");
const json = (v: unknown) => {
  const s = JSON.stringify(v);
  if (s.includes("$veri$")) throw new Error("veri $veri$ içeriyor");
  return `$veri$${s}$veri$::jsonb`;
};
const objectNames = images.map((i) => i.object_path);
const withImage = products.filter((p) => p.image_id).length;

const head = (title: string, lines: string[]) =>
  `-- =============================================================================\n-- FUNDA 1959 — ${title}\n${lines.map((l) => `-- ${l}`.trimEnd()).join("\n")}\n-- =============================================================================\n`;

const guards = `do $$
begin
  if (select name from public.app_environment limit 1) is distinct from 'test' then
    raise exception 'DUR: yalnızca funda1959-test içindir';
  end if;
  if to_regprocedure('public.catalog_weight_price(numeric, integer)') is null or to_regclass('public.product_details') is null then
    raise exception 'DUR: önce 0016–0020 paketi uygulanmalı';
  end if;
end $$;
`;

const gecis = `${head("AŞAMA 2 · ÜRÜN GEÇİŞİ (eski 46 test ürünü çıkar, 215 ürün girer)", [
  "Yalnızca Supabase TEST (funda1959-test). TEK işlemdir: bir adım hata verirse hiçbir şey değişmez.",
  "ÖN KOŞUL: 2_gorseller/img klasöründeki " + images.length + " görsel product-images bucket'ının img klasörüne yüklenmiş olmalı",
  "(yüklenmemişse bu dosya 'DUR: görseller eksik' der ve hiçbir şeyi değiştirmez).",
  "",
  "Sırasıyla: ön koşullar → yedek (" + BACKUP + ") → eski ürünlerin kaldırılması →",
  "yeni ürünler, görsel kayıtları, şube stokları, içindekiler / alerjenler → işlem içi doğrulama.",
  "Siparişler, müşteriler, kampanyalar, teslimat bölgeleri, fiyat geçmişi DEĞİŞMEZ.",
  "Storage'daki eski " + oldImageIds.length + " görsel dosyası SİLİNMEZ (kayıtları kalkar; dosyalar ayrı adımda).",
  "Oluşturulma: " + new Date().toISOString().slice(0, 10) + " · ürün " + products.length + " · görsel " + images.length + " · görselsiz " + (products.length - withImage),
])}
begin;

-- 1. ön koşullar -------------------------------------------------------------------
${guards}
do $$
declare
  v_old  text[] := ${sqlList(oldIds)};
  v_new  text[] := ${sqlList(newIds)};
  v_objs text[] := ${sqlList(objectNames)};
  v_n    integer;
begin
  -- yeni görseller Storage'da mı
  select count(*) into v_n from storage.objects where bucket_id = 'product-images' and name = any(v_objs);
  if v_n <> cardinality(v_objs) then
    raise exception 'DUR: görseller eksik — Storage''da % / % bulundu; önce 2_gorseller/img klasörünü yükleyin', v_n, cardinality(v_objs);
  end if;
  -- beklenmeyen bir ürün varsa (ör. panelden yeni eklenmiş) körlemesine silinmez
  if exists (select 1 from catalog_products where not (id = any(v_old) or id = any(v_new))) then
    raise exception 'DUR: beklenmeyen ürün var: %', (select string_agg(id || ' ' || slug, ', ') from catalog_products where not (id = any(v_old) or id = any(v_new)));
  end if;
  -- eski ürünlere bağlı sipariş kalemi olmamalı (geçmiş siparişler korunur)
  if exists (select 1 from order_items where product_id = any(v_old)) then
    raise exception 'DUR: eski test ürünlerine bağlı sipariş kalemi var; silme yapılmaz';
  end if;
  -- yeni bir ürünün adresi başka bir ürünce kullanılıyorsa dur (eskiler silinecek, o yüzden onlar hariç)
  if exists (select 1 from catalog_products c
              join jsonb_to_recordset(${json(products.map((p) => ({ id: p.id, slug: p.slug })))}) as x(id text, slug text)
                on x.slug = c.slug and x.id <> c.id
             where not (c.id = any(v_old))) then
    raise exception 'DUR: adres çakışması';
  end if;
end $$;

-- 2. yedek (ilk çalıştırmada; ikinci kez çalışırsa ilk yedek korunur) -------------
do $$
declare
  v_t text;
begin
  if exists (select 1 from pg_namespace where nspname = '${BACKUP}') then
    raise notice 'Yedek şeması zaten var: ilk yedek korunuyor.';
    return;
  end if;
  execute 'create schema ${BACKUP}';
  execute 'revoke all on schema ${BACKUP} from public';
  foreach v_t in array array['catalog_products', 'catalog_product_images', 'branch_product_status', 'product_prices',
                             'product_visibility', 'product_details', 'product_tag_assignments'] loop
    execute format('create table ${BACKUP}.%I as table public.%I', v_t, v_t);
  end loop;
  execute $q$create table ${BACKUP}.storage_nesneleri as
            select name, created_at from storage.objects where bucket_id = 'product-images'$q$;
  execute $q$create table ${BACKUP}.sayimlar (tablo text primary key, n bigint not null)$q$;
  execute $q$
    insert into ${BACKUP}.sayimlar (tablo, n)
    select c.relname, (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text::bigint
      from pg_class c join pg_namespace s on s.oid = c.relnamespace
     where s.nspname = 'public' and c.relkind in ('r', 'p')$q$;
  execute $q$create table ${BACKUP}.kayit (calisma serial primary key, zaman timestamptz not null default now(), aciklama text not null)$q$;
  execute 'revoke all on all tables in schema ${BACKUP} from public';
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema ${BACKUP} from anon, authenticated';
    execute 'revoke all on all tables in schema ${BACKUP} from anon, authenticated';
  end if;
end $$;

-- 3. eski test ürünleri (${oldIds.length}) ve bağlı kayıtları ------------------------------
delete from public.branch_product_status   where product_id = any(${sqlList(oldIds)});
delete from public.product_prices          where product_id = any(${sqlList(oldIds)});
delete from public.product_tag_assignments where product_id = any(${sqlList(oldIds)});
delete from public.product_details         where product_id = any(${sqlList(oldIds)});
delete from public.product_visibility      where product_id = any(${sqlList(oldIds)});
delete from public.catalog_products        where id = any(${sqlList(oldIds)});
-- görsel kayıtları: artık hiçbir ürünün kullanmadığı eski kayıtlar (dosyalar Storage'da kalır)
delete from public.catalog_product_images i
 where i.id = any(${uuidList(oldImageIds)})
   and not exists (select 1 from public.catalog_products p where p.image_id = i.id);

-- 4. görsel kayıtları (${images.length}) -------------------------------------------------
insert into public.catalog_product_images (id, client_upload_id, object_path, sha256, mime, width, height, bytes, uploaded_by)
select x.id, x.client_upload_id, x.object_path, x.sha256, x.mime, x.width, x.height, x.bytes, x.uploaded_by
  from jsonb_to_recordset(${json(images.map((i) => ({ ...i, source: undefined })))})
       as x(id uuid, client_upload_id text, object_path text, sha256 text, mime text, width int, height int, bytes int, uploaded_by text)
on conflict do nothing;

-- 5. ürünler (${products.length}, hepsi yayında) ------------------------------------------
insert into public.catalog_products (id, slug, status, name, category_slug, short_description, image_id, sizes, branch_stock, allergens,
                                     cake_message, is_new, is_best_seller, is_gift, version, client_request_id,
                                     created_by, updated_by, published_at, published_by)
select x.id, x.slug, x.status, x.name, x.category_slug, x.short_description, x.image_id, x.sizes, x.branch_stock, x.allergens,
       x.cake_message, x.is_new, x.is_best_seller, x.is_gift, x.version, x.client_request_id,
       x.created_by, x.updated_by, x.published_at, x.published_by
  from jsonb_to_recordset(${json(products)})
       as x(id text, slug text, status text, name text, category_slug text, short_description text, image_id uuid, sizes jsonb,
            branch_stock jsonb, allergens text, cake_message boolean, is_new boolean, is_best_seller boolean, is_gift boolean,
            version int, client_request_id text, created_by text, updated_by text, published_at timestamptz, published_by text)
on conflict do nothing;

-- 6. şube stokları (${branchRows.length}: her ürün üç şubede aktif) --------------------------
insert into public.branch_product_status (branch_slug, product_id, is_active, updated_by)
select p.id, x.id, true, '${ACTOR}'
  from unnest(${sqlList(newIds)}) as x(id)
 cross join unnest(array['gop', 'panora', 'incek']) as p(id)
on conflict (branch_slug, product_id) do nothing;

-- 7. içindekiler, alerjenler, ürün kodları (${details.length}) ------------------------------
insert into public.product_details (product_id, product_code, ingredients, allergen_status, allergens_contains, allergens_may_contain,
                                    nuts_contains, nuts_may_contain, lactose, allergen_warning, version, updated_by)
select x.product_id, x.product_code, x.ingredients, x.allergen_status, x.allergens_contains, x.allergens_may_contain,
       x.nuts_contains, x.nuts_may_contain, x.lactose, x.allergen_warning, x.version, x.updated_by
  from jsonb_to_recordset(${json(details)})
       as x(product_id text, product_code text, ingredients text, allergen_status text, allergens_contains text[],
            allergens_may_contain text[], nuts_contains text[], nuts_may_contain text[], lactose text, allergen_warning text,
            version int, updated_by text)
on conflict do nothing;

-- 8. işlem içi doğrulama: biri tutmazsa hiçbir şey kalmaz ------------------------------
do $$
declare
  v_new text[] := ${sqlList(newIds)};
begin
  if (select count(*) from catalog_products where status = 'published' and id = any(v_new)) <> ${products.length} then
    raise exception 'DOĞRULAMA: yayında ürün sayısı ${products.length} değil';
  end if;
  if (select count(*) from catalog_products) <> ${products.length} then
    raise exception 'DOĞRULAMA: toplam ürün sayısı ${products.length} değil';
  end if;
  if (select count(*) from catalog_storefront_products where id = any(v_new)) <> ${products.length} then
    raise exception 'DOĞRULAMA: vitrin görünümünde ${products.length} ürün yok';
  end if;
  if (select count(*) from catalog_products where id = any(v_new) and image_id is not null) <> ${withImage} then
    raise exception 'DOĞRULAMA: görselli ürün sayısı ${withImage} değil';
  end if;
  if (select count(*) from branch_product_status where product_id = any(v_new) and is_active) <> ${branchRows.length} then
    raise exception 'DOĞRULAMA: şube stok satırı ${branchRows.length} değil';
  end if;
  if (select count(*) from product_details where product_id = any(v_new) and product_code is not null) <> ${details.length} then
    raise exception 'DOĞRULAMA: ürün kodu / içindekiler satırı ${details.length} değil';
  end if;
  -- yazılan seçenekler ve fiyatlar kaynakla birebir aynı
  if exists (select 1 from catalog_products c
               join jsonb_to_recordset(${json(products.map((p) => ({ id: p.id, sizes: p.sizes, category_slug: p.category_slug, name: p.name, is_gift: p.is_gift })))})
                    as x(id text, sizes jsonb, category_slug text, name text, is_gift boolean) on x.id = c.id
              where c.sizes <> x.sizes or c.category_slug <> x.category_slug or c.name <> x.name or c.is_gift <> x.is_gift) then
    raise exception 'DOĞRULAMA: yazılan ürün bilgisi kaynakla aynı değil';
  end if;
  if exists (select 1 from catalog_products where id = any(${sqlList(oldIds)})) then
    raise exception 'DOĞRULAMA: eski ürün kaldı';
  end if;
end $$;

insert into ${BACKUP}.kayit (aciklama) values ('Aşama 2 ürün geçişi: ${oldIds.length} eski çıktı, ${products.length} yeni girdi');

notify pgrst, 'reload schema';

commit;

select 'ÜRÜN GEÇİŞİ TAMAMLANDI — şimdi 4_KONTROL.sql çalıştırın' as durum,
       (select count(*) from public.catalog_storefront_products) as vitrindeki_urun,
       (select count(*) from public.catalog_products where image_id is null) as gorselsiz_urun,
       now() as zaman;
`;

const kontrol = `${head("AŞAMA 2 · KONTROL (yalnızca okur)", ["3_GECIS.sql başarıyla bittikten sonra çalıştırın. Her satır OK veya BİLGİ olmalı."])}
with
yeni as (select unnest(${sqlList(newIds)}) as id),
eski as (select unnest(${sqlList(oldIds)}) as id),
nesneler as (select unnest(${sqlList(objectNames)}) as name),
satirlar (sira, bolum, kontrol, sonuc, durum) as (
  select 10, 'Ortam', 'Proje işareti', (select name from public.app_environment limit 1),
         case when (select name from public.app_environment limit 1) = 'test' then 'OK' else 'HATA' end
  union all select 20, 'Ürün', 'Toplam ürün', (select count(*)::text from public.catalog_products),
         case when (select count(*) from public.catalog_products) = ${products.length} then 'OK' else 'HATA' end
  union all select 21, 'Ürün', 'Vitrindeki ürün (yayında)', (select count(*)::text from public.catalog_storefront_products),
         case when (select count(*) from public.catalog_storefront_products) = ${products.length} then 'OK' else 'HATA' end
  union all select 22, 'Ürün', 'Aktarılan ürünlerin tamamı var', (select count(*)::text from public.catalog_products where id in (select id from yeni)),
         case when (select count(*) from public.catalog_products where id in (select id from yeni)) = ${products.length} then 'OK' else 'HATA' end
  union all select 23, 'Ürün', 'Eski test ürünü kalmadı', (select count(*)::text from public.catalog_products where id in (select id from eski)),
         case when not exists (select 1 from public.catalog_products where id in (select id from eski)) then 'OK' else 'HATA' end
  union all select 24, 'Ürün', 'Aynı adres iki kez yok', (select (count(*) - count(distinct slug))::text from public.catalog_products),
         case when (select count(*) = count(distinct slug) from public.catalog_products) then 'OK' else 'HATA' end
  union all select 30, 'Görsel', 'Görselli ürün', (select count(*)::text from public.catalog_products where image_id is not null),
         case when (select count(*) from public.catalog_products where image_id is not null) = ${withImage} then 'OK' else 'HATA' end
  union all select 31, 'Görsel', 'Görselsiz ürün (sitede logo)', (select count(*)::text from public.catalog_products where image_id is null),
         case when (select count(*) from public.catalog_products where image_id is null) = ${products.length - withImage} then 'OK' else 'HATA' end
  union all select 32, 'Görsel', 'Görsel dosyaları Storage''da', (select count(*)::text from storage.objects where bucket_id = 'product-images' and name in (select name from nesneler)),
         case when (select count(*) from storage.objects where bucket_id = 'product-images' and name in (select name from nesneler)) = ${images.length} then 'OK' else 'HATA' end
  union all select 33, 'Görsel', 'Eski görsel dosyaları (kaydı yok; ayrı adımda silinecek)',
         (select count(*)::text from storage.objects o where o.bucket_id = 'product-images'
            and not exists (select 1 from public.catalog_product_images i where i.object_path = o.name)), 'BİLGİ'
  union all select 40, 'Seçenek', 'Seçenek sayısı (kayıtlı)', (select count(*)::text from public.catalog_products p, jsonb_array_elements(p.sizes)), 'BİLGİ'
  union all select 41, 'Seçenek', '1 kg fiyatlı ürün (500 g / 750 g otomatik)', (select count(*)::text from public.catalog_products where sizes @> '[{"key":"1kg"}]'), 'BİLGİ'
  union all select 42, 'Seçenek', 'Kendi seçenek adı olan ürün', (select count(*)::text from public.catalog_products p where exists (select 1 from jsonb_array_elements(p.sizes) e where e ? 'label')), 'BİLGİ'
  union all select 43, 'Seçenek', 'Kilo ürününe kayıtlı 500 g / 750 g fiyatı', (select count(*)::text from public.product_prices pp join public.catalog_products p on p.id = pp.product_id where pp.variant_key in ('500g', '750g') and p.sizes @> '[{"key":"1kg"}]'),
         case when exists (select 1 from public.product_prices pp join public.catalog_products p on p.id = pp.product_id where pp.variant_key in ('500g', '750g') and p.sizes @> '[{"key":"1kg"}]') then 'HATA' else 'OK' end
  union all select 50, 'Bilgi', 'Ürün kodu ve içindekiler', (select count(*)::text from public.product_details where product_id in (select id from yeni) and product_code is not null),
         case when (select count(*) from public.product_details where product_id in (select id from yeni) and product_code is not null) = ${details.length} then 'OK' else 'HATA' end
  union all select 51, 'Bilgi', 'Alerjen bilgisi beyan edilmiş', (select count(*)::text from public.product_details where product_id in (select id from yeni) and allergen_status = 'declared'), 'BİLGİ'
  union all select 52, 'Bilgi', 'Hediyelik işaretli', (select count(*)::text from public.catalog_products where is_gift), 'BİLGİ'
  union all select 60, 'Şube', 'Aktif şube stok satırı (her ürün × 3)', (select count(*)::text from public.branch_product_status where product_id in (select id from yeni) and is_active),
         case when (select count(*) from public.branch_product_status where product_id in (select id from yeni) and is_active) = ${branchRows.length} then 'OK' else 'HATA' end
  union all select 61, 'Şube', 'Eski ürünlerin şube satırı kalmadı', (select count(*)::text from public.branch_product_status where product_id in (select id from eski)),
         case when not exists (select 1 from public.branch_product_status where product_id in (select id from eski)) then 'OK' else 'HATA' end
  union all select 70, 'Korunan', 'Siparişler', (select count(*)::text from public.orders) || ' (önce ' || coalesce((select n::text from ${BACKUP}.sayimlar where tablo = 'orders'), '?') || ')',
         case when (select count(*) from public.orders) >= coalesce((select n from ${BACKUP}.sayimlar where tablo = 'orders'), 0) then 'OK' else 'HATA' end
  union all select 71, 'Korunan', 'Sipariş kalemleri', (select count(*)::text from public.order_items) || ' (önce ' || coalesce((select n::text from ${BACKUP}.sayimlar where tablo = 'order_items'), '?') || ')',
         case when (select count(*) from public.order_items) >= coalesce((select n from ${BACKUP}.sayimlar where tablo = 'order_items'), 0) then 'OK' else 'HATA' end
  union all select 72, 'Korunan', 'Müşteriler', (select count(*)::text from public.customers) || ' (önce ' || coalesce((select n::text from ${BACKUP}.sayimlar where tablo = 'customers'), '?') || ')',
         case when (select count(*) from public.customers) >= coalesce((select n from ${BACKUP}.sayimlar where tablo = 'customers'), 0) then 'OK' else 'HATA' end
  union all select 73, 'Korunan', 'Kampanyalar', (select count(*)::text from public.campaigns) || ' (önce ' || coalesce((select n::text from ${BACKUP}.sayimlar where tablo = 'campaigns'), '?') || ')',
         case when (select count(*) from public.campaigns) = coalesce((select n from ${BACKUP}.sayimlar where tablo = 'campaigns'), -1) then 'OK' else 'DİKKAT' end
  union all select 74, 'Korunan', 'Teslimat bölgeleri', (select count(*)::text from public.delivery_areas),
         case when (select count(*) from public.delivery_areas) = coalesce((select n from ${BACKUP}.sayimlar where tablo = 'delivery_areas'), -1) then 'OK' else 'DİKKAT' end
  union all select 75, 'Korunan', 'Eski ürünlerin yedeği', (select count(*)::text from ${BACKUP}.catalog_products) || ' ürün, ' || (select count(*)::text from ${BACKUP}.catalog_product_images) || ' görsel kaydı',
         case when (select count(*) from ${BACKUP}.catalog_products) = ${oldIds.length} then 'OK' else 'DİKKAT' end
  union all select 80, 'Fiyat', '750 TL/kg örneği → 500 g / 750 g', public.catalog_weight_price(750, 500) || ' / ' || public.catalog_weight_price(750, 750), 'BİLGİ'
  union all select 100 + row_number() over (order by category_slug)::int, 'Kategori', category_slug, count(*)::text, 'BİLGİ'
    from public.catalog_products group by category_slug
)
select sira, bolum, kontrol, sonuc, durum from satirlar order by sira;
`;

// read-only, before anything: the backups, what will be removed, what must stay, whether the images are there
const STAGE1 = "gecis_yedek_20261218";
const countOf = (sql: string) => `(xpath('/row/n/text()', query_to_xml('${sql.replace(/'/g, "''")}', false, true, '')))[1]::text::bigint`;
const ifTable = (table: string, expr: string, otherwise = "null") => `case when to_regclass('${table}') is not null then ${expr} else ${otherwise} end`;
const onKontrol = `${head("AŞAMA 2 · ÖN KONTROL (yalnızca okur, hiçbir şeyi değiştirmez)", [
  "3_GECIS.sql'den ÖNCE çalıştırın: yedekler, silinecek eski kayıtlar, korunacak kayıtlar ve görsellerin yüklenip yüklenmediği.",
  "HATA satırı varsa 3_GECIS.sql'i çalıştırmayın. 'BEKLİYOR' yalnızca görseller henüz yüklenmediyse çıkar.",
])}
with
yeni as (select unnest(${sqlList(newIds)}) as id),
eski as (select unnest(${sqlList(oldIds)}) as id),
nesneler as (select unnest(${sqlList(objectNames)}) as name),
adresler as (select * from jsonb_to_recordset(${json(products.map((p) => ({ id: p.id, slug: p.slug })))}) as x(id text, slug text)),
satirlar (sira, bolum, kontrol, sonuc, durum) as (
  select 10, 'Ortam', 'Proje işareti', (select name from public.app_environment limit 1),
         case when (select name from public.app_environment limit 1) = 'test' then 'OK' else 'HATA' end
  union all select 11, 'Ortam', '0016–0020 paketi kurulu', case when to_regprocedure('public.catalog_weight_price(numeric, integer)') is not null and to_regclass('public.product_details') is not null then 'evet' else 'hayır' end,
         case when to_regprocedure('public.catalog_weight_price(numeric, integer)') is not null and to_regclass('public.product_details') is not null then 'OK' else 'HATA' end
  union all select 12, 'Yedek', 'Aşama 1 yedeği (${STAGE1}) tablo sayısı', (select count(*)::text from pg_tables where schemaname = '${STAGE1}'),
         case when (select count(*) from pg_tables where schemaname = '${STAGE1}') > 0 then 'OK' else 'HATA' end
  union all select 13, 'Yedek', 'Aşama 1 yedeği dışarıya kapalı',
         case when not exists (select 1 from pg_namespace where nspname = '${STAGE1}') then '(yedek yok)'
              when has_schema_privilege('anon', '${STAGE1}', 'usage') or has_schema_privilege('authenticated', '${STAGE1}', 'usage') then 'AÇIK' else 'kapalı' end,
         case when exists (select 1 from pg_namespace where nspname = '${STAGE1}')
               and not has_schema_privilege('anon', '${STAGE1}', 'usage') and not has_schema_privilege('authenticated', '${STAGE1}', 'usage') then 'OK' else 'HATA' end
  union all select 14, 'Yedek', 'Aşama 1 yedeğindeki ürün sayısı', ${ifTable(`${STAGE1}.catalog_products`, `${countOf(`select count(*) as n from ${STAGE1}.catalog_products`)}::text`, "'(yok)'")},
         ${ifTable(`${STAGE1}.catalog_products`, `case when ${countOf(`select count(*) as n from ${STAGE1}.catalog_products`)} = ${oldIds.length} then 'OK' else 'DİKKAT' end`, "'HATA'")}
  union all select 15, 'Yedek', 'Ürünler Aşama 1 yedeğinden beri değişmedi (fark)',
         ${ifTable(`${STAGE1}.catalog_products`, `(${countOf(`select count(*) as n from ((table ${STAGE1}.catalog_products except table public.catalog_products) union all (table public.catalog_products except table ${STAGE1}.catalog_products)) f`)})::text`, "'(yok)'")},
         ${ifTable(`${STAGE1}.catalog_products`, `case when ${countOf(`select count(*) as n from ((table ${STAGE1}.catalog_products except table public.catalog_products) union all (table public.catalog_products except table ${STAGE1}.catalog_products)) f`)} = 0 then 'OK' else 'DİKKAT' end`, "'HATA'")}
  union all select 16, 'Yedek', 'Aşama 2 yedeği (${BACKUP})',
         case when exists (select 1 from pg_namespace where nspname = '${BACKUP}') then 'VAR — GECIS daha önce çalışmış; ilk yedek korunur' else 'henüz yok (3_GECIS.sql ilk adımda alır)' end, 'BİLGİ'
  union all select 20, 'Eski ürün', 'Mevcut ürün (silinecek eski test ürünleri)', (select count(*)::text from public.catalog_products where id in (select id from eski)),
         case when (select count(*) from public.catalog_products where id in (select id from eski)) = ${oldIds.length} then 'OK'
              when (select count(*) from public.catalog_products where id in (select id from yeni)) = ${products.length} then 'BİLGİ' else 'DİKKAT' end
  union all select 21, 'Eski ürün', 'Listede olmayan (beklenmeyen) ürün', (select coalesce(string_agg(id || ' ' || slug, ', '), '0') from public.catalog_products where id not in (select id from eski) and id not in (select id from yeni)),
         case when exists (select 1 from public.catalog_products where id not in (select id from eski) and id not in (select id from yeni)) then 'HATA' else 'OK' end
  union all select 22, 'Eski ürün', 'Eski ürünlere bağlı sipariş kalemi', (select count(*)::text from public.order_items where product_id in (select id from eski)),
         case when exists (select 1 from public.order_items where product_id in (select id from eski)) then 'HATA' else 'OK' end
  union all select 23, 'Eski ürün', 'Silinecek şube / fiyat / bilgi / etiket / görünürlük satırı',
         (select count(*) from public.branch_product_status where product_id in (select id from eski)) || ' / ' ||
         (select count(*) from public.product_prices where product_id in (select id from eski)) || ' / ' ||
         (select count(*) from public.product_details where product_id in (select id from eski)) || ' / ' ||
         (select count(*) from public.product_tag_assignments where product_id in (select id from eski)) || ' / ' ||
         (select count(*) from public.product_visibility where product_id in (select id from eski)), 'BİLGİ'
  union all select 24, 'Eski ürün', 'Silinecek görsel kaydı (dosyalar Storage''da kalır)', (select count(*)::text from public.catalog_product_images where id = any(${uuidList(oldImageIds)})), 'BİLGİ'
  union all select 30, 'Yeni ürün', 'Adres çakışması (eski test ürünleri hariç)',
         (select count(*)::text from public.catalog_products c join adresler a on a.slug = c.slug and a.id <> c.id where c.id not in (select id from eski)),
         case when exists (select 1 from public.catalog_products c join adresler a on a.slug = c.slug and a.id <> c.id where c.id not in (select id from eski)) then 'HATA' else 'OK' end
  union all select 31, 'Yeni ürün', 'Eski test ürünüyle aynı adres (silindiği için sorun değil)',
         (select coalesce(string_agg(c.slug, ', '), '0') from public.catalog_products c join adresler a on a.slug = c.slug and a.id <> c.id where c.id in (select id from eski)), 'BİLGİ'
  union all select 32, 'Görsel', 'Yeni görseller Storage''da (img klasörü)', (select count(*)::text from storage.objects where bucket_id = 'product-images' and name in (select name from nesneler)) || ' / ${images.length}',
         case when (select count(*) from storage.objects where bucket_id = 'product-images' and name in (select name from nesneler)) = ${images.length} then 'OK' else 'BEKLİYOR' end
  union all select 40, 'Korunacak', 'Siparişler / sipariş kalemleri', (select count(*) from public.orders) || ' / ' || (select count(*) from public.order_items), 'BİLGİ'
  union all select 41, 'Korunacak', 'Müşteriler', (select count(*)::text from public.customers), 'BİLGİ'
  union all select 42, 'Korunacak', 'Kampanyalar', (select count(*)::text from public.campaigns), 'BİLGİ'
  union all select 43, 'Korunacak', 'Teslimat bölgeleri', (select count(*)::text from public.delivery_areas), 'BİLGİ'
  union all select 44, 'Korunacak', 'Kod ürünü (p…) görünürlük / fiyat / şube satırı (dokunulmaz)',
         (select count(*) from public.product_visibility where product_id like 'p%') || ' / ' ||
         (select count(*) from public.product_prices where product_id like 'p%') || ' / ' ||
         (select count(*) from public.branch_product_status where product_id like 'p%'), 'BİLGİ'
)
select sira, bolum, kontrol, sonuc, durum from satirlar order by sira;
`;

const geriAlma = `${head("AŞAMA 2 · GERİ ALMA (yalnızca gerekirse, danıştıktan sonra)", [
  "3_GECIS.sql'den önceki ürün durumuna döner: 215 yeni ürün ve bağlı kayıtları çıkar, eski " + oldIds.length + " ürün yedekten geri gelir.",
  "Tek işlemdir. Yüklenen görsel dosyaları Storage'da kalır (kayıtları kalkar).",
  "Durur: aktarılan ürünlere sonradan sipariş verilmişse (geçmiş korunur, bana danışın).",
])}
begin;
${guards}
do $$
begin
  if to_regclass('${BACKUP}.catalog_products') is null then
    raise exception 'DUR: yedek (${BACKUP}) yok';
  end if;
  if exists (select 1 from public.order_items where product_id = any(${sqlList(newIds)})) then
    raise exception 'DUR: aktarılan ürünlere bağlı sipariş kalemi var';
  end if;
end $$;

delete from public.product_tag_assignments where product_id = any(${sqlList(newIds)});
delete from public.product_details         where product_id = any(${sqlList(newIds)});
delete from public.product_prices          where product_id = any(${sqlList(newIds)});
delete from public.product_visibility      where product_id = any(${sqlList(newIds)});
delete from public.branch_product_status   where product_id = any(${sqlList(newIds)});
delete from public.catalog_products        where id = any(${sqlList(newIds)});
delete from public.catalog_product_images  where id = any(${uuidList(images.map((i) => i.id))})
   and not exists (select 1 from public.catalog_products p where p.image_id = catalog_product_images.id);

insert into public.catalog_product_images select * from ${BACKUP}.catalog_product_images on conflict do nothing;
insert into public.catalog_products       select * from ${BACKUP}.catalog_products       on conflict do nothing;
insert into public.branch_product_status  select * from ${BACKUP}.branch_product_status  on conflict do nothing;
insert into public.product_prices         select * from ${BACKUP}.product_prices         on conflict do nothing;
insert into public.product_visibility     select * from ${BACKUP}.product_visibility     on conflict do nothing;
insert into public.product_details        select * from ${BACKUP}.product_details        on conflict do nothing;
insert into public.product_tag_assignments select * from ${BACKUP}.product_tag_assignments on conflict do nothing;

insert into ${BACKUP}.kayit (aciklama) values ('GERİ ALINDI: Aşama 2 ürün geçişi');
notify pgrst, 'reload schema';
commit;

select 'GERİ ALMA TAMAMLANDI' as durum, (select count(*) from public.catalog_products) as urun, now() as zaman;
`;

/* ---------------------------------------------------------------- write */

rmSync(path.join(outDir, "2_gorseller"), { recursive: true, force: true });
mkdirSync(path.join(outDir, "2_gorseller", "img"), { recursive: true });
for (const f of files) copyFileSync(f.from, path.join(outDir, "2_gorseller", f.to));
writeFileSync(path.join(outDir, "1_ON_KONTROL.sql"), onKontrol);
writeFileSync(path.join(outDir, "3_GECIS.sql"), gecis);
writeFileSync(path.join(outDir, "4_KONTROL.sql"), kontrol);
writeFileSync(path.join(outDir, "GERI_ALMA.sql"), geriAlma);
writeFileSync(
  path.join(outDir, "manifest.json"),
  JSON.stringify({ generatedFrom: preview.generatedAt, actor: ACTOR, backup: BACKUP, products, images, details, branchRows: branchRows.length, old: { productIds: oldIds, imageIds: oldImageIds }, problems }, null, 1),
);
console.log(JSON.stringify({ products: products.length, images: images.length, withoutImage: products.length - withImage, details: details.length, branchRows: branchRows.length, oldProducts: oldIds.length, oldImages: oldImageIds.length, problems }, null, 1));

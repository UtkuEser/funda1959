/**
 * Makes the data of the local product preview (LOCAL_PRODUCT_PREVIEW=true,
 * see src/lib/local-preview-mode.ts) from the product Excel. Writes only
 * local files — never a database:
 *   .data/local-product-preview.json          the products (sizes, prices, category)
 *   .data/local-product-preview-extras.json   their ingredients and allergens
 *   public/products/local-preview/<slug>.*    their pictures (from the Excel)
 *
 *   node_modules/.bin/jiti scripts/local-product-preview.ts <excel.xlsx> [how many products | hepsi]
 *
 * The file is read with the same reader as "Excel'den Ürün Yükle": the rows
 * with the same "Sıra" are one product, in "Sıra" order; prices, sizes,
 * ingredients and allergens exactly as written. A size outside the site's
 * lists keeps the Excel's name. A product with an error (no price, an unknown
 * allergen …) is left out and listed — nothing is guessed. Not part of the build.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { checkDetails } from "../src/lib/catalog/allergens";
import { readImportFile } from "../src/lib/catalog/import";
import { registryEntry } from "../src/lib/catalog/product-registry";

const [excel, howMany = "hepsi"] = process.argv.slice(2);
if (!excel) {
  console.error("Kullanım: node_modules/.bin/jiti scripts/local-product-preview.ts <excel.xlsx> [ürün sayısı | hepsi]");
  process.exit(1);
}
const limit = howMany === "hepsi" ? null : Number(howMany);
if (limit !== null && (!Number.isInteger(limit) || limit < 1)) {
  console.error(`Ürün sayısı geçersiz: ${howMany}`);
  process.exit(1);
}

const root = process.cwd();
const sheet = readImportFile(new Uint8Array(readFileSync(excel)), limit);
if (sheet.fileErrors.length > 0) {
  console.error("Dosya okunamadı:", sheet.fileErrors.join(" "));
  process.exit(1);
}
const broken = sheet.rows.filter((r) => r.errors.length > 0 || !r.category);
const usable = sheet.rows.filter((r) => !broken.includes(r));

const extOf = (b: Buffer) =>
  b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP"
    ? "webp"
    : b[0] === 0xff && b[1] === 0xd8
      ? "jpg"
      : b[0] === 0x89 && b.subarray(1, 4).toString("ascii") === "PNG"
        ? "png"
        : null;

const pictureDir = path.join(root, "public", "products", "local-preview");
rmSync(pictureDir, { recursive: true, force: true });
mkdirSync(pictureDir, { recursive: true });
mkdirSync(path.join(root, ".data"), { recursive: true });

const generatedAt = new Date().toISOString();
const taken = new Set<string>();
const products = [];
const details: Record<string, unknown> = {};
for (const r of usable) {
  const id = `n${createHash("sha256").update(`local-preview:${r.code ?? r.slug}`).digest("hex").slice(0, 12)}`;
  // a listed product (lib/catalog/product-registry.json) keeps its address; a new one:
  // the same name in two categories (a cake and its slice): the second gets the category in its address
  const listed = registryEntry(r.code);
  const slug = listed?.slug ?? (taken.has(r.slug) && r.altSlug ? r.altSlug : r.slug);
  taken.add(slug);
  let image: string | null = null;
  if (r.picture) {
    const ext = extOf(r.picture.bytes);
    if (!ext) {
      console.error(`${r.note} ${r.name}: görsel JPEG, PNG veya WebP değil.`);
      process.exit(1);
    }
    writeFileSync(path.join(pictureDir, `${slug}.${ext}`), r.picture.bytes);
    image = `/products/local-preview/${slug}.${ext}`;
  }
  const own = r.sizes.some((s) => s.custom); // a size outside the site's lists: every size keeps its name
  const sizes = r.single !== null ? [{ key: "", price: r.single }] : r.sizes.map((s) => ({ key: s.id, price: s.price, ...(own ? { label: s.label } : {}) }));
  products.push({ id, slug, name: r.name, categorySlug: r.category, sizes, image, source: r.note ?? `${r.row}. satır`, ...(r.flags.isGift ? { isGift: true } : {}) });

  // allergens as the import stores them; an empty cell stays "not entered", never "none"
  const checked = checkDetails({
    productCode: r.code,
    ingredients: r.ingredients,
    allergens: r.contains.empty
      ? { status: "unknown", contains: [], mayContain: [], nutsContain: [], nutsMayContain: [], lactose: null, warning: null }
      : {
          status: "declared",
          contains: r.contains.allergens,
          mayContain: r.mayContain.allergens,
          nutsContain: r.contains.nuts,
          nutsMayContain: r.mayContain.nuts,
          lactose: r.lactose ?? null,
          warning: r.warning,
        },
  });
  if (!checked.ok) {
    console.error(`${r.note} ${r.name}:`, Object.values(checked.errors).join(" "));
    process.exit(1);
  }
  const d = checked.value;
  details[id] = {
    product_id: id,
    product_code: d.productCode,
    ingredients: d.ingredients,
    allergen_status: d.allergens.status,
    allergens_contains: d.allergens.contains,
    allergens_may_contain: d.allergens.mayContain,
    nuts_contains: d.allergens.nutsContain,
    nuts_may_contain: d.allergens.nutsMayContain,
    lactose: d.allergens.lactose,
    allergen_warning: d.allergens.warning,
    version: 1,
  };
}

writeFileSync(path.join(root, ".data", "local-product-preview.json"), JSON.stringify({ schema: 1, generatedAt, source: path.basename(excel), products }, null, 2));
writeFileSync(path.join(root, ".data", "local-product-preview-extras.json"), JSON.stringify({ schema: 1, details, tags: [], assignments: {} }, null, 2));

console.log(`${products.length} ürün, ${products.reduce((n, p) => n + p.sizes.length, 0)} fiyat, ${readdirSync(pictureDir).length} görsel yazıldı.`);
for (const w of sheet.warnings) console.log(`Not: ${w}`);
if (process.env.VERBOSE) for (const p of products) console.log(`${p.source} · ${p.name} · ${p.sizes.map((s) => `${s.label ?? (s.key || "tek")}=${s.price}`).join(" ")} · ${p.image ?? "görsel yok (Funda logosu)"}`);
for (const r of usable) if (r.extraPictures > 0) console.log(`Not: ${r.note} · ${r.name}: ${r.extraPictures + 1} farklı görsel var; ilk satırınki kullanıldı.`);
if (broken.length > 0) {
  console.log(`Alınmayan ${broken.length} ürün (hatalı; hiçbir bilgi tahmin edilmedi):`);
  for (const r of broken) console.log(`  ${r.note ?? `${r.row}. satır`} · ${r.name}: ${r.errors.join(" ") || "kategori yok"}`);
}

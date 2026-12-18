/**
 * Fills in the MISSING pictures of the local product preview
 * (LOCAL_PRODUCT_PREVIEW=true, see src/lib/local-preview-mode.ts) from an
 * Excel of pictures in the product layout (Sıra, Kategori, Ürün Adı,
 * Boy / Ambalaj, …, Ürün Görseli). Writes only local files — never a database:
 *   public/products/local-preview/<slug>.webp   the new pictures
 *   .data/local-product-preview.json            only "image" (and "updatedAt") of those products
 *
 *   node_modules/.bin/jiti scripts/local-preview-add-pictures.ts <excel.xlsx> [--uygula]
 *
 * Without --uygula it only reports what it would do (dry run).
 *
 * Rules:
 *   - a row is matched only when exactly one preview product has the same
 *     product code (derived from category + name, as the import does), the
 *     same name, the same category and the same sizes and prices; anything
 *     else is listed as "not matched" and nothing is guessed;
 *   - only a product without a picture (the site shows the Funda logo) gets
 *     one; an existing picture or file is never overwritten;
 *   - never adds, removes or changes a product: only `image` of a product with
 *     `image: null` changes, and the product count is checked before and after;
 *   - a WebP is copied byte for byte (no re-encoding); JPEG/PNG become WebP
 *     (quality 90); a picture that is not square (1:1) is not used, it is listed.
 *
 * Running it again does nothing for products that already have a picture.
 * Note: scripts/local-product-preview.ts rebuilds the preview from the main
 * Excel and empties public/products/local-preview/: run this script again
 * after it to put these pictures back.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { readImportFile } from "../src/lib/catalog/import";
import type { LocalPreviewProduct } from "../src/lib/catalog/local-preview";

const args = process.argv.slice(2);
const apply = args.includes("--uygula");
const excel = args.find((a) => !a.startsWith("--"));
if (!excel) {
  console.error("Kullanım: node_modules/.bin/jiti scripts/local-preview-add-pictures.ts <excel.xlsx> [--uygula]");
  process.exit(1);
}

const root = process.cwd();
const productsFile = path.join(root, ".data", "local-product-preview.json");
const extrasFile = path.join(root, ".data", "local-product-preview-extras.json");
const pictureDir = path.join(root, "public", "products", "local-preview");

type PreviewFile = { schema: 1; generatedAt: string; source?: string; products: LocalPreviewProduct[] };
const preview = JSON.parse(readFileSync(productsFile, "utf8")) as PreviewFile;
const extras = JSON.parse(readFileSync(extrasFile, "utf8")) as { details: Record<string, { product_code?: string | null }> };
const countBefore = preview.products.length;
const idsBefore = preview.products.map((p) => p.id).join(",");

const sheet = readImportFile(new Uint8Array(readFileSync(excel)), null);
if (sheet.fileErrors.length > 0) {
  console.error("Dosya okunamadı:", sheet.fileErrors.join(" "));
  process.exit(1);
}

const isWebp = (b: Buffer) => b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP";
const tr = (s: string) => s.trim().toLocaleLowerCase("tr");

const added: string[] = [];
const hadPicture: string[] = [];
const notMatched: string[] = [];
const noPictureInRow: string[] = [];
const notUsable: string[] = [];
const writes: { product: LocalPreviewProduct; file: string; bytes: Buffer }[] = [];
const claimed = new Set<string>();

for (const r of sheet.rows) {
  const label = `${r.note ?? `${r.row}. satır`} · ${r.name}`;
  const sizesOfRow = r.single !== null ? `=${r.single}` : r.sizes.map((s) => `${s.id}=${s.price}`).join(",");
  const candidates = preview.products.filter((p) => r.code && extras.details[p.id]?.product_code === r.code);
  const match =
    candidates.length === 1 &&
    tr(candidates[0].name) === tr(r.name) &&
    candidates[0].categorySlug === r.category &&
    candidates[0].sizes.map((s) => `${s.key}=${s.price}`).join(",") === sizesOfRow
      ? candidates[0]
      : null;
  if (!match) {
    const why =
      candidates.length === 0
        ? `yerel katalogda bu ürün yok${r.errors.length > 0 ? ` (${r.errors.join(" ")})` : ""}`
        : candidates.length > 1
          ? `${candidates.length} ürünle eşleşiyor`
          : "kod aynı ama ad, kategori veya boy/fiyat farklı";
    notMatched.push(`${label}: ${why}`);
    continue;
  }
  if (claimed.has(match.id)) {
    notMatched.push(`${label}: aynı ürün dosyada ikinci kez var`);
    continue;
  }
  claimed.add(match.id);
  if (match.image) {
    hadPicture.push(`${label} (${match.image})`);
    continue;
  }
  if (!r.picture) {
    noPictureInRow.push(label);
    continue;
  }
  const meta = await sharp(r.picture.bytes).metadata();
  if (!meta.width || !meta.height || meta.width !== meta.height) {
    notUsable.push(`${label}: görsel kare değil (${meta.width}×${meta.height})`);
    continue;
  }
  const file = `${match.slug}.webp`;
  if (existsSync(path.join(pictureDir, file))) {
    notUsable.push(`${label}: ${file} dosyası zaten var, üzerine yazılmadı`);
    continue;
  }
  const bytes = isWebp(r.picture.bytes) ? r.picture.bytes : await sharp(r.picture.bytes).webp({ quality: 90 }).toBuffer();
  writes.push({ product: match, file, bytes });
  added.push(`${label} → /products/local-preview/${file} (${meta.width}×${meta.height}, ${isWebp(r.picture.bytes) ? "WebP olduğu gibi" : "WebP'ye dönüştürüldü"})`);
}

if (apply && writes.length > 0) {
  for (const w of writes) writeFileSync(path.join(pictureDir, w.file), w.bytes, { flag: "wx" });
  // a new change time, like the database's updated_at: the running site sees the change
  const now = new Date().toISOString();
  for (const w of writes) Object.assign(w.product, { image: `/products/local-preview/${w.file}`, updatedAt: now });
  if (preview.products.length !== countBefore || preview.products.map((p) => p.id).join(",") !== idsBefore) {
    console.error("Ürün listesi değişti; hiçbir şey kaydedilmedi.");
    process.exit(1);
  }
  const tmp = `${productsFile}.tmp`;
  writeFileSync(tmp, JSON.stringify(preview, null, 2));
  renameSync(tmp, productsFile);
}

const missing = preview.products.filter((p) => !p.image && !writes.some((w) => w.product.id === p.id));
console.log(apply ? "UYGULANDI" : "DENEME (hiçbir şey yazılmadı; uygulamak için --uygula)");
console.log(`Ürün sayısı: önce ${countBefore}, sonra ${preview.products.length} · yeni ürün: 0`);
console.log(`Eklenen görsel: ${added.length}`);
for (const s of added) console.log(`  + ${s}`);
console.log(`Zaten görseli olduğu için atlanan: ${hadPicture.length}`);
for (const s of hadPicture) console.log(`  = ${s}`);
console.log(`Eşleştirilemeyen: ${notMatched.length}`);
for (const s of notMatched) console.log(`  ? ${s}`);
if (noPictureInRow.length > 0) console.log(`Excel satırında görsel yok: ${noPictureInRow.join("; ")}`);
if (notUsable.length > 0) for (const s of notUsable) console.log(`  ! ${s}`);
console.log(`Hâlâ görseli eksik (Funda logosu): ${missing.length}`);
if (process.env.VERBOSE) for (const p of missing) console.log(`  - ${p.source} · ${p.name} (${p.categorySlug})`);

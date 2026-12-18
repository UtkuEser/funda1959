/**
 * Test catalogue for the verify-* scripts (memory mode). Since 2026-12-18 the
 * products live in the database (215 products, `catalog_products`) and the
 * code catalogue is empty, so a script without Supabase has no products to
 * order. These are registered in THIS process only — never written anywhere —
 * as published panel products with fixed TEST prices:
 *
 *   test-macaron   single price 45 TL (Ekler ve Petifür)
 *   test-pogaca    single price 50 TL (Poğaçalar)
 *   test-kurabiye  sold by weight, 1 kg = 900 TL (500 g / 750 g derived);
 *                  passive at GOP (next day only there), active elsewhere
 *   test-pasta     servings 4–6 = 1.350 TL, 8–10 = 1.900 TL (Yaş Pastalar)
 */
import { allCatalogProducts, setPublishedProducts, type PublishedProduct } from "@/lib/data";

const ALL = { gop: true, panora: true, incek: true };
const at = "2026-10-01T09:00:00.000Z";
const base = { shortDescription: "", imageUrl: null, allergens: null, isNew: false, isBestSeller: false, isGift: false, branchStock: ALL, updatedAt: at };

export const TEST_PRODUCTS: PublishedProduct[] = [
  { ...base, id: "n7e570000a001", slug: "test-macaron", name: "Test Macaron", categorySlug: "ekler-ve-petifur", sizes: [{ key: "", price: 45 }], cakeMessage: false },
  { ...base, id: "n7e570000a002", slug: "test-pogaca", name: "Test Poğaça", categorySlug: "pogacalar", sizes: [{ key: "", price: 50 }], cakeMessage: false },
  { ...base, id: "n7e570000a003", slug: "test-kurabiye", name: "Test Kurabiye", categorySlug: "tatli-kuru-pastalar", sizes: [{ key: "1kg", price: 900 }], cakeMessage: false, branchStock: { gop: false, panora: true, incek: true } },
  { ...base, id: "n7e570000a004", slug: "test-pasta", name: "Test Pasta", categorySlug: "yas-pastalar", sizes: [{ key: "4-6", price: 1350 }, { key: "8-10", price: 1900 }], cakeMessage: true },
];

/** Registers the test products (memory mode only: refuses when Supabase is configured). */
export function installTestCatalog(): void {
  if (process.env.SUPABASE_URL) throw new Error("installTestCatalog: memory mode only (SUPABASE_URL is set)");
  setPublishedProducts(TEST_PRODUCTS, [], {});
  const ok = TEST_PRODUCTS.every((p) => allCatalogProducts().some((c) => c.id === p.id));
  if (!ok) throw new Error("installTestCatalog: a test product was not accepted by the catalogue");
}

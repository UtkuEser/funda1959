import { NextResponse } from "next/server";
import { CATALOG_DISPLAY_MAX_AGE_MS, refreshCatalog, visibleListings } from "@/lib/catalog/server";

export const dynamic = "force-dynamic";

/**
 * GET — which category listings have products (the header, mobile menu and
 * footer hide the empty ones). `visible: null` = the catalog could not be
 * read just now: the menus then show every category (never hide on a fault).
 */
export async function GET() {
  await refreshCatalog({ maxAgeMs: CATALOG_DISPLAY_MAX_AGE_MS });
  const visible = visibleListings();
  return NextResponse.json(
    { visible },
    // a fault answer is not kept anywhere; a good one briefly
    { headers: { "Cache-Control": visible ? "public, max-age=60, stale-while-revalidate=300" : "no-store" } },
  );
}

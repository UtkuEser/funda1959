/**
 * Read model for the ops panel "Şube Stokları" screen: one row per product
 * the branch carries, with its branch-level status (active / passive).
 * Quantities are no longer shown or used for availability.
 */

import { catalogWithHidden, categories } from "../data";
import { getInventoryRepository, getInventoryOverride, type BranchStockStatus } from "./index";

export type BranchStockRow = {
  productId: string;
  name: string;
  categorySlug: string;
  categoryName: string;
  isGift: boolean;
  /** public path of a product photo, or null (the panel shows an initial) */
  image: string | null;
  status: BranchStockStatus;
  /** last panel change, if any */
  updatedAt: number | null;
  updatedBy: string | null;
};

export type BranchStockView = {
  rows: BranchStockRow[];
  /** products this branch doesn't carry at all (general publish status) — not editable here */
  notCarried: number;
};

export function getBranchStockView(branchId: string): BranchStockView {
  const all = getInventoryRepository().forBranch(branchId);
  const carried = all.filter((bp) => bp.active);
  const rows = carried
    .map((bp) => {
      // stock is separate from "Yayında" (D48): products off the site are listed too
      const product = catalogWithHidden().find((p) => p.id === bp.productId);
      const override = getInventoryOverride(branchId, bp.productId);
      return {
        productId: bp.productId,
        name: product?.name ?? bp.productId,
        categorySlug: product?.categorySlug ?? "",
        categoryName: categories.find((c) => c.slug === product?.categorySlug)?.name ?? product?.categoryName ?? "",
        isGift: Boolean(product?.isGift),
        image: product?.image ?? null,
        status: bp.status,
        updatedAt: override?.status ? override.updatedAt : null,
        updatedBy: override?.status ? (override.updatedBy ?? null) : null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "tr"));
  return { rows, notCarried: all.length - carried.length };
}

/** One branch's state of a product on the stock screen. */
export type StockCell = { status: BranchStockStatus; updatedAt: number | null; updatedBy: string | null };

/** A product row of the stock screen: its state at each listed branch that carries it (absent = not carried there). */
export type StockRow = Omit<BranchStockRow, "status" | "updatedAt" | "updatedBy"> & {
  byBranch: Record<string, StockCell>;
};

export type StockView = {
  /** the branches this view covers, in the order asked */
  branchIds: string[];
  rows: StockRow[];
  /** per branch: products it doesn't carry at all */
  notCarried: Record<string, number>;
};

/**
 * The stock screen for one branch or several ("Tümü" for Merkez): one row per
 * product, each branch's own status side by side. Every branch stays
 * independent — the view only puts them next to each other.
 */
export function getStockView(branchIds: string[]): StockView {
  const byProduct = new Map<string, StockRow>();
  const notCarried: Record<string, number> = {};
  for (const branchId of branchIds) {
    const view = getBranchStockView(branchId);
    notCarried[branchId] = view.notCarried;
    for (const { status, updatedAt, updatedBy, ...product } of view.rows) {
      const row = byProduct.get(product.productId) ?? { ...product, byBranch: {} };
      row.byBranch[branchId] = { status, updatedAt, updatedBy };
      byProduct.set(product.productId, row);
    }
  }
  const rows = [...byProduct.values()].sort((a, b) => a.name.localeCompare(b.name, "tr"));
  return { branchIds, rows, notCarried };
}

/**
 * QR menu — shapes and rules shared by the panel (client) and the server.
 * Client-safe: no server imports. The database checks the same limits again
 * (migration 0017).
 *
 * The QR menu is independent of the shop catalog: nothing here reads or
 * writes shop products, prices, stock or orders.
 */

/** The public menu's fixed path — what the printed QR code points to. */
export const QR_MENU_PATH = "/qr-menu";

export function isQrMenuPath(pathname: string): boolean {
  return pathname === QR_MENU_PATH || pathname.startsWith(`${QR_MENU_PATH}/`);
}

export type QrMenuCategory = {
  id: string;
  name: string;
  sortOrder: number;
  isPublished: boolean;
  version: number;
  updatedAt: string;
  updatedBy: string;
};

/** an extra choice with its own price, e.g. { label: "Dondurmalı", price: 390 } */
export type QrMenuOption = { label: string; price: number };

export type QrMenuItem = {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  /** base price */
  price: number;
  options: QrMenuOption[];
  /** short note, e.g. a choice to make when ordering */
  note: string | null;
  /** public address of the photo, null = no photo */
  imageUrl: string | null;
  sortOrder: number;
  isPublished: boolean;
  version: number;
  updatedAt: string;
  updatedBy: string;
};

export type QrMenuAdminState = { categories: QrMenuCategory[]; items: QrMenuItem[] };

/** One category as the public menu shows it (published, with at least one visible item). */
export type PublicMenuCategory = {
  id: string;
  name: string;
  items: {
    id: string;
    name: string;
    description: string | null;
    price: number;
    options: QrMenuOption[];
    note: string | null;
    imageUrl: string | null;
  }[];
};

export const QR_MENU_LIMITS = {
  categoryName: 60,
  itemName: 80,
  description: 500,
  priceMax: 100_000,
} as const;

/**
 * Photo rules. Any shape between 1:2 and 2:1 is accepted; the menu shows every
 * photo in the same square frame, centre-cropped (the panel previews exactly
 * that crop before saving). The browser shrinks bigger photos first.
 */
export const QR_IMAGE_RULES = {
  maxBytes: 4 * 1024 * 1024,
  minSide: 400,
  maxSide: 4096,
  /** long side / short side */
  maxRatio: 2,
  /** the browser redraws a photo above this (long side, px) as a JPEG before sending */
  clientMaxSide: 2000,
  types: ["image/jpeg", "image/png", "image/webp"] as const,
} as const;

/** null when the photo may be used, otherwise the reason (Turkish, shown as is). */
export function qrImageProblem(info: { width: number; height: number; bytes: number; animated: boolean }): string | null {
  if (info.bytes > QR_IMAGE_RULES.maxBytes) return "Görsel en fazla 4 MB olabilir.";
  if (info.animated) return "Hareketli görsel yüklenemez.";
  const long = Math.max(info.width, info.height);
  const short = Math.min(info.width, info.height);
  if (short < QR_IMAGE_RULES.minSide) return `Görselin kısa kenarı en az ${QR_IMAGE_RULES.minSide} piksel olmalı.`;
  if (long > QR_IMAGE_RULES.maxSide) return `Görselin uzun kenarı en fazla ${QR_IMAGE_RULES.maxSide} piksel olabilir.`;
  if (long > short * QR_IMAGE_RULES.maxRatio) return "Görsel çok uzun veya çok geniş; en fazla 2:1 oranında bir görsel seçin.";
  return null;
}

/* -------------------------------------------------------------------------- */
/* Field rules                                                                 */
/* -------------------------------------------------------------------------- */

const CONTROL = /[\u0000-\u001f\u007f]/;

/** trimmed, inner whitespace collapsed; null when it has control characters */
function cleanLine(v: unknown): string | null {
  if (typeof v !== "string") return "";
  const s = v.replace(/\s+/g, " ").trim();
  return CONTROL.test(s) ? null : s;
}

/**
 * "125", "125,5", "125.50", "1.250,00", "₺125", "125 TL" -> 125.5 etc.
 * null when it is not a price (more than 2 decimals, letters, ≤ 0, too big).
 */
export function parsePrice(input: unknown): number | null {
  if (typeof input === "number") {
    return Number.isFinite(input) && input > 0 && input <= QR_MENU_LIMITS.priceMax && Math.round(input * 100) === input * 100 ? input : null;
  }
  if (typeof input !== "string") return null;
  let s = input.replace(/\s+/g, "").replace(/^₺/, "").replace(/(TL|tl)$/, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ""); // 1.250 = one thousand two hundred fifty
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 && n <= QR_MENU_LIMITS.priceMax ? n : null;
}

export type CategoryInput = { name: string; isPublished: boolean };
export type ItemInput = {
  categoryId: string;
  name: string;
  description: string | null;
  price: number;
  isPublished: boolean;
  /** 1-based place in the category; null = keep the current place (new item: last) */
  position: number | null;
  /** extra priced options (e.g. "Dondurmalı"); undefined = leave them as they are */
  options?: QrMenuOption[];
};

export type QrFieldErrors = Partial<Record<"name" | "description" | "price" | "categoryId" | "position" | "options" | "image" | "form", string>>;

/** At most 6 options, labels 1–40 characters and distinct, prices like the base price (0017 qr_menu_options_valid). */
export function checkOptions(raw: unknown): { value: QrMenuOption[] } | { error: string } {
  if (!Array.isArray(raw) || raw.length > 6) return { error: "Seçenekler geçersiz." };
  const out: QrMenuOption[] = [];
  const seen = new Set<string>();
  for (const o of raw) {
    const label = o && typeof o === "object" ? cleanLine((o as { label?: unknown }).label) : null;
    if (!label || label.length > 40) return { error: "Seçenek adı geçersiz." };
    const key = label.toLocaleLowerCase("tr");
    if (seen.has(key)) return { error: "Aynı adda iki seçenek olamaz." };
    seen.add(key);
    const price = parsePrice((o as { price?: unknown }).price);
    if (price === null) return { error: `“${label}” için geçerli bir fiyat yazın (ör. 125 veya 125,50).` };
    out.push({ label, price });
  }
  return { value: out };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export function checkCategory(raw: { name?: unknown; isPublished?: unknown }): { value: CategoryInput } | { errors: QrFieldErrors } {
  const name = cleanLine(raw.name);
  const errors: QrFieldErrors = {};
  if (name === null) errors.name = "Kategori adında geçersiz karakter var.";
  else if (!name) errors.name = "Kategori adını yazın.";
  else if (name.length > QR_MENU_LIMITS.categoryName) errors.name = `Kategori adı en fazla ${QR_MENU_LIMITS.categoryName} karakter olabilir.`;
  if (Object.keys(errors).length || name === null) return { errors };
  return { value: { name, isPublished: raw.isPublished === true } };
}

export function checkItem(raw: {
  categoryId?: unknown;
  name?: unknown;
  description?: unknown;
  price?: unknown;
  isPublished?: unknown;
  position?: unknown;
  options?: unknown;
}): { value: ItemInput } | { errors: QrFieldErrors } {
  const errors: QrFieldErrors = {};
  const name = cleanLine(raw.name);
  if (name === null) errors.name = "Ürün adında geçersiz karakter var.";
  else if (!name) errors.name = "Ürün adını yazın.";
  else if (name.length > QR_MENU_LIMITS.itemName) errors.name = `Ürün adı en fazla ${QR_MENU_LIMITS.itemName} karakter olabilir.`;

  const description = cleanLine(raw.description ?? "");
  if (description === null) errors.description = "Açıklamada geçersiz karakter var.";
  else if (description.length > QR_MENU_LIMITS.description) errors.description = `Açıklama en fazla ${QR_MENU_LIMITS.description} karakter olabilir.`;

  const price = parsePrice(raw.price);
  if (price === null) errors.price = "Geçerli bir fiyat yazın (ör. 125 veya 125,50).";

  if (!isUuid(raw.categoryId)) errors.categoryId = "Kategori seçin.";

  let position: number | null = null;
  if (raw.position !== null && raw.position !== undefined && raw.position !== "") {
    const n = typeof raw.position === "number" ? raw.position : Number(String(raw.position).trim());
    if (!Number.isInteger(n) || n < 1 || n > 10_000) errors.position = "Sıra 1 veya daha büyük bir tam sayı olmalı.";
    else position = n;
  }

  let options: QrMenuOption[] | undefined;
  if (raw.options !== undefined) {
    const checked = checkOptions(raw.options);
    if ("error" in checked) errors.options = checked.error;
    else options = checked.value;
  }

  if (Object.keys(errors).length) return { errors };
  return {
    value: {
      categoryId: raw.categoryId as string,
      name: name as string,
      description: description ? description : null,
      price: price as number,
      isPublished: raw.isPublished === true,
      position,
      ...(options ? { options } : {}),
    },
  };
}

/** "₺125" / "₺125,50" — the same format as the shop (`formatTL`). */
export function formatMenuPrice(price: number): string {
  const v = Math.round(price * 100) / 100;
  return `₺${v.toLocaleString("tr-TR", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

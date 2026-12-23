/**
 * Branch facts for search-engine data (Bakery / LocalBusiness).
 *
 * The shop's own branch records (`lib/data.ts`) still hold placeholder
 * telephone numbers, street addresses and opening hours, and the old
 * funda1959.com shows different ones. Search engines and map listings take
 * such facts literally, so NOTHING about a branch is published until the
 * owner has confirmed it here.
 *
 * To publish a branch: fill in its fields exactly as they should read on
 * Google (the same as the Google Business Profile), then set
 * `confirmed: true`. A branch with `confirmed: false`, or without an address,
 * produces no structured data at all; a field left `null` is simply left out.
 *
 * No imports from the app: plain data.
 */

export type BranchOpeningHours = {
  /** "Monday" … "Sunday" (schema.org day names) */
  days: ("Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday")[];
  /** "08:00" */
  opens: string;
  /** "22:00" */
  closes: string;
};

export type BranchFacts = {
  /** the branch id used across the shop ("gop", "panora", "incek") */
  id: string;
  /** the name the branch goes by on Google */
  name: string;
  /** the owner has checked every value below against the real branch */
  confirmed: boolean;
  address: { street: string; district: string; city: string; postalCode?: string } | null;
  /** international form, e.g. "+90 312 000 00 00" */
  telephone: string | null;
  openingHours: BranchOpeningHours[] | null;
  geo: { lat: number; lng: number } | null;
  /** the branch's own Google Maps address */
  mapUrl: string | null;
};

export const BRANCH_FACTS: BranchFacts[] = [
  { id: "gop", name: "Funda 1959 GOP", confirmed: false, address: null, telephone: null, openingHours: null, geo: null, mapUrl: null },
  { id: "panora", name: "Funda 1959 Panora", confirmed: false, address: null, telephone: null, openingHours: null, geo: null, mapUrl: null },
  { id: "incek", name: "Funda 1959 İncek", confirmed: false, address: null, telephone: null, openingHours: null, geo: null, mapUrl: null },
];

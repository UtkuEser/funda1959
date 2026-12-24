/**
 * Seed campaigns — served only while no Supabase campaign store is configured
 * (see `campaigns/server-init.ts`); the homepage then labels the section as
 * sample content.
 *
 * The three cards of "Bu dönem Funda'da" (2026-12-22): their visuals are the
 * 4:5 posters in `public/kampanya/` and each opens its own page
 * (lib/campaigns/pages, /kampanyalar/<slug>). Title and description are the
 * poster's words (alt text and the admin list — the card doesn't repeat them,
 * `imageHasText`). The window is the same placeholder as the test database's
 * rows; nothing here is a discount.
 */

import type { Campaign } from "./types";

const nowISO = () => new Date().toISOString();

const SEED_WINDOW = { startAt: "2025-01-01T00:00:00+03:00", endAt: "2026-12-31T23:59:59+03:00" };

export const CAMPAIGN_SEED: Campaign[] = [
  {
    id: "cmp_4_al_3_ode",
    seedKey: "cmp_4_al_3_ode",
    title: "4 Al 3 Öde – Kase Tatlıları",
    description: "4 Al 3 Öde Kampanyası",
    image: "/kampanya/4-al-3-ode.webp",
    imageHasText: true,
    ...SEED_WINDOW,
    ctaLabel: "Kampanyayı incele",
    ctaHref: "/kampanyalar/4-al-3-ode",
    active: true,
    branchIds: "all",
    priority: 1,
    createdAt: nowISO(),
    updatedAt: nowISO(),
  },
  {
    id: "cmp_funda_puan_10",
    seedKey: "cmp_funda_puan_10",
    title: "Funda Puan %10",
    description: "Online siparişlere özel %10 Funda Puan",
    image: "/kampanya/funda-puan.webp",
    imageHasText: true,
    ...SEED_WINDOW,
    ctaLabel: "Funda Puan'ı keşfet",
    ctaHref: "/kampanyalar/funda-puan",
    active: true,
    branchIds: "all",
    priority: 2,
    createdAt: nowISO(),
    updatedAt: nowISO(),
  },
  {
    id: "cmp_dunya_lezzetleri",
    seedKey: "cmp_dunya_lezzetleri",
    title: "Dünya Lezzetleri",
    description: "Dünya Lezzetlerini Keşfedin",
    image: "/kampanya/dunya-lezzetleri.webp",
    imageHasText: true,
    ...SEED_WINDOW,
    ctaLabel: "Koleksiyonu keşfet",
    ctaHref: "/dunya-lezzetleri",
    active: true,
    branchIds: "all",
    priority: 3,
    createdAt: nowISO(),
    updatedAt: nowISO(),
  },
];

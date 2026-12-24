/**
 * Campaign domain — homepage "Aktif Kampanyalar" content.
 *
 * A campaign is content + a time window; it never touches stock, slots or a
 * product's price. The only one the cart counts is "4 Al 3 Öde"
 * (`products-server.ts`, by its `seedKey`): valid for the products chosen for
 * it, while it is active and inside its dates. `branchIds: "all"` targets
 * every branch; a string[] targets only those branch ids.
 */

export type CampaignBranchTarget = "all" | string[];

export type Campaign = {
  id: string;
  /** permanent key of the site's own campaigns (0005), e.g. "cmp_4_al_3_ode"; none for one added in the panel */
  seedKey?: string | null;
  title: string;
  description: string;
  image: string;
  /**
   * The visual already carries the campaign's wording (a poster). The homepage
   * card then shows only the image + link, never the title a second time.
   */
  imageHasText?: boolean;
  /** ISO instant, e.g. "2026-09-12T00:00:00+03:00" */
  startAt: string;
  /** ISO instant */
  endAt: string;
  ctaLabel: string;
  /** internal ("/lezzetlerimiz/...") or external ("https://..."); empty = no CTA */
  ctaHref: string;
  active: boolean;
  branchIds: CampaignBranchTarget;
  priority: number;
  createdAt: string;
  updatedAt: string;
};

export type CampaignStatus = "ACTIVE" | "SCHEDULED" | "EXPIRED" | "DISABLED";

export type NewCampaignInput = Omit<Campaign, "id" | "seedKey" | "createdAt" | "updatedAt">;

import "@/lib/campaigns/server-init";
import { getHomepageCampaignPool, type Campaign } from "@/lib/campaigns";
import { publicImageSize, resolvePublicAsset } from "@/lib/public-asset";
import { isSupabaseConfigured } from "@/lib/supabase-server";
import { CampaignShowcase, type CampaignWithImage } from "@/components/home/CampaignShowcase";

/**
 * Image resolution — server-only (fs check via `resolvePublicAsset`, pixel
 * size via `publicImageSize`), so it lives here rather than in the client
 * carousel. Priority:
 *   1. the admin-set `campaign.image`, if that file actually exists
 *   2. a project-wide default campaign visual, if one has been added
 *   3. a deterministic (never random) pick from real product photography,
 *      keyed off a keyword in the title/description
 */
const CAMPAIGN_DEFAULT_IMAGE = "/home/campaigns/default.webp";

type ResolvedImage = { src: string; position: string };

/**
 * Fallback photography with a focal point each: the cards show every image in
 * the same 4:3 frame, and these square studio shots keep their tops (lattice,
 * strawberry) only when the crop leans upward.
 */
const CAMPAIGN_FALLBACK_DEFAULT: ResolvedImage = { src: "/products/adet-pastalar/cilekli-adet-pasta.jpg", position: "50% 45%" };
const CAMPAIGN_FALLBACK_RULES: { keywords: string[]; image: ResolvedImage }[] = [
  { keywords: ["çikolata", "cikolata"], image: { src: "/products/cikolatalar/cikolatalar1-detay.jpg", position: "50% 55%" } },
  { keywords: ["kahve", "kuru pasta", "kurabiye"], image: { src: "/products/kuru-pastalar/lotuslu-kurabiye.jpg", position: "50% 50%" } },
  {
    keywords: ["kutlama", "doğum günü", "dogum gunu", "özel gün", "ozel gun", "pasta"],
    image: { src: "/products/adet-pastalar/meyveli-adet-pasta.jpg", position: "50% 45%" },
  },
];

function fallbackImageFor(campaign: Pick<Campaign, "title" | "description">): ResolvedImage {
  const haystack = `${campaign.title} ${campaign.description}`.toLocaleLowerCase("tr");
  const rule = CAMPAIGN_FALLBACK_RULES.find((r) => r.keywords.some((k) => haystack.includes(k)));
  return rule?.image ?? CAMPAIGN_FALLBACK_DEFAULT;
}

function resolveCampaignImage(campaign: Campaign): ResolvedImage {
  const own = resolvePublicAsset(campaign.image) ?? resolvePublicAsset(CAMPAIGN_DEFAULT_IMAGE);
  return own ? { src: own, position: "50% 50%" } : fallbackImageFor(campaign);
}

/**
 * The active campaign pool for the homepage, or null when it can't be read.
 * Never throws, so the homepage can fetch it together with the prices.
 */
export async function loadHomepageCampaigns(now: Date): Promise<Campaign[] | null> {
  try {
    return await getHomepageCampaignPool(now);
  } catch (err) {
    // database unreachable: hide the section rather than break the homepage
    // or show seed content as if it were the live campaign list
    console.error("[campaigns] homepage read failed", (err as Error).message);
    return null;
  }
}

/** `active`: from `loadHomepageCampaigns` (null = unreadable -> no section). */
export function CampaignsSection({ active, nowMs }: { active: Campaign[] | null; nowMs: number }) {
  if (!active) return null;
  const pool: CampaignWithImage[] = active.map((c) => {
    const image = resolveCampaignImage(c);
    // real pixel size -> the carousel frames the visual at its own aspect ratio
    const size = publicImageSize(image.src);
    return { ...c, resolvedImage: image.src, imagePosition: image.position, imageSize: size };
  });
  if (pool.length === 0) return null;

  // no Supabase store -> the in-memory seed (campaigns/mock.ts) is serving
  return <CampaignShowcase pool={pool} nowMs={nowMs} isSample={!isSupabaseConfigured()} />;
}

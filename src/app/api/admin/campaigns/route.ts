import "@/lib/campaigns/server-init";
import { NextResponse } from "next/server";
import { resolveAdminScope } from "@/lib/admin/access";
import { listBranches } from "@/lib/branch";
import {
  getCampaignRepository,
  validateCampaignInput,
  type NewCampaignInput,
} from "@/lib/campaigns";
import { FOUR_FOR_THREE_CAMPAIGN } from "@/lib/campaigns/offer";
import { CampaignRefusedError, listCampaignSelections, saveCampaign, type CampaignRefusal } from "@/lib/campaigns/products-server";
import { PersistenceUnavailableError, assertPersistentWrite, logPersistenceRefusal } from "@/lib/persistence";

export const dynamic = "force-dynamic";

/** Campaign create/edit/delete is SUPER_ADMIN-only; managers are read-only. Derived from the session, never a client-supplied field. */
async function merkezName(): Promise<string | null> {
  const scope = await resolveAdminScope();
  return scope?.user.role === "SUPER_ADMIN" ? scope.user.name : null;
}

const FORBIDDEN = () => NextResponse.json({ error: "Bu işlem için yetkiniz yok." }, { status: 403 });

type Body = {
  id?: string;
  /** the campaign's `updatedAt` the panel edited: a change made elsewhere meanwhile is never overwritten */
  updatedAt?: unknown;
  /** the products the campaign covers; left out = the selection stays as it is */
  productIds?: unknown;
} & Partial<NewCampaignInput>;

function toInput(body: Body): NewCampaignInput {
  return {
    title: typeof body.title === "string" ? body.title : "",
    description: typeof body.description === "string" ? body.description : "",
    image: typeof body.image === "string" ? body.image : "",
    startAt: typeof body.startAt === "string" ? body.startAt : "",
    endAt: typeof body.endAt === "string" ? body.endAt : "",
    ctaLabel: typeof body.ctaLabel === "string" ? body.ctaLabel : "",
    ctaHref: typeof body.ctaHref === "string" ? body.ctaHref : "",
    active: Boolean(body.active),
    branchIds: body.branchIds === "all" ? "all" : Array.isArray(body.branchIds) ? body.branchIds : "all",
    priority: typeof body.priority === "number" ? body.priority : Number(body.priority),
  };
}

const MAX_PRODUCTS = 2000; // far above the catalog; only bounds the request

/** undefined: not sent. null: not a list of product ids. */
function productIdsOf(body: Body): string[] | undefined | null {
  const v = body.productIds;
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length > MAX_PRODUCTS || !v.every((x): x is string => typeof x === "string" && /^(p[0-9]{1,3}|n[0-9a-f]{12})$/.test(x))) return null;
  return [...new Set(v)];
}

const REFUSED: Record<CampaignRefusal, { status: number; error: string }> = {
  forbidden: { status: 403, error: "Bu işlem için yetkiniz yok." },
  not_found: { status: 404, error: "Kampanya bulunamadı." },
  version_conflict: { status: 409, error: "Kampanya siz düzenlerken başka bir oturumda değişti; hiçbir şey kaydedilmedi. Sayfayı yenileyip tekrar deneyin." },
  invalid_fields: { status: 400, error: "Kampanya bilgileri geçersiz." },
  invalid_product: { status: 400, error: "Seçilen ürünlerden biri bulunamadı. Sayfayı yenileyip tekrar deneyin." },
};

/**
 * Saves the campaign with its products. Before migration 0027 the products
 * can't be stored: the campaign alone is saved as before, and a request that
 * carries products is refused instead of dropping them silently.
 */
async function save(actor: string, id: string | null, body: Body, input: NewCampaignInput): Promise<NextResponse> {
  const productIds = productIdsOf(body);
  if (productIds === null) return NextResponse.json({ error: "Ürün seçimi geçersiz." }, { status: 400 });
  try {
    const saved = await saveCampaign(
      { name: actor },
      { id, expectedUpdatedAt: typeof body.updatedAt === "string" ? body.updatedAt : null, fields: input, productIds },
    );
    if (!saved) {
      if (productIds !== undefined) {
        return NextResponse.json({ error: "Ürün seçimi için veritabanı güncellemesi (0027) gerekiyor; hiçbir şey kaydedilmedi." }, { status: 409 });
      }
      if (id === null) await getCampaignRepository().create(input);
      else if (!(await getCampaignRepository().update(id, input))) return NextResponse.json({ error: REFUSED.not_found.error }, { status: 404 });
    }
  } catch (err) {
    if (err instanceof CampaignRefusedError) return NextResponse.json({ error: REFUSED[err.code].error, code: err.code }, { status: REFUSED[err.code].status });
    return persistenceFailed(id === null ? "create" : "update", err);
  }
  return current();
}

/** The list after a change that WAS made: a failed read here is never reported as a failed save. */
async function current(): Promise<NextResponse> {
  try {
    const [campaigns, selections] = await Promise.all([getCampaignRepository().list(), listCampaignSelections()]);
    return NextResponse.json({ ok: true, campaigns, selections });
  } catch (err) {
    console.error("[campaigns] list after a change could not be read", err);
    return NextResponse.json({ ok: true });
  }
}

/** Never a silent fake success — a Supabase failure surfaces as a real error to the admin form. */
function persistenceFailed(action: string, err: unknown) {
  console.error(`[campaigns] ${action} failed`, err);
  return NextResponse.json(
    { error: "Kampanya kaydedilemedi — veritabanına ulaşılamadı. Lütfen tekrar deneyin." },
    { status: 502 },
  );
}

/** Refuses the write (503) when it could only land in instance memory or the wrong project. */
async function refuseUnlessPersistent(): Promise<NextResponse | null> {
  try {
    await assertPersistentWrite("campaigns");
    return null;
  } catch (err) {
    if (!(err instanceof PersistenceUnavailableError)) throw err;
    logPersistenceRefusal(err);
    return NextResponse.json({ error: err.userMessage }, { status: 503 });
  }
}

/** POST — create a campaign, with its products when sent. */
export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Geçersiz istek." }, { status: 400 });
  }
  const actor = await merkezName();
  if (!actor) return FORBIDDEN();

  const input = toInput(body);
  const validBranchIds = listBranches().map((b) => b.id);
  const errors = validateCampaignInput(input, validBranchIds);
  if (errors.length > 0) return NextResponse.json({ error: errors[0], errors }, { status: 400 });

  return (await refuseUnlessPersistent()) ?? save(actor, null, body, input);
}

/** PATCH — update a campaign (id in body) and, when sent, which products it covers. */
export async function PATCH(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Geçersiz istek." }, { status: 400 });
  }
  const actor = await merkezName();
  if (!actor) return FORBIDDEN();
  if (typeof body.id !== "string" || !body.id) return NextResponse.json({ error: "id gerekli." }, { status: 400 });

  const input = toInput(body);
  const validBranchIds = listBranches().map((b) => b.id);
  const errors = validateCampaignInput(input, validBranchIds);
  if (errors.length > 0) return NextResponse.json({ error: errors[0], errors }, { status: 400 });

  return (await refuseUnlessPersistent()) ?? save(actor, body.id, body, input);
}

/** DELETE ?id= — remove a campaign. Not the one the cart's discount belongs to: it is switched off instead. */
export async function DELETE(request: Request) {
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  if (!(await merkezName())) return FORBIDDEN();
  if (!id) return NextResponse.json({ error: "id gerekli." }, { status: 400 });

  const refused = await refuseUnlessPersistent();
  if (refused) return refused;
  try {
    if ((await getCampaignRepository().get(id))?.seedKey === FOUR_FOR_THREE_CAMPAIGN) {
      return NextResponse.json(
        { error: "Bu kampanya sepetteki 4 Al 3 Öde indirimini yönetir ve silinemez. Durdurmak için Düzenle ekranından Pasif yapın." },
        { status: 409 },
      );
    }
    await getCampaignRepository().remove(id);
  } catch (err) {
    return persistenceFailed("delete", err);
  }
  return current();
}

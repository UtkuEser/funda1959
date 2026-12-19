import { refreshInventory } from "@/lib/inventory/server-init";
import "@/lib/campaigns/server-init";
import "@/lib/orders/server-init";
import { redirect } from "next/navigation";
import Link from "next/link";
import { listBranches, getBranch, isBranchOpenAt, type Weekday } from "@/lib/branch";
import { istanbulDateISO, weekdayOfISO } from "@/lib/time/istanbul";
import { slotLabel, slotsForBranchDate } from "@/lib/delivery/slots";
import { areaAssignments, areasState } from "@/lib/delivery/zones";
import { adminAreaRecords, areaStoreStatus, refreshDeliveryAreas } from "@/lib/delivery/areas-server";
import { DeliveryAreaTable } from "@/components/admin/DeliveryAreaTable";
import { refreshDeliveryFees } from "@/lib/delivery/fees-server";
import { catalogProducts, catalogWithHidden, categories as catalogCategoriesData, hiddenProductIds, productSizes, SIZE_OPTIONS, variantKindFor } from "@/lib/data";
import { refreshCatalog } from "@/lib/catalog/server";
import { mainCategory, productCategoryId, subCategory } from "@/lib/catalog/taxonomy";
import { gramsOf, isStoredPriceKey } from "@/lib/catalog/weight";
import { getProduct, listProducts } from "@/lib/catalog/admin";
import { isProductManagementOpen } from "@/lib/catalog/config";
import { ProductNotReadyError, ProductStoreUnavailableError } from "@/lib/catalog/store";
import { readHiddenProducts } from "@/lib/catalog/visibility";
import { BRANCH_IDS, type AdminProduct } from "@/lib/catalog/types";
import { ProductForm, type ProductFormCategory } from "@/components/admin/ProductForm";
import { ProductExtrasEditor } from "@/components/admin/ProductExtrasEditor";
import { ProductImport } from "@/components/admin/ProductImport";
import {
  catalogPriceSuffix,
  productPriceTableMissing,
  readProductPriceRecords,
  type ProductPriceRecord,
} from "@/lib/pricing/prices";
import { refreshProductPrices } from "@/lib/pricing/prices-server";
import { ProductPricesTable, type ProductPriceProduct } from "@/components/admin/ProductPricesTable";
import { getOrderRepository, type OrderPage, type StoredOrder } from "@/lib/orders";
import { orderStatusLabel } from "@/lib/order-status";
import { OrderStatusActions } from "@/components/admin/OrderStatusActions";
import { AdminOrderDetail } from "@/components/admin/AdminOrderDetail";
import { canonicalOrderCode } from "@/lib/orders/order-code";
import { orderExtrasSupported } from "@/lib/orders/capabilities";
import { formatTL } from "@/lib/cart-utils";
import { getStockView } from "@/lib/inventory/stock-view";
import { BranchStockManager } from "@/components/admin/BranchStockManager";
import { getCampaignRepository } from "@/lib/campaigns";
import { AdminCampaigns } from "@/components/admin/AdminCampaigns";
import { getFundaPointsAdminPage } from "@/lib/funda-points/service";
import { FundaPointsNotReadyError } from "@/lib/funda-points/store";
import { isFundaPointsActive } from "@/lib/funda-points";
import { AdminFundaPoints } from "@/components/admin/AdminFundaPoints";
import { listContactRequests } from "@/lib/contact/service";
import { ContactNotReadyError } from "@/lib/contact/store";
import { isContactFormOpen } from "@/lib/contact/config";
import { AdminContactRequests } from "@/components/admin/AdminContactRequests";
import {
  Panel,
  Table,
  TableWrap,
  Th,
  Td,
  Row,
  EmptyRow,
  Badge,
  Metric,
  PageIntro,
} from "@/components/admin/ui";
import { requireAdminScope, repoScope, type AdminScope } from "@/lib/admin/access";
import { dayTime } from "@/lib/admin/format";
import { isSectionAllowed } from "@/lib/admin/section-access";
import { headers } from "next/headers";
import { photoBucketReady, readAdminState } from "@/lib/qr-menu/admin";
import { LOCAL_FILE } from "@/lib/qr-menu/local-store";
import { isQrMenuManagementOpen, qrMenuAddress, qrMenuStaticMode } from "@/lib/qr-menu/config";
import { STATIC_MENU_EXPORTED_AT } from "@/lib/qr-menu/static-store";
import { QrMenuNotReadyError, QrMenuStoreUnavailableError } from "@/lib/qr-menu/store";
import { QR_MENU_PATH, type QrMenuAdminState } from "@/lib/qr-menu/rules";
import { DataEnvironmentError } from "@/lib/supabase-server";
import { AdminQrMenu, type QrMenuSetup } from "@/components/admin/AdminQrMenu";

export const dynamic = "force-dynamic";

// every date and time on the panel is Europe/Istanbul, whatever the server's zone
const todayISO = () => istanbulDateISO();
const isISODate = (v: string | undefined): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

type Props = {
  searchParams: Promise<{ branch?: string; section?: string; date?: string; from?: string; to?: string; page?: string; id?: string; order?: string; q?: string }>;
};

export default async function AdminPage({ searchParams }: Props) {
  const sp = await searchParams;
  const scope = await requireAdminScope({ branch: sp.branch });
  const section = sp.section ?? "overview";

  // Single source of truth (see section-access.ts) — a BRANCH_MANAGER can
  // never reach a SUPER_ADMIN-only section's content, not even by typing
  // the URL directly. No per-section duplicate of this check below.
  if (!isSectionAllowed(scope.user.role, section)) {
    redirect("/admin");
  }

  const date = isISODate(sp.date) ? sp.date : todayISO();

  // a whole order code typed into the search opens that order directly
  const typedCode = section === "orders" && !sp.order && sp.q ? canonicalOrderCode(sp.q) : null;
  if (typedCode) redirect(adminOrderHref(typedCode));

  // saved branch stock statuses (database in production) — only the stock
  // section reads them, so the other sections don't wait for this read
  // the stock and price screens also list the published panel products (D45)
  const [inventoryReadOk] = await Promise.all([
    section === "stock"
      ? refreshInventory({ strict: true }).then(
          () => true,
          () => false,
        )
      : true,
    section === "stock" || section === "prices" ? refreshCatalog() : undefined,
  ]);

  const branches = listBranches(repoScope(scope));
  // the branches a branch-level screen shows: the one chosen above (or the
  // branch account's own), else — "Tümü", Merkez — every branch; never a
  // silent fallback to the first branch
  const scopedBranchIds = scope.activeBranchId ? [scope.activeBranchId] : branches.map((b) => b.id);

  return (
    <>
      {section === "overview" && (
        <OverviewSection scope={scope} date={date} />
      )}
      {section === "orders" && sp.order && <OrderDetailSection scope={scope} code={sp.order} />}
      {section === "orders" && !sp.order && (
        <OrdersSection
          scope={scope}
          search={sp.q?.trim().slice(0, 40) || null}
          from={isISODate(sp.from) ? sp.from : null}
          to={isISODate(sp.to) ? sp.to : null}
          page={Math.max(1, Math.floor(Number(sp.page)) || 1)}
        />
      )}
      {section === "stock" && (
        <StockSection
          scope={scope}
          // "Tümü" (no branch chosen, Merkez only): every branch side by side — never a silent
          // fallback to the first branch, which showed and saved GOP while the header read "Tümü"
          branchIds={scopedBranchIds}
          readFailed={!inventoryReadOk}
        />
      )}
      {section === "campaigns" && <CampaignsSection scope={scope} />}
      {section === "funda-puan" && <FundaPointsSection scope={scope} />}
      {section === "contact" && <ContactRequestsSection scope={scope} />}
      {section === "qr-menu" && <QrMenuSection scope={scope} />}
      {section === "prices" && <PricesSection scope={scope} />}
      {section === "product-new" && <ProductNewSection scope={scope} />}
      {section === "product-edit" && <ProductEditSection scope={scope} id={sp.id} />}
      {section === "zones" && <ZonesSection scope={scope} />}
      {section === "slots" && <SlotsSection branchIds={scopedBranchIds} date={date} />}
      {section === "branches" && <BranchesSection date={date} />}
    </>
  );
}

/* -------------------------------------------------------------------------- */

async function QrMenuSection({ scope }: { scope: AdminScope }) {
  // Reachable only for SUPER_ADMIN — see the section-access guard in AdminPage
  // above; the QR menu service and APIs check the role again, and the database
  // refuses any change not signed by "merkez".
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host && /^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https");
  const address = qrMenuAddress(host ? `${proto}://${host}` : null);

  let state: QrMenuAdminState = { sections: [], categories: [], items: [] };
  let setup: QrMenuSetup;
  if (!isQrMenuManagementOpen()) {
    setup = { canSave: false, canUpload: false, notice: "QR menü yönetimi bu ortamda kapalı (yalnızca test ortamında açık). Açılması ayrı bir değişiklik ve onay gerektirir." };
  } else {
    const staticMode = qrMenuStaticMode();
    // static menu mode has no photo bucket to check
    const [read, bucket] = await Promise.allSettled([readAdminState(scope), staticMode ? Promise.resolve(false) : photoBucketReady(scope)]);
    if (read.status === "fulfilled" && read.value.mode === "static") {
      // Preview: the menu comes from the committed copy of the local menu (static-store.ts); nothing can be saved here
      state = read.value.state;
      setup = {
        canSave: false,
        canUpload: false,
        notice: `Statik menü modu: bu ortamda QR menü, yerel panelden dışa aktarılan sabit dosyadan gösteriliyor (${STATIC_MENU_EXPORTED_AT.slice(0, 16).replace("T", " ")} UTC). Burada yapılan değişiklik kaydedilemez; menü yerel panelde düzenlenip scripts/export-qr-menu-static.mjs ile yeniden aktarılır.`,
      };
    } else if (read.status === "fulfilled" && read.value.mode === "local") {
      // developer machine, no QR menu tables: saved to the local file (local-store.ts)
      state = read.value.state;
      setup = {
        canSave: true,
        canUpload: false,
        notice: `Yerel kayıt: QR menü tabloları bu veritabanında yok (migration 0017 uygulanmadı), bu yüzden değişiklikler bu bilgisayarda ${LOCAL_FILE} dosyasına kaydediliyor. Supabase'te ve Vercel'de görünmez; görsel yüklenemez.`,
      };
    } else if (read.status === "fulfilled") {
      state = read.value.state;
      if (bucket.status === "rejected") {
        console.error("[admin] qr menu bucket check failed", (bucket.reason as Error)?.message);
        setup = { canSave: true, canUpload: true, notice: "Görsel deposu şu an doğrulanamadı; görsel yüklemeyi deneyebilirsiniz, sunucu sonucu bildirir." };
      } else if (!bucket.value) {
        setup = {
          canSave: true,
          canUpload: false,
          notice: "Kurulum eksik: görsel deposu (qr-menu-images) bu projede yok — migration 0017 tam uygulanmamış. Görselsiz kayıt yapılabilir; görsel yüklenemez.",
        };
      } else {
        setup = { canSave: true, canUpload: true, notice: null };
      }
    } else {
      const err = read.reason;
      if (err instanceof QrMenuNotReadyError) {
        setup = {
          canSave: false,
          canUpload: false,
          notice:
            "Kurulum eksik: QR menü tabloları bu veritabanında yok — migration 0017_qr_menu.sql uygulanmadı. Uygulanana kadar hiçbir şey kaydedilmez; müşteri menüsü “Menü hazırlanıyor” gösterir. Kurulum: Supabase SQL Editor'da önce 0017_qr_menu.sql, ardından menü aktarımı supabase/seed/qr_menu_import_2026_12.sql.",
        };
      } else if (err instanceof QrMenuStoreUnavailableError || err instanceof DataEnvironmentError) {
        setup = { canSave: false, canUpload: false, notice: "Kayıt yapılamaz: bu ortamda kullanılabilir bir veritabanı bağlantısı yok." };
      } else {
        console.error("[admin] qr menu read failed", (err as Error)?.message);
        setup = { canSave: false, canUpload: false, notice: "QR menü şu an okunamadı. Sayfayı yenileyip tekrar deneyin." };
      }
    }
  }

  return (
    <>
      <PageIntro>
        Şubede masadaki QR koddan açılan menü. E-ticaret kataloğundan bağımsızdır: buradaki fiyat ve görünürlük değişiklikleri
        sitedeki alışveriş fiyatlarını, stokları ve siparişleri etkilemez. Gizli kategori ve ürünler müşteri menüsünde görünmez.
        Değişiklikler yalnızca Kaydet ile kalıcı olur.
      </PageIntro>
      <AdminQrMenu initial={state} setup={setup} menuUrl={address.url} menuUrlTemporary={address.temporary} previewPath={QR_MENU_PATH} />
    </>
  );
}

async function OverviewSection({ scope, date }: { scope: AdminScope; date: string }) {
  const branches = listBranches(repoScope(scope));
  const repo = getOrderRepository();

  // scope comes from the session: a branch account only ever counts its own orders
  let latest: OrderPage | null = null;
  let todayTotal: number | null = null;
  try {
    const [recent, today] = await Promise.all([
      repo.list({ branchIds: scope.authorizedBranchIds, limit: 6, offset: 0 }),
      repo.list({ branchIds: scope.authorizedBranchIds, from: date, to: date, limit: 0, offset: 0 }),
    ]);
    latest = recent;
    todayTotal = today.total;
  } catch (err) {
    console.error("[orders] admin overview read failed", (err as Error).message);
  }
  const orders = latest?.rows ?? [];
  const count = (s: StoredOrder["orderStatus"]) => (latest ? latest.statusCounts[s] ?? 0 : "—");
  const wd = weekdayOfISO(date) as Weekday;

  return (
    <>
      <PageIntro>
        Bugün {date} (İstanbul). Her sorgu oturumdaki şube kapsamıyla sınırlanır.
        {repo.kind === "memory" && " Siparişler bu sunucu oturumunun belleğinden okunuyor (geliştirme)."}
      </PageIntro>
      {!latest && <OrdersReadWarning />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric label="Bugün Teslimat" value={todayTotal ?? "—"} />
        <Metric label="Hazırlanıyor" value={count("preparing")} />
        <Metric label="Hazır" value={count("ready")} />
        <Metric label="Teslimatta" value={count("out_for_delivery")} />
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Panel title="Son Siparişler">
          <TableWrap>
            <Table>
              <thead>
                <tr>
                  <Th>Sipariş No</Th>
                  <Th>Saat</Th>
                  <Th>Şube</Th>
                  <Th>Tutar</Th>
                  <Th>Durum</Th>
                </tr>
              </thead>
              <tbody>
                {orders.length === 0 && (
                  <EmptyRow cols={5}>{latest ? "Henüz sipariş yok." : "Siparişler okunamadı."}</EmptyRow>
                )}
                {orders.map((o) => (
                  <Row key={o.orderNumber}>
                    <Td className="font-medium">
                      <Link href={adminOrderHref(o.orderNumber)} className="underline underline-offset-2">
                        {o.orderNumber}
                      </Link>
                      {o.isDemo && <span className="ml-1.5"><Badge>Demo</Badge></span>}
                    </Td>
                    <Td>{dayTime(o.createdAt)}</Td>
                    <Td>{getBranch(o.branchId)?.name.replace("Funda 1959 ", "") ?? "—"}</Td>
                    <Td>{formatTL(o.total)}</Td>
                    <Td><Badge>{orderStatusLabel(o.orderStatus)}</Badge></Td>
                  </Row>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        </Panel>

        <Panel title="Şube Durumu">
          <ul className="divide-y divide-neutral-100">
            {branches.map((b) => {
              const h = b.openingHours[wd];
              return (
                <li key={b.id} className="px-4 py-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[13.5px] font-semibold">{b.name.replace("Funda 1959 ", "")}</span>
                    <Badge strong={b.active}>{b.active ? "Aktif" : "Pasif"}</Badge>
                  </div>
                  <p className="mt-1 text-[12px] text-neutral-500">
                    Adrese teslim: {b.deliveryEnabled ? "Açık" : "Kapalı"} · Mağazadan: {b.pickupEnabled ? "Açık" : "Kapalı"}
                    {h ? ` · ${h.open}–${h.close}` : " · Bugün kapalı"}
                  </p>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

    </>
  );
}

/* -------------------------------------------------------------------------- */

function OrdersReadWarning() {
  return (
    <p role="alert" className="mb-4 rounded-md border border-neutral-300 bg-neutral-50 px-3 py-2 text-[12.5px] text-neutral-800">
      Siparişler şu an okunamadı. Sayfayı biraz sonra yenileyin.
    </p>
  );
}

const ORDERS_PAGE_SIZE = 25;

const adminOrderHref = (code: string) => `/admin?section=orders&order=${encodeURIComponent(code)}`;

/**
 * One order, opened from the list or by typing its code. The code is
 * canonicalised (case, spaces and dashes ignored); an account that may not
 * see the order's branch gets the same "not found" as a missing code, so a
 * branch login can't learn that another branch's code exists.
 */
async function OrderDetailSection({ scope, code }: { scope: AdminScope; code: string }) {
  const canonical = canonicalOrderCode(code);
  let order: StoredOrder | null = null;
  let readFailed = false;
  if (canonical) {
    try {
      order = await getOrderRepository().get(canonical);
    } catch (err) {
      readFailed = true;
      console.error("[orders] admin detail read failed", (err as Error).message);
    }
  }
  if (order && scope.authorizedBranchIds && !scope.authorizedBranchIds.includes(order.branchId ?? "")) order = null;
  if (!order) {
    return (
      <>
        <Link href="/admin?section=orders" className="text-[12.5px] font-semibold text-neutral-600 hover:text-neutral-900">
          ← Siparişler
        </Link>
        {readFailed ? (
          <OrdersReadWarning />
        ) : (
          <p className="mt-4 rounded-lg border border-neutral-200 bg-white px-4 py-6 text-[13.5px] text-neutral-700">
            Bu koda ait, görme yetkiniz olan bir sipariş bulunamadı.
          </p>
        )}
      </>
    );
  }
  return <AdminOrderDetail order={order} backHref="/admin?section=orders" />;
}

async function OrdersSection({
  scope,
  search,
  from,
  to,
  page,
}: {
  scope: AdminScope;
  search: string | null;
  from: string | null;
  to: string | null;
  page: number;
}) {
  const repo = getOrderRepository();
  let result: OrderPage | null = null;
  // a part of a code is searched in the database from 0021 on; before it only a whole code works (opened directly)
  const searchReady = !search || (await orderExtrasSupported());
  try {
    // branch scope from the session — never from the URL
    result = await repo.list({
      branchIds: scope.authorizedBranchIds,
      from,
      to,
      search: searchReady ? search : null,
      limit: ORDERS_PAGE_SIZE,
      offset: (page - 1) * ORDERS_PAGE_SIZE,
    });
  } catch (err) {
    console.error("[orders] admin list read failed", (err as Error).message);
  }
  const orders = result?.rows ?? [];
  const pages = result ? Math.max(1, Math.ceil(result.total / ORDERS_PAGE_SIZE)) : 1;
  const pageHref = (p: number) => {
    const q = new URLSearchParams({ section: "orders" });
    if (search) q.set("q", search);
    if (from) q.set("from", from);
    if (to) q.set("to", to);
    if (p > 1) q.set("page", String(p));
    return `/admin?${q.toString()}`;
  };

  return (
    <>
      <PageIntro>
        {repo.kind === "supabase"
          ? "Veritabanındaki siparişler, en yeni üstte. Şube hesabı yalnızca kendi şubesinin siparişlerini görür ve değiştirir; Merkez tüm şubeleri."
          : "Bu sunucu oturumunda oluşturulan siparişler (geliştirme, bellekte). En yeni üstte."}{" "}
        Durum bir adım ilerletilir; iptal için gerekçe zorunludur. Teslim edilen sipariş iptal edilmez, iade bu aşamada yok.
      </PageIntro>
      {!result && <OrdersReadWarning />}
      {!searchReady && (
        <p className="mb-4 rounded-md border border-neutral-300 bg-neutral-50 px-3 py-2 text-[12.5px] text-neutral-700">
          Kodun bir kısmıyla arama, veritabanına 0021 güncellemesi uygulandıktan sonra açılır. Şimdilik siparişin tam kodunu yazın (ör. FND-… veya GOP-48291).
        </p>
      )}

      <form method="get" action="/admin" className="mb-4 flex flex-wrap items-end gap-2.5">
        <input type="hidden" name="section" value="orders" />
        <label className="flex flex-col gap-1 text-[11.5px] font-medium text-neutral-600">
          Sipariş kodu
          <input
            type="search"
            name="q"
            defaultValue={search ?? ""}
            placeholder="ör. GOP-48291 veya 48291"
            autoComplete="off"
            spellCheck={false}
            className="h-9 w-[200px] rounded-md border border-neutral-300 bg-white px-2 text-[13px] uppercase text-neutral-900 placeholder:normal-case"
          />
        </label>
        <label className="flex flex-col gap-1 text-[11.5px] font-medium text-neutral-600">
          Teslimat tarihi (başlangıç)
          <input type="date" name="from" defaultValue={from ?? ""} className="h-9 rounded-md border border-neutral-300 bg-white px-2 text-[13px] text-neutral-900" />
        </label>
        <label className="flex flex-col gap-1 text-[11.5px] font-medium text-neutral-600">
          Teslimat tarihi (bitiş)
          <input type="date" name="to" defaultValue={to ?? ""} className="h-9 rounded-md border border-neutral-300 bg-white px-2 text-[13px] text-neutral-900" />
        </label>
        <button type="submit" className="min-h-[36px] rounded-md bg-neutral-900 px-3 text-[12.5px] font-semibold text-white hover:bg-neutral-700">
          Filtrele
        </button>
        {(from || to || search) && (
          <Link href="/admin?section=orders" className="min-h-[36px] content-center rounded-md border border-neutral-300 bg-white px-3 text-[12.5px] font-semibold text-neutral-900 hover:border-neutral-500">
            Temizle
          </Link>
        )}
      </form>

      <Panel>
        <TableWrap>
          <Table>
            <thead>
              <tr>
                <Th>Sipariş No</Th>
                <Th>Oluşturma</Th>
                <Th>Şube</Th>
                <Th>Müşteri</Th>
                <Th>Tür</Th>
                <Th>Teslimat</Th>
                <Th align="right">Tutar</Th>
                <Th>Durum</Th>
                <Th>İşlem</Th>
              </tr>
            </thead>
            <tbody>
              {orders.length === 0 && (
                <EmptyRow cols={9}>
                  {!result ? "Siparişler okunamadı." : search ? "Bu koda uyan sipariş yok." : from || to ? "Bu tarih aralığında sipariş yok." : "Henüz sipariş yok."}
                </EmptyRow>
              )}
              {orders.map((o) => {
                const last = o.statusHistory.at(-1);
                return (
                  <Row key={o.orderNumber}>
                    <Td className="font-medium">
                      <Link href={adminOrderHref(o.orderNumber)} className="underline underline-offset-2">
                        {o.orderNumber}
                      </Link>
                      {o.isDemo && <span className="ml-1.5"><Badge>Demo</Badge></span>}
                    </Td>
                    <Td>{dayTime(o.createdAt)}</Td>
                    <Td>{getBranch(o.branchId)?.name.replace("Funda 1959 ", "") ?? "—"}</Td>
                    <Td>{o.customer.fullName}</Td>
                    <Td>{o.fulfillmentType === "pickup" ? "Mağazadan" : "Adrese"}</Td>
                    <Td>{o.deliveryDate} · {o.deliverySlot}</Td>
                    <Td align="right" className="tabular-nums">{formatTL(o.total)}</Td>
                    <Td>
                      <Badge>{orderStatusLabel(o.orderStatus)}</Badge>
                      {o.cancellation ? (
                        <p className="mt-1 max-w-[220px] text-[11.5px] text-neutral-500">
                          {o.cancellation.by} · {dayTime(o.cancellation.at)}
                          <br />
                          Gerekçe: {o.cancellation.reason}
                        </p>
                      ) : (
                        last && (
                          <p className="mt-1 text-[11.5px] text-neutral-500">
                            {last.actorName} · {dayTime(last.at)}
                          </p>
                        )
                      )}
                    </Td>
                    <Td>
                      <OrderStatusActions orderNumber={o.orderNumber} status={o.orderStatus} deliveryType={o.fulfillmentType} />
                    </Td>
                  </Row>
                );
              })}
            </tbody>
          </Table>
        </TableWrap>
        {result && result.total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200 px-4 py-3 text-[12.5px] text-neutral-600">
            <span>
              {result.total} sipariş · sayfa {Math.min(page, pages)} / {pages}
            </span>
            <span className="flex gap-2">
              {page > 1 && (
                <Link href={pageHref(page - 1)} className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 font-semibold text-neutral-900 hover:border-neutral-500">
                  ← Önceki
                </Link>
              )}
              {page < pages && (
                <Link href={pageHref(page + 1)} className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 font-semibold text-neutral-900 hover:border-neutral-500">
                  Sonraki →
                </Link>
              )}
            </span>
          </div>
        )}
      </Panel>
    </>
  );
}

/* -------------------------------------------------------------------------- */

function StockSection({
  scope,
  branchIds,
  readFailed,
}: {
  scope: AdminScope;
  branchIds: string[];
  readFailed: boolean;
}) {
  const view = getStockView(branchIds);
  const branches = branchIds.map((id) => ({ id, name: (getBranch(id)?.name ?? id).replace("Funda 1959 ", "") }));
  const locked = scope.user.role !== "SUPER_ADMIN";
  const all = branchIds.length > 1;

  return (
    <>
      <PageIntro>
        {all ? (
          <>
            Ürünlerin şubelerdeki uygunluğu. Aktif ürünler bugünden, pasif ürünler en erken yarından teslim
            edilir; müşteri pasif ürünü görmeye ve sipariş vermeye devam eder. Bu görünümde her ürünün tek anahtarı
            bütün şubeleri birlikte değiştirir; tek bir şubeyi değiştirmek için üstten şube seçin. Değişiklikler
            otomatik kaydedilir.
          </>
        ) : (
          <>
            Ürünlerin bu şubedeki uygunluğu. Aktif ürünler bugünden, pasif ürünler en erken yarından teslim
            edilir; müşteri pasif ürünü görmeye ve sipariş vermeye devam eder. Değişiklikler otomatik kaydedilir
            ve yalnızca bu şubeyi etkiler.
          </>
        )}
      </PageIntro>
      {readFailed && (
        <p role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-[13px] text-red-800">
          Kayıtlı stok durumları şu an okunamadı; aşağıdaki durumlar güncel olmayabilir. Sayfayı yenileyin.
        </p>
      )}
      <BranchStockManager
        key={branchIds.join(",")}
        branches={branches}
        locked={locked}
        initialRows={view.rows}
        notCarried={view.notCarried}
      />
    </>
  );
}

/* -------------------------------------------------------------------------- */

async function CampaignsSection({ scope }: { scope: AdminScope }) {
  const branches = listBranches().map((b) => ({ id: b.id, name: b.name }));
  const canManage = scope.user.role === "SUPER_ADMIN";
  let campaigns: Awaited<ReturnType<ReturnType<typeof getCampaignRepository>["list"]>>;
  try {
    campaigns = await getCampaignRepository().list();
  } catch (err) {
    console.error("[campaigns] admin read failed", (err as Error).message);
    return (
      <>
        <PageIntro>Homepage&apos;deki kampanya bölümünü besler.</PageIntro>
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-[13px] text-red-800">
          Kampanyalar şu an veritabanından okunamadı. Sayfayı yenileyin; sorun sürerse teknik ekibe bildirin.
        </p>
      </>
    );
  }

  return (
    <>
      <PageIntro>
        Homepage&apos;deki kampanya bölümünü besler. Aktif kampanyalar sıra (öncelik) artan, başlangıç tarihi
        azalan şekilde gösterilir.
        {!canManage && " Bu görünüm salt-okunur."}
      </PageIntro>
      <AdminCampaigns initialCampaigns={campaigns} canManage={canManage} branches={branches} />
    </>
  );
}

/* -------------------------------------------------------------------------- */

async function ContactRequestsSection({ scope }: { scope: AdminScope }) {
  // Reachable only for SUPER_ADMIN — see the section-access guard in AdminPage above.
  // listContactRequests asserts the role itself (lib/contact/service), and the
  // database refuses any change not signed by "merkez".
  let page: Awaited<ReturnType<typeof listContactRequests>>;
  try {
    page = await listContactRequests(scope.user.role, { limit: 50 });
  } catch (err) {
    const notReady = err instanceof ContactNotReadyError;
    if (!notReady) console.error("[admin] contact requests could not be read", { error: (err as Error).message });
    return (
      <>
        <PageIntro>İletişim sayfasındaki formdan gelen talepler.</PageIntro>
        <Panel>
          <p className="p-4 text-[13px] text-neutral-600">
            {notReady
              ? "İletişim talepleri tablosu bu projede henüz kurulmadı (migration 0012)."
              : "Talepler şu an okunamadı. Lütfen biraz sonra tekrar deneyin."}
          </p>
        </Panel>
      </>
    );
  }

  return (
    <>
      <PageIntro>
        İletişim sayfasındaki formdan gelen talepler. Özel gün ve kurumsal başvurular sipariş değil, taleptir. İç not
        yalnızca Merkez&apos;de görünür.
      </PageIntro>
      {!isContactFormOpen() && (
        <p className="mb-4 rounded border border-neutral-300 bg-neutral-50 px-3 py-2 text-[12.5px] text-neutral-700">
          Bu ortamda iletişim formu kapalı; yeni talep gelmez. Aydınlatma metni, saklama süresi ve silme politikası
          netleşince ayrı bir değişiklikle açılır.
        </p>
      )}
      <AdminContactRequests initial={page} />
    </>
  );
}

/* -------------------------------------------------------------------------- */

async function FundaPointsSection({ scope }: { scope: AdminScope }) {
  // Reachable only for SUPER_ADMIN — see the section-access guard in AdminPage above.
  // getFundaPointsAdminPage asserts the role itself (lib/funda-points/service), and
  // the database refuses any correction not signed by "merkez".
  let page: Awaited<ReturnType<typeof getFundaPointsAdminPage>>;
  try {
    page = await getFundaPointsAdminPage(scope.user.role, { limit: 200 });
  } catch (err) {
    const notReady = err instanceof FundaPointsNotReadyError;
    if (!notReady) console.error("[admin] Funda Puan could not be read", { error: (err as Error).message });
    return (
      <>
        <PageIntro>Online alışverişlerden kazanılan ve yalnızca online siparişlerde kullanılabilen üye puanları.</PageIntro>
        <Panel>
          <p className="p-4 text-[13px] text-neutral-600">
            {notReady
              ? "Funda Puan tabloları bu projede henüz kurulmadı (migration 0011)."
              : "Funda Puan bilgileri şu an okunamadı. Lütfen biraz sonra tekrar deneyin."}
          </p>
        </Panel>
      </>
    );
  }
  const { overview, rows, total } = page;

  return (
    <>
      <PageIntro>
        Online alışverişlerden kazanılan ve yalnızca online siparişlerde kullanılabilen üye puanları: ödeme onaylanınca
        ürün tutarının %10&apos;u, her kazanım 1 yıl geçerli, 1 puan = 1 TL.
      </PageIntro>
      {!isFundaPointsActive() && (
        <p className="mb-4 rounded border border-neutral-300 bg-neutral-50 px-3 py-2 text-[12.5px] text-neutral-700">
          Puan kazanımı ve kullanımı ödeme entegrasyonu tamamlanana kadar kapalı. Merkez düzeltmeleri kaydedilir; üyeler
          bakiyelerini Hesabım&apos;da görür.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Metric label="Kullanılabilir Puan" value={overview.available.toLocaleString("tr-TR")} />
        <Metric label="Toplam Kazanılan" value={overview.earned.toLocaleString("tr-TR")} />
        <Metric label="Toplam Kullanılan" value={overview.spent.toLocaleString("tr-TR")} />
        <Metric label="Puanı Olan Üye" value={overview.membersWithPoints} />
      </div>
      {overview.debt > 0 && (
        <p className="mt-2 text-[12px] text-neutral-500">
          İptallerden doğan puan borcu: {overview.debt.toLocaleString("tr-TR")} (sonraki kazanımlardan düşülür).
        </p>
      )}

      <div className="mt-6">
        <AdminFundaPoints initialRows={rows} total={total} />
      </div>
    </>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * "Teslimat Bölgeleri" (D15, D49, D50) — one table: which branch serves each
 * district + neighbourhood, whether delivery to it is open, and its own fee.
 * Merkez edits it (`DeliveryAreaTable`, one all-or-nothing save); branch
 * accounts see their own areas read-only.
 */
async function ZonesSection({ scope }: { scope: AdminScope }) {
  const isMerkez = scope.user.role === "SUPER_ADMIN";
  // the areas and their fee rows, read together and fresh
  const [areasRead, feesRead] = await Promise.allSettled([refreshDeliveryAreas({ strict: true }), refreshDeliveryFees({ strict: true })]);
  const readable = areasRead.status === "fulfilled" && feesRead.status === "fulfilled" && areasState() === "ready";
  const records = readable ? adminAreaRecords(areaAssignments()) : null;
  const store = readable ? areaStoreStatus() : null;
  const ownBranch = isMerkez ? null : (scope.activeBranchId ?? scope.authorizedBranchIds?.[0] ?? null);
  const visible = (records ?? []).filter((r) => (scope.authorizedBranchIds ? scope.authorizedBranchIds.includes(r.branchId) : true));

  // setup missing: edits work, saving is off; the technical reason stays folded
  const setupDetail =
    store === "table-missing"
      ? "Teslimat bölgesi tablosu bu veritabanında henüz kurulmadı (migration 0015). Gösterilen mahalleler ve ücretler eski bölge listesinden gelir ve sitede bunlar geçerlidir."
      : store === "not-configured"
        ? "Bu ortamda veritabanı bağlantısı yok (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY). Gösterilenler eski bölge listesidir."
        : null;

  return (
    <>
      <PageIntro>
        {isMerkez ? "Her mahallenin hizmet veren şubesini ve teslimat ücretini yönetin." : "Şubenize bağlı mahalleler ve teslimat ücretleri."}
      </PageIntro>
      {!records && (
        <p role="alert" className="mb-4 rounded-md border border-neutral-300 bg-neutral-50 px-3 py-2 text-[12.5px] text-neutral-800">
          Bölge bilgileri şu an alınamıyor. Lütfen sayfayı yenileyin.
        </p>
      )}
      {records && (
        <DeliveryAreaTable
          initial={visible}
          branches={listBranches().map((b) => ({ id: b.id, name: b.shortName }))}
          canSave={store === "database"}
          setupDetail={setupDetail}
          readOnly={!isMerkez}
          fixedBranchId={ownBranch}
        />
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */

/** Why the panel products can't be read (null: they can). */
function productStoreProblem(err: unknown): string {
  if (err instanceof ProductNotReadyError) return "ürün tabloları bu veritabanında henüz kurulmadı (migration 0013 uygulanmadı)";
  if (err instanceof ProductStoreUnavailableError) return "bu ortamda veritabanı bağlantısı yok";
  console.error("[admin] product store read failed", (err as Error)?.message);
  return "kayıt servisine şu an ulaşılamıyor";
}

const PRODUCTS_CLOSED = "Ürün yönetimi bu ortamda kapalı (yalnızca test ortamında açık).";

/**
 * "Ürün Bilgisi" (D5, D20, D48) — Merkez only. Prices and sizes of every
 * product (as before), its "Yayında" tick, the Excel import and "Ürün Ekle".
 * The products added in the panel that are not on the site (drafts,
 * unpublished) are listed too; their prices are edited in their form.
 */
async function PricesSection({ scope }: { scope: AdminScope }) {
  const managementOpen = isProductManagementOpen();
  // prices, the code products off the site and the panel products: read together
  const [pricesOk, hiddenRead, panelRead] = await Promise.all([
    refreshProductPrices({ strict: true }).then(
      () => true,
      () => false,
    ),
    readHiddenProducts().catch((err: unknown) => {
      console.error("[admin] product visibility read failed", (err as Error)?.message);
      return null;
    }),
    managementOpen
      ? listProducts(scope).then(
          (list) => ({ list, problem: null as string | null }),
          (err: unknown) => ({ list: [] as AdminProduct[], problem: productStoreProblem(err) }),
        )
      : Promise.resolve({ list: [] as AdminProduct[], problem: null as string | null }),
  ]);
  const records: ProductPriceRecord[] | null = pricesOk ? readProductPriceRecords() : null;
  const tableMissing = records !== null && productPriceTableMissing();
  const canEdit = records !== null && !tableMissing;
  const stored = new Map((records ?? []).map((r) => [`${r.productId}|${r.variantKey}`, r]));
  const hidden = new Set(hiddenRead?.hidden ?? hiddenProductIds());
  const codeIds = new Set(catalogProducts.map((p) => p.id));
  const panelById = new Map(panelRead.list.map((p) => [p.id, p]));
  const editHref = (id: string) => `/admin?section=product-edit&id=${encodeURIComponent(id)}`;

  // plain data for the client table (see ZonesSection): one entry per product
  // with its single price, or with each of its sizes (D20)
  const listed = catalogWithHidden();
  const priceProducts = listed.map((p): ProductPriceProduct => {
    const sizes = productSizes(p);
    const isCode = codeIds.has(p.id);
    return {
      productId: p.id,
      name: p.name,
      category: p.categoryName,
      unit: sizes.length > 0 ? "" : catalogPriceSuffix(p),
      prices:
        sizes.length > 0
          ? sizes.map((v) =>
              // 500 g / 750 g of a product sold by weight: worked out from its 1 kg price, not a price of its own
              isStoredPriceKey(sizes, v.id)
                ? { variantKey: v.id, size: v.label, catalogPrice: v.price, oldPrice: v.oldPrice ?? null, stored: stored.get(`${p.id}|${v.id}`) ?? null }
                : { variantKey: v.id, size: v.label, catalogPrice: v.price, oldPrice: null, stored: null, derivedGrams: gramsOf(v.id) ?? undefined },
            )
          : [{ variantKey: "", size: null, catalogPrice: p.priceValue, oldPrice: p.oldPrice ?? null, stored: stored.get(`${p.id}|`) ?? null }],
      published: isCode ? !hidden.has(p.id) : true,
      panel: isCode
        ? null
        : { status: panelById.get(p.id)?.status ?? "published", editHref: editHref(p.id), noImage: panelById.has(p.id) && panelById.get(p.id)!.imageId === null },
      extrasHref: isCode && managementOpen ? editHref(p.id) : null,
      priceLock: null,
    };
  });
  // panel products not on the site (drafts, unpublished): listed with their form's prices
  const listedIds = new Set(listed.map((p) => p.id));
  for (const a of panelRead.list) {
    if (listedIds.has(a.id)) continue;
    const kind = a.categorySlug ? variantKindFor(a.categorySlug) : "none";
    const categoryId = a.categorySlug ? productCategoryId(a.categorySlug) : null;
    const sizeLabel = (key: string) => (kind === "none" ? key : (SIZE_OPTIONS[kind].find((o) => o.id === key)?.label ?? key));
    priceProducts.push({
      productId: a.id,
      name: a.name,
      category: catalogCategoriesData.find((c) => c.slug === categoryId)?.name ?? "Kategori seçilmedi",
      unit: "",
      prices: a.sizes.map((s) => ({
        variantKey: s.key,
        size: s.key === "" ? null : sizeLabel(s.key),
        catalogPrice: s.price,
        oldPrice: null,
        stored: stored.get(`${a.id}|${s.key}`) ?? null,
      })),
      published: a.status === "published",
      panel: { status: a.status, editHref: editHref(a.id), noImage: a.imageId === null },
      extrasHref: null,
      priceLock: "Fiyatlar ürün formunda (Düzenle).",
    });
  }

  const publishLock = !managementOpen ? PRODUCTS_CLOSED : hiddenRead === null ? "Yayın durumu şu an okunamadı; sayfayı yenileyin." : null;

  return (
    <>
      <PageIntro>
        Ürünlerin fiyatları, boyutları ve sitedeki yayın durumu. <strong>“Yayında” işaretli ürün</strong> katalogda, kategori
        sayfalarında, aramada ve ana sayfada görünür; işaret kaldırılınca bu listelerden çıkar ve yeni teklif ile siparişte kabul
        edilmez (verilmiş siparişler değişmez). Tekrar işaretlenince yayın koşullarını sağlıyorsa yeniden görünür. Bu ayar ürünün bütün
        şubelerdeki genel durumudur; şube stokları (aktif/pasif) “Şube Stokları”ndan ayrı yönetilir. Kaydedilen fiyat katalogda, ürün
        sayfasında, aramada, hızlı siparişte, sepette ve ödeme hesabında hemen geçerli olur; verilmiş siparişlerin fiyatları değişmez.
        Fiyatı kaydedilmemiş ürün veya boyut katalog fiyatıyla satılır.{" "}
        <strong>Boyutlu ürünlerde ürün adına veya oka tıklayınca boyutlar açılır; her boyutun fiyatı ayrı girilir ve ayrı kaydedilir,
        bir boyutu değiştirmek diğerlerini değiştirmez.</strong> Kartta en küçük boyutun fiyatı görünür. Üstü çizili eski fiyat
        yalnızca belirlenmiş ürün veya boyutta ve güncel fiyattan yüksekken görünür; fiyat değişince kendiliğinden oluşmaz.
      </PageIntro>
      {managementOpen && <ProductImport addHref="/admin?section=product-new" />}
      {records === null && (
        <p role="alert" className="mb-4 rounded-md border border-neutral-300 bg-neutral-50 px-3 py-2 text-[12.5px] text-neutral-800">
          Fiyat bilgisi şu an alınamıyor. Fiyatlar değiştirilemiyor; ödeme hesabı ve sipariş bu sırada alınmaz.
        </p>
      )}
      {tableMissing && (
        <p role="alert" className="mb-4 rounded-md border border-neutral-300 bg-neutral-50 px-3 py-2 text-[12.5px] text-neutral-800">
          Fiyat tablosu henüz kurulmadı (migration 0009). Bütün ürünler katalog fiyatıyla satılıyor; fiyat değiştirilemez.
        </p>
      )}
      {managementOpen && hiddenRead?.tableMissing && (
        <p role="alert" className="mb-4 rounded-md border border-neutral-900 bg-neutral-50 px-3 py-2 text-[12.5px] font-medium text-neutral-900">
          Yayın ayarı tablosu bu veritabanında henüz kurulmadı (migration 0014). Koddaki ürünlerin “Yayında” tiki kaydedilemez:
          değiştirmeyi denerseniz tik eski hâline döner ve hata gösterilir. Bütün ürünler sitede görünmeye devam eder.
        </p>
      )}
      {panelRead.problem && (
        <p role="alert" className="mb-4 rounded-md border border-neutral-900 bg-neutral-50 px-3 py-2 text-[12.5px] font-medium text-neutral-900">
          Panelden eklenen ürünler listelenemiyor: {panelRead.problem}. Excel’den yükleme ve Ürün Ekle bu durumda hiçbir şey kaydetmez.
        </p>
      )}
      <ProductPricesTable products={priceProducts} readable={records !== null} canEdit={canEdit} publishLock={publishLock} />
    </>
  );
}

/* -------------------------------------------------------------------------- */

/** what the product form needs from the catalog: categories with their sizes, branch names */
function productFormOptions() {
  const categories: ProductFormCategory[] = catalogCategoriesData.map((c) => {
    const kind = variantKindFor(c.slug);
    const group = mainCategory(subCategory(c.slug)?.mainId ?? "")?.label ?? "";
    return { slug: c.slug, name: c.name, group, sizes: kind === "none" ? [] : SIZE_OPTIONS[kind] };
  });
  const branchNames = new Map(listBranches().map((b) => [b.id, b.name.replace("Funda 1959 ", "")]));
  return { categories, branches: BRANCH_IDS.map((id) => ({ id, name: branchNames.get(id) ?? id })) };
}

function BackToProducts() {
  return (
    <div className="mb-3">
      <Link href="/admin?section=prices" className="text-[12.5px] font-medium text-neutral-500 underline underline-offset-2 hover:text-neutral-900">
        ← Ürün Bilgisi
      </Link>
    </div>
  );
}

/**
 * "Ürün Ekle" (D45, D46) — Merkez only (section access), test data only. Before
 * the form is shown the product store is asked once: if migration 0013 isn't
 * applied (or nothing can be stored here) the screen says so and the save
 * buttons stay off — no saved / published message without the database.
 */
async function ProductNewSection({ scope }: { scope: AdminScope }) {
  const open = isProductManagementOpen();
  let notice: string | null = null;
  if (!open) {
    notice = PRODUCTS_CLOSED;
  } else {
    try {
      await listProducts(scope);
    } catch (err) {
      if (err instanceof ProductNotReadyError) {
        notice = "Kayıt yapılamaz: ürün tabloları bu veritabanında henüz kurulmadı (migration 0013 uygulanmadı). Form doldurulabilir ve görsel önizlenebilir, ama hiçbir şey kaydedilmez.";
      } else if (err instanceof ProductStoreUnavailableError) {
        notice = "Kayıt yapılamaz: bu ortamda veritabanı bağlantısı yok.";
      } else {
        console.error("[admin] product store check failed", (err as Error).message);
        notice = "Kayıt servisine şu an ulaşılamıyor; kaydetmeyi deneyebilirsiniz, sunucu sonucu bildirir.";
      }
    }
  }
  const canSave = open && (notice === null || notice.startsWith("Kayıt servisine"));
  const options = productFormOptions();

  return (
    <>
      <BackToProducts />
      <PageIntro>
        Yeni ürün önce taslak olarak kaydedilir; taslak sitede görünmez. Zorunlu alanlar tamamlanınca yayınlanır ve kategori, ürün sayfası,
        arama ve siparişte mevcut ürünler gibi kullanılır. Teslim tarihi ve saati şubedeki aktif/pasif stok durumuna göre belirlenir; hazırlık
        süresi girilmez. Açıklama ve görsel isteğe bağlıdır; görseli olmayan ürünün yerinde sitede Funda logosu görünür.
      </PageIntro>
      {notice && (
        <p role="alert" className="mb-4 rounded-md border border-neutral-900 bg-neutral-50 px-3 py-2 text-[12.5px] font-medium text-neutral-900">
          {notice}
        </p>
      )}
      <ProductForm categories={options.categories} branches={options.branches} canSave={canSave} notice={canSave ? null : notice} />
    </>
  );
}

/**
 * "Ürün Düzenle" (D46, D48) — a product added in the panel (a draft from the
 * Excel import too): its fields and photo; publishing needs every required
 * field. Merkez only, test data only. The 18 code products are not edited here.
 */
async function ProductEditSection({ scope, id }: { scope: AdminScope; id: string | undefined }) {
  // one of the 18 products in the code: only its ingredients, allergens and label are edited here (0018)
  const codeProduct = id ? catalogProducts.find((p) => p.id === id) : undefined;
  if (codeProduct) {
    const open = isProductManagementOpen();
    return (
      <>
        <BackToProducts />
        <PageIntro>
          {codeProduct.name} · {codeProduct.categoryName}. Bu üründe yalnızca içindekiler, alerjen bilgileri, ürün kodu ve ürün etiketi
          düzenlenir; adı, fiyatı, görseli ve stoğu değişmez.
        </PageIntro>
        {!open && (
          <p role="alert" className="mb-4 rounded-md border border-neutral-900 bg-neutral-50 px-3 py-2 text-[12.5px] font-medium text-neutral-900">
            {PRODUCTS_CLOSED}
          </p>
        )}
        <ProductExtrasEditor
          productId={codeProduct.id}
          productName={codeProduct.name}
          description={codeProduct.shortDescription}
          imageUrl={codeProduct.image?.startsWith("/") ? codeProduct.image : null}
          canSave={open}
        />
      </>
    );
  }
  let product: AdminProduct | null = null;
  let notice: string | null = null;
  if (!isProductManagementOpen()) {
    notice = PRODUCTS_CLOSED;
  } else {
    try {
      product = id ? await getProduct(scope, id) : null;
      if (!product) notice = "Ürün bulunamadı.";
    } catch (err) {
      notice = `Ürün açılamadı: ${productStoreProblem(err)}.`;
    }
  }
  const options = productFormOptions();

  return (
    <>
      <BackToProducts />
      <PageIntro>
        Panelden eklenen ürünün bilgileri. Taslak sitede görünmez; görsel, fiyat ve her şubenin stok durumu girilince yayınlanabilir.
        Yayındaki ürünün adresi değişmez. Sitede gösterilip gösterilmeyeceği Ürün Bilgisi listesindeki “Yayında” tikiyle de değişir.
      </PageIntro>
      {notice && (
        <p role="alert" className="mb-4 rounded-md border border-neutral-900 bg-neutral-50 px-3 py-2 text-[12.5px] font-medium text-neutral-900">
          {notice}
        </p>
      )}
      {product && (
        <ProductForm
          key={`${product.id}@${product.version}`}
          initial={product}
          categories={options.categories}
          branches={options.branches}
          canSave
          notice={null}
        />
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */

function SlotsSection({ branchIds, date }: { branchIds: string[]; date: string }) {
  const wd = weekdayOfISO(date) as Weekday;
  const all = branchIds.length > 1;

  return (
    <>
      <PageIntro>
        {all ? "Tüm şubeler" : (getBranch(branchIds[0])?.name ?? branchIds[0])} · {date}. Şube seçimi üst bardan yapılır. Saatlik sipariş sınırı
        uygulanmaz; bir aralık yalnızca çalışma saati dışında kaldığında, bugün başladığında veya ürün şubede pasifken kapanır.
      </PageIntro>
      <div className={all ? "grid gap-5 lg:grid-cols-3" : ""}>
        {branchIds.map((branchId) => {
          const branch = getBranch(branchId);
          const windows = slotsForBranchDate(branchId, date);
          return (
            <Panel key={branchId} title={`${branch?.name ?? branchId} — teslimat aralıkları`}>
              <TableWrap>
                <Table>
                  <thead>
                    <tr>
                      <Th>Saat</Th>
                      <Th>Durum</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {windows.length === 0 && <EmptyRow cols={2}>Bu gün için teslimat aralığı tanımlı değil.</EmptyRow>}
                    {windows.map((w) => {
                      const open = branch ? isBranchOpenAt(branch, wd, w.startTime) : false;
                      return (
                        <Row key={w.id}>
                          <Td className="font-medium">{slotLabel(w)}</Td>
                          <Td><Badge strong={!open}>{open ? "Açık" : "Çalışma saati dışında"}</Badge></Td>
                        </Row>
                      );
                    })}
                  </tbody>
                </Table>
              </TableWrap>
            </Panel>
          );
        })}
      </div>
    </>
  );
}

/* -------------------------------------------------------------------------- */


function BranchesSection({ date }: { date: string }) {
  // Reachable only for SUPER_ADMIN — see the section-access guard in AdminPage above.
  const branches = listBranches();
  const wd = new Date(`${date}T12:00:00`).getDay() as Weekday;

  return (
    <>
      <PageIntro>Tüm şubeler.</PageIntro>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {branches.map((b) => {
          const h = b.openingHours[wd];
          return (
            <div key={b.id} className="rounded-lg border border-neutral-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-[14px] font-semibold">{b.name.replace("Funda 1959 ", "")}</h3>
                <Badge strong={b.active}>{b.active ? "Aktif" : "Pasif"}</Badge>
              </div>
              <dl className="mt-3 space-y-1.5 text-[12.5px] text-neutral-600">
                <div className="flex justify-between">
                  <dt>Adrese teslim</dt>
                  <dd className="font-medium text-neutral-900">{b.deliveryEnabled ? "Açık" : "Kapalı"}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Mağazadan teslim</dt>
                  <dd className="font-medium text-neutral-900">{b.pickupEnabled ? "Açık" : "Kapalı"}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Bugün</dt>
                  <dd className="font-medium text-neutral-900">{h ? `${h.open}–${h.close}` : "Kapalı"}</dd>
                </div>
              </dl>
              <p className="mt-3 border-t border-neutral-100 pt-2 text-[11.5px] text-neutral-400">{b.address}</p>
            </div>
          );
        })}
      </div>
    </>
  );
}

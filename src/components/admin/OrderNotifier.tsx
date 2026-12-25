"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { AdminUser } from "@/lib/admin/access";
import { scheduleChime } from "@/lib/admin/chime";

/**
 * New-order notifications for the admin panel: a soft chime, an on-screen
 * notice with the order number and branch, and the pending count on
 * "Siparişler". The orders come from /api/admin/orders/notifications (the
 * session's own branch, or every branch for Merkez) — polled, no reload.
 *
 *  - One tab per browser polls and plays the sound (Web Locks); the other
 *    tabs get the count and the notices over a BroadcastChannel.
 *  - Orders already announced are remembered in this browser, so a reload
 *    never announces them again; orders already waiting when notifications
 *    first start here are counted but not chimed.
 *  - Until an order is confirmed or cancelled the chime repeats after the
 *    chosen interval, the chosen number of times; it stops when the order
 *    leaves "Yeni".
 *  - Works only while the panel is open in a tab: nothing plays when the
 *    browser is closed (the settings say so).
 */

export type PendingOrder = {
  orderNumber: string;
  branchId: string | null;
  branchName: string;
  fulfillmentType: "delivery" | "pickup";
  deliveryDate: string;
  deliverySlot: string;
  total: number;
  createdAt: string;
};

export type NotifySettings = { enabled: boolean; volume: number; intervalSec: number; repeats: number };
const DEFAULT_SETTINGS: NotifySettings = { enabled: true, volume: 0.7, intervalSec: 30, repeats: 3 };
export const INTERVAL_OPTIONS = [15, 30, 45, 60, 120, 300];
export const REPEAT_OPTIONS = [0, 1, 2, 3, 5, 10];

/** how often the polling tab asks (a hidden tab may be slowed down by the browser) */
const POLL_MS = 15_000;

type Known = Record<string, { firstSeen: number; reminders: number; lastChime: number; baseline: boolean }>;
type Stored = { initialized: boolean; known: Known };

type Toast = { id: string; order: PendingOrder };

type Ctx = {
  pending: number | null;
  orders: PendingOrder[];
  settings: NotifySettings;
  setSettings: (s: NotifySettings) => void;
  audioReady: boolean;
  unlockAudio: () => Promise<boolean>;
  testSound: () => Promise<boolean>;
  /** this tab polls and plays the sound */
  leader: boolean;
  error: string | null;
};

const NotifierContext = createContext<Ctx | null>(null);

export function usePendingOrders(): Ctx | null {
  return useContext(NotifierContext);
}

const keyFor = (user: AdminUser) => `funda-admin-notify:${user.role}:${user.name}`;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? { ...fallback, ...(JSON.parse(raw) as T) } : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode / full storage: notifications still work for this page */
  }
}

const money = (n: number) => `${n.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} TL`;

export function OrderNotifierProvider({ user, children }: { user: AdminUser; children: React.ReactNode }) {
  const router = useRouter();
  const params = useSearchParams();
  const section = params.get("section") ?? "overview";
  const base = keyFor(user);

  const [pending, setPending] = useState<number | null>(null);
  const [orders, setOrders] = useState<PendingOrder[]>([]);
  const [settings, setSettingsState] = useState<NotifySettings>(DEFAULT_SETTINGS);
  const [audioReady, setAudioReady] = useState(false);
  const [leader, setLeader] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const audio = useRef<AudioContext | null>(null);
  const settingsRef = useRef(settings);
  const channel = useRef<BroadcastChannel | null>(null);
  const sectionRef = useRef(section);
  useEffect(() => {
    sectionRef.current = section;
  }, [section]);

  // settings from this browser
  useEffect(() => {
    const s = readJson<NotifySettings>(`${base}:settings`, DEFAULT_SETTINGS);
    settingsRef.current = s;
    // localStorage exists only in the browser: read after hydration (the server renders the defaults)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSettingsState(s);
  }, [base]);

  const setSettings = useCallback(
    (s: NotifySettings) => {
      settingsRef.current = s;
      setSettingsState(s);
      writeJson(`${base}:settings`, s);
      channel.current?.postMessage({ type: "settings", settings: s });
    },
    [base],
  );

  /* ------------------------------ sound ------------------------------ */

  const ensureAudio = useCallback((): AudioContext | null => {
    if (audio.current) return audio.current;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    audio.current = new AC();
    audio.current.onstatechange = () => setAudioReady(audio.current?.state === "running");
    return audio.current;
  }, []);

  const unlockAudio = useCallback(async () => {
    const ctx = ensureAudio();
    if (!ctx) return false;
    try {
      await ctx.resume();
    } catch {
      /* still locked */
    }
    const ok = ctx.state === "running";
    setAudioReady(ok);
    return ok;
  }, [ensureAudio]);

  // the browser lets sound start only after the person interacts with the page: the first click / key unlocks it
  useEffect(() => {
    const once = () => void unlockAudio();
    window.addEventListener("pointerdown", once, { once: true });
    window.addEventListener("keydown", once, { once: true });
    return () => {
      window.removeEventListener("pointerdown", once);
      window.removeEventListener("keydown", once);
    };
  }, [unlockAudio]);

  const chime = useCallback((): boolean => {
    const ctx = audio.current;
    if (!ctx || ctx.state !== "running") return false;
    // a second tab without Web Locks: never two chimes within a moment
    const last = Number(window.localStorage.getItem(`${base}:last-chime`) ?? 0);
    if (Date.now() - last < 2500) return true;
    window.localStorage.setItem(`${base}:last-chime`, String(Date.now()));
    scheduleChime(ctx, settingsRef.current.volume);
    return true;
  }, [base]);

  const testSound = useCallback(async () => {
    const ok = await unlockAudio();
    if (ok && audio.current) scheduleChime(audio.current, settingsRef.current.volume);
    return ok;
  }, [unlockAudio]);

  /* ------------------------------ notices ------------------------------ */

  const showToasts = useCallback((list: PendingOrder[]) => {
    if (list.length === 0) return;
    setToasts((cur) => [...list.map((order) => ({ id: `${order.orderNumber}-${Date.now()}`, order })), ...cur].slice(0, 4));
  }, []);

  useEffect(() => {
    if (toasts.length === 0) return;
    const t = window.setTimeout(() => setToasts((cur) => cur.slice(0, -1)), 20_000);
    return () => window.clearTimeout(t);
  }, [toasts]);

  /* ------------------------------ polling ------------------------------ */

  const apply = useCallback(
    (list: PendingOrder[], count: number) => {
      setOrders(list);
      setPending(count);
    },
    [],
  );

  const poll = useCallback(async () => {
    type Answer = { ok?: boolean; pending?: number; orders?: PendingOrder[]; error?: string } | null;
    let data: Answer;
    try {
      const res = await fetch("/api/admin/orders/notifications", { cache: "no-store" });
      data = (await res.json().catch(() => null)) as Answer;
      if (res.status === 401) {
        setError("Oturum kapandı; bildirimler durdu.");
        return false;
      }
      if (!res.ok || !data?.ok || !data.orders) {
        setError(data?.error ?? "Siparişler okunamadı; tekrar denenecek.");
        return true;
      }
    } catch {
      setError("Bağlantı yok; tekrar denenecek.");
      return true;
    }
    setError(null);

    const list = data.orders;
    const now = Date.now();
    const s = settingsRef.current;
    const stored = readJson<Stored>(`${base}:orders`, { initialized: false, known: {} });
    const firstRun = !stored.initialized;
    const live = new Set(list.map((o) => o.orderNumber));
    const known: Known = {};
    for (const [n, k] of Object.entries(stored.known)) if (live.has(n)) known[n] = k; // confirmed / cancelled: forgotten, reminders stop
    const fresh: PendingOrder[] = [];
    for (const o of list) {
      if (known[o.orderNumber]) continue;
      known[o.orderNumber] = { firstSeen: now, reminders: 0, lastChime: now, baseline: firstRun };
      if (!firstRun) fresh.push(o);
    }

    let ring = false;
    if (fresh.length > 0) ring = true;
    else if (s.repeats > 0) {
      for (const k of Object.values(known)) {
        if (!k.baseline && k.reminders < s.repeats && now - k.lastChime >= s.intervalSec * 1000) ring = true;
      }
    }
    if (ring && s.enabled) {
      chime();
      for (const k of Object.values(known)) {
        if (k.baseline) continue;
        if (k.firstSeen === now) continue; // the first chime of a new order
        if (k.reminders < s.repeats && now - k.lastChime >= s.intervalSec * 1000) {
          k.reminders += 1;
          k.lastChime = now;
        }
      }
    }
    writeJson(`${base}:orders`, { initialized: true, known } satisfies Stored);

    const count = data.pending ?? list.length;
    apply(list, count);
    showToasts(fresh);
    channel.current?.postMessage({ type: "state", orders: list, pending: count, fresh });
    // the list on screen follows without a reload
    if (fresh.length > 0 && (sectionRef.current === "orders" || sectionRef.current === "overview")) router.refresh();
    return true;
  }, [apply, base, chime, router, showToasts]);

  // one tab polls (the lock holder); the others listen
  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    let release: (() => void) | undefined;
    const bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(base) : null;
    channel.current = bc;
    const leaderRef = { current: false };

    const loop = async () => {
      if (stopped) return;
      const goOn = await poll();
      if (!stopped && goOn) timer = window.setTimeout(loop, POLL_MS);
    };
    const refreshNow = () => {
      if (!leaderRef.current) {
        bc?.postMessage({ type: "refresh" });
        return;
      }
      window.clearTimeout(timer);
      void loop();
    };

    if (bc) {
      bc.onmessage = (e: MessageEvent) => {
        const m = e.data as { type: string; orders?: PendingOrder[]; pending?: number; fresh?: PendingOrder[]; settings?: NotifySettings };
        if (m.type === "state" && m.orders) {
          apply(m.orders, m.pending ?? m.orders.length);
          showToasts(m.fresh ?? []);
        } else if (m.type === "refresh" && leaderRef.current) refreshNow();
        else if (m.type === "settings" && m.settings) {
          settingsRef.current = m.settings;
          setSettingsState(m.settings);
        }
      };
    }

    const become = () => {
      leaderRef.current = true;
      setLeader(true);
      void loop();
    };

    if (navigator.locks?.request) {
      void navigator.locks
        .request(`${base}:leader`, () => {
          if (stopped) return;
          become();
          return new Promise<void>((resolve) => {
            release = resolve;
          });
        })
        .catch(() => undefined);
      // until this tab holds the lock, ask the holder for the current state
      bc?.postMessage({ type: "refresh" });
    } else {
      become(); // no Web Locks: every tab polls; the chime is still never doubled (see chime)
    }

    window.addEventListener("funda:orders-changed", refreshNow);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener("funda:orders-changed", refreshNow);
      release?.();
      bc?.close();
      channel.current = null;
    };
  }, [apply, base, poll, showToasts]);

  // the tab title shows the waiting orders (useful when the panel is in the background)
  useEffect(() => {
    const clean = document.title.replace(/^\(\d+\)\s/, "");
    document.title = pending ? `(${pending}) ${clean}` : clean;
  }, [pending]);

  const value = useMemo<Ctx>(
    () => ({ pending, orders, settings, setSettings, audioReady, unlockAudio, testSound, leader, error }),
    [pending, orders, settings, setSettings, audioReady, unlockAudio, testSound, leader, error],
  );

  return (
    <NotifierContext.Provider value={value}>
      {children}
      {/* above the bottom bar of an open form (a dialog, the product screens), so a new order never covers its "Kaydet" */}
      <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2 [body:has([aria-modal=true],[data-save-bar])_&]:bottom-20">
        {settings.enabled && !audioReady && pending !== null && (
          <div className="pointer-events-auto rounded-lg border border-neutral-900 bg-white p-3 shadow-lg">
            <p className="text-[12.5px] text-neutral-800">Tarayıcı, sayfaya bir kez tıklanmadan ses çalmaya izin vermiyor.</p>
            <button
              type="button"
              onClick={() => void unlockAudio()}
              className="mt-2 rounded-md bg-neutral-900 px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-neutral-700"
            >
              Bildirim sesini etkinleştir
            </button>
          </div>
        )}
        {toasts.map((t) => (
          <div key={t.id} role="status" className="pointer-events-auto rounded-lg border border-neutral-200 bg-white p-3 shadow-lg">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-neutral-500">Yeni sipariş</p>
                <p className="mt-0.5 text-[14px] font-semibold tabular-nums text-neutral-900">{t.order.orderNumber}</p>
                <p className="text-[12.5px] text-neutral-700">
                  {t.order.branchName} · {t.order.fulfillmentType === "pickup" ? "Gel-al" : "Teslimat"} · {money(t.order.total)}
                </p>
                <p className="text-[12px] text-neutral-500">
                  {t.order.deliveryDate} · {t.order.deliverySlot}
                </p>
              </div>
              <button
                type="button"
                aria-label="Bildirimi kapat"
                onClick={() => setToasts((cur) => cur.filter((x) => x.id !== t.id))}
                className="-mr-1 -mt-1 rounded p-1 text-neutral-400 hover:text-neutral-900"
              >
                ×
              </button>
            </div>
            <Link
              href="/admin?section=orders"
              onClick={() => setToasts((cur) => cur.filter((x) => x.id !== t.id))}
              className="mt-2 inline-block text-[12.5px] font-semibold text-neutral-900 underline underline-offset-2"
            >
              Siparişlere git
            </Link>
          </div>
        ))}
      </div>
    </NotifierContext.Provider>
  );
}

/** The bell in the top bar: the waiting count and the sound settings. */
export function NotificationBell() {
  const n = usePendingOrders();
  const [open, setOpen] = useState(false);
  const [tested, setTested] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!n) return null;
  const s = n.settings;
  const set = (patch: Partial<NotifySettings>) => n.setSettings({ ...s, ...patch });

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Sipariş bildirimleri${n.pending ? `, ${n.pending} onay bekleyen sipariş` : ""}`}
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-8 w-8 items-center justify-center rounded-md border border-neutral-300 bg-white text-neutral-700 hover:border-neutral-500"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" />
          <path d="M10.3 20a1.94 1.94 0 0 0 3.4 0" />
          {!s.enabled && <path d="M3 3l18 18" />}
        </svg>
        {Boolean(n.pending) && (
          <span className="absolute -right-1.5 -top-1.5 min-w-[18px] rounded-full bg-neutral-900 px-1 text-center text-[10.5px] font-semibold leading-[18px] text-white tabular-nums">
            {n.pending}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-10 z-30 w-[300px] rounded-lg border border-neutral-200 bg-white p-4 text-[12.5px] text-neutral-800 shadow-xl">
          <p className="text-[13.5px] font-semibold text-neutral-900">Sipariş bildirimleri</p>
          <p className="mt-0.5 text-neutral-500">{n.pending === null ? "Kontrol ediliyor…" : n.pending ? `${n.pending} sipariş onay bekliyor.` : "Onay bekleyen sipariş yok."}</p>

          <label className="mt-3 flex items-center justify-between gap-3">
            <span className="font-medium">Sesli bildirim</span>
            <input type="checkbox" checked={s.enabled} onChange={(e) => set({ enabled: e.target.checked })} className="h-4 w-4" />
          </label>
          <label className="mt-3 block">
            <span className="flex justify-between font-medium">
              Ses seviyesi <span className="tabular-nums text-neutral-500">%{Math.round(s.volume * 100)}</span>
            </span>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={s.volume}
              disabled={!s.enabled}
              onChange={(e) => set({ volume: Number(e.target.value) })}
              className="mt-1 w-full accent-neutral-900"
            />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="block">
              <span className="font-medium">Tekrar aralığı</span>
              <select
                value={s.intervalSec}
                disabled={!s.enabled}
                onChange={(e) => set({ intervalSec: Number(e.target.value) })}
                className="mt-1 h-8 w-full rounded border border-neutral-300 bg-white px-1.5"
              >
                {INTERVAL_OPTIONS.map((v) => (
                  <option key={v} value={v}>{v < 60 ? `${v} saniye` : `${v / 60} dakika`}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="font-medium">Tekrar sayısı</span>
              <select
                value={s.repeats}
                disabled={!s.enabled}
                onChange={(e) => set({ repeats: Number(e.target.value) })}
                className="mt-1 h-8 w-full rounded border border-neutral-300 bg-white px-1.5"
              >
                {REPEAT_OPTIONS.map((v) => (
                  <option key={v} value={v}>{v === 0 ? "Tekrar yok" : `${v} kez`}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => setTested((await n.testSound()) ? "Ses çalındı." : "Ses çalınamadı; tarayıcı izin vermedi.")}
              className="rounded-md border border-neutral-300 px-2.5 py-1 font-semibold hover:bg-neutral-50"
            >
              Sesi test et
            </button>
            {!n.audioReady && (
              <button type="button" onClick={() => void n.unlockAudio()} className="rounded-md bg-neutral-900 px-2.5 py-1 font-semibold text-white hover:bg-neutral-700">
                Bildirim sesini etkinleştir
              </button>
            )}
          </div>
          {tested && <p className="mt-1 text-[12px] text-neutral-500">{tested}</p>}
          {n.error && <p className="mt-2 text-[12px] font-medium text-neutral-900">{n.error}</p>}
          <p className="mt-3 border-t border-neutral-100 pt-2 text-[11.5px] leading-relaxed text-neutral-500">
            Yeni sipariş gelince bir kez çalar; onaylanana veya iptal edilene kadar seçilen aralıkla seçilen sayıda tekrar eder.
            Ayarlar bu tarayıcıda saklanır. {n.leader ? "Ses bu sekmeden çalar." : "Ses, panelin açık olduğu diğer sekmeden çalar."} Bildirimler
            yalnızca panel bir sekmede açıkken çalışır; tarayıcı kapalıyken ses veya bildirim gelmez. Arka plandaki sekmeyi tarayıcı
            yavaşlatabilir.
          </p>
        </div>
      )}
    </div>
  );
}

#!/usr/bin/env node
/**
 * Site-wide horizontal overflow check (2026-12, responsive brief).
 *
 * Every customer page, at phone / tablet / desktop widths (and the CSS widths
 * that browser zoom 80–150 % gives on 1280 / 1440 / 1920 screens): the page
 * itself must never scroll sideways —
 *   document.documentElement.scrollWidth <= clientWidth + 1.
 * Rows that scroll on purpose (carousels with overflow-x: auto) may scroll
 * inside themselves; they are clipped and never count.
 * On a failure it prints the outermost elements sticking out, their classes
 * and by how much, and exits with 1.
 *
 *   npm run test:overflow                     # http://localhost:3000, all widths
 *   npm run test:overflow -- https://…        # another address (e.g. the Preview)
 *   OVERFLOW_WIDTHS=375,1440 npm run test:overflow
 *
 * Needs a browser once: npx playwright install chromium
 * Read-only: it never places an order; the cart lives in localStorage.
 */
import { chromium } from "playwright";

const BASE = (process.argv[2] || process.env.OVERFLOW_BASE || "http://localhost:3000").replace(/\/+$/, "");
const WIDTHS = (process.env.OVERFLOW_WIDTHS || "320,360,375,390,393,414,430,768,820,1024,1280,1366,1440,1536,1920,2560").split(",").map(Number);
// browser zoom on a desktop screen = a narrower CSS viewport (screen width / zoom)
const ZOOMS = process.env.OVERFLOW_ZOOM === "0" ? [] : [0.8, 0.9, 1.1, 1.25, 1.5];
const ZOOM_SCREENS = [1280, 1440, 1920];
const height = (w) => (w < 768 ? 800 : w < 1280 ? 1000 : Math.round(w * 0.5625));

function scan() {
  const de = document.documentElement;
  const cw = de.clientWidth;
  const over = de.scrollWidth - cw;
  const fixedUp = (el) => { for (let p = el; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).position === "fixed") return true; return false; };
  const clipped = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX)) return true; return false; };
  const out = [];
  if (over > 1) {
    for (const el of document.body.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (!r.width || (r.right <= cw + 1 && r.left >= -1) || clipped(el) || fixedUp(el)) continue;
      if (out.some((o) => o.el.contains(el))) continue;
      out.push({ el, element: el.tagName.toLowerCase() + (el.id ? `#${el.id}` : ""), classes: (el.getAttribute("class") || "").slice(0, 140), sticksOut: Math.round(Math.max(r.right - cw, -r.left)) });
    }
  }
  return { over, culprits: out.slice(0, 6).map((o) => ({ element: o.element, classes: o.classes, sticksOut: o.sticksOut })) };
}

const browser = await chromium.launch();

// one real cart line, added through the product page like a customer would
// (the first few products are tried: one may be sold out or need a choice the script doesn't make)
async function seedCart() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "tr-TR", timezoneId: "Europe/Istanbul" });
  const p = await ctx.newPage();
  let last = "";
  try {
    await p.goto(`${BASE}/lezzetlerimiz`, { waitUntil: "load" });
    const hrefs = [...new Set(await p.locator('a[href^="/urunler/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href"))))].slice(0, 6);
    for (const href of hrefs) {
      try {
        await p.goto(BASE + href, { waitUntil: "load" });
        await p.locator("button:visible", { hasText: "Tümünü Reddet" }).first().click({ timeout: 2000 }).catch(() => {});
        await p.getByRole("button", { name: "Mağazadan Teslim" }).first().click({ timeout: 8000 });
        await p.locator('[aria-label="Teslim alınacak mağaza"] button').first().click({ timeout: 8000 });
        // a product with sizes: the first size (the add button reads "Boyut Seçin" until one is chosen)
        const size = p.locator("main button:visible, main [role='radio']:visible").filter({ hasText: /Kişilik|\d\s?(g|kg)\b|Adet\b|Porsiyon|Kutu/ }).first();
        if (await size.count()) await size.click({ timeout: 3000 }).catch(() => {});
        await p.locator('[aria-labelledby="delivery-day-label"] [role="radio"]:not([disabled])').nth(1).click({ timeout: 8000 });
        const slot = p.locator('[role="radiogroup"][aria-labelledby="delivery-slot-label"] [role="radio"]:not([disabled])').first();
        await slot.waitFor({ timeout: 15000 });
        await slot.click();
        await p.locator("button:visible", { hasText: /^Sepete Ekle$/ }).first().click({ timeout: 8000 });
        await p.waitForTimeout(2500);
        const state = await p.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])));
        const line = JSON.parse(state["funda-cart"] || "[]")[0] ?? null;
        if (line) return { state, line, href };
        last = `${href}: sepete eklenmedi`;
      } catch (e) {
        last = `${href}: ${e.message.split("\n")[0]}`;
      }
    }
  } catch (e) {
    last = e.message.split("\n")[0];
  } finally {
    await ctx.close();
  }
  console.warn("! sepet hazırlanamadı, sepet sayfaları boş sepetle denenecek:", last);
  return { state: {}, line: null, href: "/lezzetlerimiz" };
}

/** evaluate, once more after the page settles if it navigated meanwhile (redirects, dev rebuilds) */
async function settledEval(p, fn, arg) {
  for (let i = 0; ; i++) {
    try {
      return await p.evaluate(fn, arg);
    } catch (e) {
      if (i >= 2 || !/context was destroyed|navigat/i.test(e.message)) throw e;
      await p.waitForLoadState("load").catch(() => {});
      await p.waitForTimeout(800);
    }
  }
}

const seed = await seedCart();
const LONG = "Antep Fıstıklı Çikolatalı Özel Doğum Günü Pastası Ekstra Uzun Ürün Adı Denemesi";
const many = seed.line
  ? Array.from({ length: 7 }, (_, i) => ({
      ...seed.line,
      id: `overflow-${i}`,
      productName: i === 1 ? LONG : seed.line.productName,
      image: i === 2 ? "" : seed.line.image,
      customization: { ...seed.line.customization, note: i === 3 ? "Lütfen kapıyı çalmadan önce arayın; apartman girişi arka sokaktadır. ".repeat(3) : seed.line.customization?.note },
    }))
  : [];
const CARTS = { empty: [], one: seed.line ? [seed.line] : [], many };

const PAGES = [
  ["/", "empty"], ["/lezzetlerimiz", "empty"], ["/lezzetlerimiz/kuru-pastalar", "empty"], [seed.href, "one"], ["/hizli-siparis", "one"],
  ["/arama?q=pasta", "empty"], ["/sepet", "empty"], ["/sepet", "one"], ["/sepet", "many"], ["/checkout", "one"], ["/checkout", "many"],
  ["/siparis-takip", "empty"], ["/siparis-basarili?order=GOP-12345", "empty"], ["/giris", "empty"], ["/uye-ol", "empty"], ["/sifremi-unuttum", "empty"],
  ["/hediyelikler", "empty"], ["/ozel-gun", "empty"], ["/iletisim", "empty"], ["/subeler", "empty"], ["/hikayemiz", "empty"], ["/yasal/kvkk-aydinlatma-metni", "empty"],
  // open states
  ["/", "empty", "cookie"], ["/", "empty", "menu"], ["/", "empty", "mega"], [seed.href, "many", "minicart"],
];

const runs = [...WIDTHS.map((w) => ({ w, label: `${w}px` })), ...ZOOM_SCREENS.flatMap((s) => ZOOMS.map((z) => ({ w: Math.round(s / z), label: `${s}px @%${Math.round(z * 100)}` })))];
const failures = [];
let checked = 0;
for (const { w, label } of runs) {
  const ctx = await browser.newContext({ viewport: { width: w, height: height(w) }, locale: "tr-TR", timezoneId: "Europe/Istanbul", isMobile: w < 768, hasTouch: w < 1024 });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/iletisim`, { waitUntil: "domcontentloaded" });
  for (const [path, cart, open] of PAGES) {
    await p.waitForLoadState("load").catch(() => {});
    await settledEval(p, ({ state, cart, cookie }) => {
      for (const [k, v] of Object.entries(state)) localStorage.setItem(k, v);
      localStorage.setItem("funda-cart", JSON.stringify(cart));
      if (cookie) for (const k of Object.keys(localStorage)) if (/cookie|cerez|consent/i.test(k)) localStorage.removeItem(k);
    }, { state: seed.state, cart: CARTS[cart], cookie: open === "cookie" });
    try {
      await p.goto(BASE + path, { waitUntil: "load", timeout: 60000 });
    } catch {
      failures.push({ label, path, error: "sayfa yüklenemedi" });
      continue;
    }
    await p.waitForTimeout(900);
    if (open !== "cookie") await p.locator("button:visible", { hasText: "Tümünü Reddet" }).first().click({ timeout: 600 }).catch(() => {});
    if (open === "menu") await p.locator('header button[aria-label*="enü"]:visible').first().click({ timeout: 2500 }).catch(() => {});
    if (open === "mega") await p.getByRole("button", { name: /Ürünler menüsünü aç/ }).click({ timeout: 2500 }).catch(() => {});
    if (open === "minicart") await p.locator('header a[href="/sepet"]:visible').first().click({ timeout: 2500 }).catch(() => {});
    if (open) await p.waitForTimeout(600);
    // a page that reloads itself (dev server rebuild, redirect) is measured once more after it settles
    const r = await settledEval(p, scan);
    checked++;
    if (r.over > 1) failures.push({ label, path, cart, open: open ?? null, overflowPx: r.over, culprits: r.culprits });
  }
  await ctx.close();
  process.stdout.write(".");
}
await browser.close();

console.log(`\n${checked} sayfa/genişlik denetlendi (${runs.length} genişlik × ${PAGES.length} durum), ${failures.length} sorun.`);
for (const f of failures) console.log(JSON.stringify(f));
process.exit(failures.length ? 1 : 0);

import { JSDOM } from "jsdom";
/* آزمون مرورگر واقعی (Chrome) روی ساخت تولیدی: ریسپانسیو، RTL، کیبورد/فوکوس، حالت‌ها، دسترسی (axe). */
import { spawn } from "node:child_process";
import { readFileSync, readdirSync, statSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import puppeteer, { type Page } from "puppeteer-core";
import { freshDb } from "../../tests/helpers.js";
import { up } from "../../src/db/migrate.js";
import { expireStaleOrders } from "../../src/orders/service.js";
import { seedDev, seedCatalog, seedContent, SEED_MOBILES as SM } from "../../src/dev/seed.js";

const PORT = 3199, BASE = `http://127.0.0.1:${PORT}`;
const WIDTHS = [360, 390, 768, 1024, 1440];
const SHOP = ["/", "/category", "/category?cat=sofa", "/p/sofa-nava", "/p/armchair-roza", "/p/dining-riva", "/p/drawer-nava", "/s/arman", "/s/own", "/blog", "/blog/category?topic=buying", "/blog/sofa-guide", "/author", "/search?q=%D9%85%DB%8C%D8%B2", "/compare", "/cart", "/checkout", "/pay/sandbox", "/order", "/login", "/account", "/about", "/faq"];
const BACK = ["/admin", "/panel", "/admin/products", "/panel/products", "/admin/products/new", "/admin/products/edit?id=sofa-nava", "/panel/products/new", "/panel/products/edit?id=sofa-nava", "/admin/products/categories", "/admin/products/tags", "/admin/products/attributes", "/admin/orders", "/admin/orders/detail?id=S-1002", "/panel/orders", "/panel/orders/detail?id=S-1001", "/admin/sellers", "/admin/sellers/detail?id=arman", "/admin/customers", "/admin/customers/detail", "/admin/users", "/admin/users/roles", "/admin/posts", "/admin/pages", "/admin/posts/new", "/admin/posts/edit", "/admin/pages/new", "/admin/pages/edit", "/admin/media", "/admin/comments", "/admin/coupons", "/admin/finance/ledger", "/admin/finance/ledger/detail", "/admin/finance/settlements", "/admin/finance/settlements/detail", "/admin/reports", "/admin/seo", "/admin/seo/general", "/admin/seo/appearance", "/admin/seo/social", "/admin/seo/sitemap", "/admin/seo/robots", "/admin/seo/redirects", "/admin/seo/404", "/admin/seo/bulk", "/admin/appearance/customize", "/admin/appearance/menus", "/admin/settings", "/admin/settings/general", "/admin/settings/reading", "/admin/settings/writing", "/admin/settings/discussion", "/admin/settings/media", "/admin/settings/permalinks", "/admin/modules", "/admin/audit", "/admin/readiness", "/admin/tools/health", "/admin/tools/import-export", "/panel/inventory", "/panel/finance", "/panel/settlements", "/panel/profile", "/panel/settings", "/panel/messages", "/panel/subscription"];
const ROUTES = [...SHOP, ...BACK];
const SWEEP = process.env.E2E_FAST ? [] : ROUTES; /* E2E_FAST=1: فقط برای تکرار سریع هنگام توسعه؛ گزارش نهایی همیشه کامل اجرا می‌شود */
const isBack = (r: string) => r.startsWith("/admin") || r.startsWith("/panel");
const results: { name: string; ok: boolean; detail?: string }[] = [];
const check = (name: string, ok: boolean, detail = "") => { results.push({ name, ok, detail }); if (!ok) console.log("✗", name, detail); };

async function overflowReport(page: Page) {
  return page.evaluate(() => {
    const vw = window.innerWidth; const bad: string[] = [];
    const scrollsX = (el: Element | null) => { for (; el; el = el.parentElement) { const o = getComputedStyle(el).overflowX; if (o === "auto" || o === "scroll") return true; } return false; };
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect(); if (r.width === 0) continue;
      let fx = false; for (let a: Element | null = el; a; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.position === "fixed" || cs.visibility === "hidden") { fx = true; break; } }
      if (fx) continue; /* عناصر داخل نوار/منوی ثابت یا پنهان اسکرول افقی نمی‌سازند */
      if ((r.right > vw + 1 || r.left < -1) && !scrollsX(el.parentElement) && getComputedStyle(el).position !== "fixed" && !el.closest("dialog:not([open])")) bad.push(`${el.tagName}.${(el as HTMLElement).className}`);
    }
    return { sw: document.documentElement.scrollWidth, vw, bad: bad.slice(0, 5) };
  });
}
const axeSrc = readFileSync(join(process.cwd(), "node_modules/axe-core/axe.min.js"), "utf8");
const bestPractice: string[] = [];
async function axe(page: Page, tags: string[] = ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"]) {
  await page.evaluate(axeSrc);
  return page.evaluate(async (tags) => {
    // @ts-expect-error axe injected
    const r = await window.axe.run(document, { runOnly: tags });
    return r.violations.map((v: any) => `${v.id}(${v.impact}) x${v.nodes.length}: ${v.nodes[0]?.target}`);
  }, tags);
}
const active = (page: Page) => page.evaluate(() => { const a = document.activeElement as HTMLElement | null; return { tag: a?.tagName, id: a?.id, text: a?.textContent?.trim().slice(0, 20), inDialog: !!a?.closest("dialog[open]"), outside: !!a && a !== document.body && !a.closest("dialog[open]") }; });

async function keyboardDialog(page: Page, opener: string, name: string) {
  await page.focus(opener);
  const before = await page.evaluate(() => document.activeElement?.textContent?.trim());
  await page.keyboard.press("Enter");
  await new Promise((r) => setTimeout(r, 200));
  const open = await page.evaluate(() => !!document.querySelector("dialog[open]"));
  check(`${name}: باز می‌شود`, open);
  let allIn = true;
  for (let i = 0; i < 12; i++) { await page.keyboard.press("Tab"); if ((await active(page)).outside) allIn = false; /* body = رابط مرورگر؛ مجاز. عنصر صفحه = نشت فوکوس */ }
  check(`${name}: فوکوس به عنصر بیرونِ دیالوگ نشت نمی‌کند (۱۲ Tab)`, allIn);
  await page.keyboard.press("Escape"); await new Promise((r) => setTimeout(r, 200));
  const closed = await page.evaluate(() => !document.querySelector("dialog[open]"));
  check(`${name}: Esc می‌بندد`, closed);
  const after = await page.evaluate(() => document.activeElement?.textContent?.trim());
  check(`${name}: فوکوس به دکمهٔ بازکننده برمی‌گردد`, after === before, `${before} → ${after}`);
}

const API_PORT = 4000;
/** ورود واقعی از مسیر همان Next (rewrite → API)؛ کوکی نشست برمی‌گرداند. */
async function loginCookie(mobile: string): Promise<string> {
  const h = { "content-type": "application/json", origin: BASE };
  await fetch(BASE + "/api/auth/otp/request", { method: "POST", headers: h, body: JSON.stringify({ mobile }) });
  const r = await fetch(BASE + "/api/auth/otp/verify", { method: "POST", headers: h, body: JSON.stringify({ mobile, code: "12345" }) });
  if (r.status !== 200) throw new Error("ورود e2e ناموفق: " + r.status + " " + (await r.text()));
  return (r.headers.get("set-cookie") ?? "").split(";")[0]!;
}

(async () => {
  // پایگاه داده و API واقعی برای e2e: پایگاه تازه، مهاجرت، دادهٔ نمونهٔ dev، سپس API و Next
  const db = await freshDb("e2e"); await up(db.pool, join(process.cwd(), "../db/migrations")); await seedDev(db.pool); await seedCatalog(db.pool); await seedContent(db.pool);
  const apiEnv = { ...process.env, DATABASE_URL: db.url, API_PORT: String(API_PORT), APP_ENV: "test", OTP_FIXED_CODE: "12345", OTP_RESEND_SECONDS: "0", OTP_MAX_PER_MOBILE: "1000", OTP_MAX_PER_IP: "10000", ALLOWED_ORIGINS: BASE, AUTH_SECRET: "e2e-".padEnd(40, "x") };
  const api = spawn("node_modules/.bin/tsx", ["src/api/server.ts"], { cwd: join(process.cwd(), ".."), env: apiEnv, stdio: "ignore" });
  const srv = spawn("node_modules/.bin/next", ["start", "-H", "127.0.0.1", "-p", String(PORT)], { stdio: "ignore", env: { ...process.env, API_PORT: String(API_PORT) } });
  const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-gpu"] });
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 500)); }
    const page = await browser.newPage(); const pageErrs: string[] = []; page.on("pageerror", (e) => pageErrs.push(String(e).slice(0, 200))); page.on("response", async (r) => { if (r.request().method() !== "GET" && r.url().includes("/api/panel/")) pageErrs.push(r.request().method() + " " + r.url().replace(BASE, "") + " → " + r.status() + " " + (await r.text().catch(() => "")).slice(0, 220)); }); await page.evaluateOnNewDocument("window.__name = (f) => f"); mkdirSync("e2e/out", { recursive: true });

    // نشست واقعی برای هر نقش؛ goto بر اساس مسیر کوکی درست (یا هیچ) می‌گذارد تا صفحه‌های عمومی بی‌ورود دیده شوند
    const sessions = { admin: await loginCookie(SM.admin), seller: await loginCookie(SM.armanOwner), customer: await loginCookie(SM.customer1) };
    let manualAuth = false;
    const gotoRaw = page.goto.bind(page);
    page.goto = (async (url: string, o?: Parameters<Page["goto"]>[1]) => {
      if (!manualAuth) {
        await page.deleteCookie(...(await page.cookies(BASE)));
        const path = url.replace(BASE, ""); const role = /^\/admin(\/|\?|$)/.test(path) ? "admin" : /^\/panel(\/|\?|$)/.test(path) ? "seller" : /^\/account/.test(path) ? "customer" : null;
        if (role) { const [name, value] = sessions[role].split("="); await page.setCookie({ name: name!, value: value!, url: BASE, httpOnly: true, sameSite: "Lax" }); }
      }
      return gotoRaw(url, o);
    }) as Page["goto"];

    // ۱) RTL، زبان و فونت بستهٔ طراحی (Noto Sans Arabic محلی)
    await page.setViewport({ width: 390, height: 800 }); await page.goto(BASE);
    const root = await page.evaluate(async () => { await document.fonts.ready; return ({ dir: document.documentElement.dir, lang: document.documentElement.lang, font: [...document.fonts].some((f) => f.family.includes("Khanehara") && f.status === "loaded"), fam: getComputedStyle(document.body).fontFamily.slice(0, 40) }); });
    check("RTL: dir=rtl و lang=fa", root.dir === "rtl" && root.lang === "fa", JSON.stringify(root));
    check("فونت محلی Khanehara (Noto Sans Arabic) بارگذاری می‌شود", !!root.font, JSON.stringify(root));

    // ۲) عدم اسکرول افقی در ۵ عرض × همهٔ مسیرها
    for (const w of WIDTHS) for (const route of SWEEP) {
      await page.setViewport({ width: w, height: 900 }); await page.goto(BASE + route, { waitUntil: "networkidle0" }); if (isBack(route)) await page.waitForSelector("body[data-ready=true]", { timeout: 8000 });
      const o = await overflowReport(page);
      check(`بدون سرریز افقی ${w}px ${route}`, o.sw <= o.vw && o.bad.length === 0, JSON.stringify(o));
    }
    // اسکرین‌شات‌ها (برای بازبینی چشمی)
    for (const [w, r, f] of [[390, "/", "home-390"], [1440, "/", "home-1440"], [390, "/category", "category-390"], [1440, "/p/sofa-nava", "product-1440"], [390, "/p/sofa-nava", "product-390"], [1440, "/panel/orders", "panel-1440"], [1440, "/admin", "admin-dash-1440"]] as const) {
      await page.setViewport({ width: w, height: 900 }); await page.goto(BASE + r, { waitUntil: "networkidle0" }); await page.screenshot({ path: `e2e/out/${f}.png`, fullPage: true });
    }

    // ۳) axe روی همهٔ مسیرها در ۳۹۰ و ۱۴۴۰
    for (const w of [390, 1440]) for (const route of SWEEP) {
      await page.setViewport({ width: w, height: 900 }); await page.goto(BASE + route, { waitUntil: "networkidle0" }); if (isBack(route)) await page.waitForSelector("body[data-ready=true]", { timeout: 8000 });
      const shop = SHOP.includes(route); /* صفحه‌های فروشگاه: درگاه WCAG A/AA؛ best-practice (مثل ترتیب عنوان/alt تکراری در کارت‌های ساخته‌شده با JS کیت) جدا گزارش می‌شود */
      const v = await axe(page, shop ? ["wcag2a", "wcag2aa", "wcag21aa"] : undefined); check(`axe ${w}px ${route}`, v.length === 0, v.join(" | "));
      if (shop && w === 1440) { const bp = (await axe(page, ["best-practice"])).filter((x: string) => !x.startsWith("region")); if (bp.length) bestPractice.push(`${route}: ${bp.join(" | ")}`); }
    }

    // ۴) هر صفحه: h1، بدون خطای JS/درخواست ناموفق، تصاویر کامل با ابعاد و alt
    for (const route of SHOP) {
      const bad: string[] = []; const onErr = (e: unknown) => { bad.push(String(e).slice(0, 80)); }; const onResp = (r: { status(): number; url(): string }) => { if (r.status() >= 400) bad.push(r.status() + " " + r.url()); };
      page.on("pageerror", onErr); page.on("response", onResp);
      await page.setViewport({ width: 1280, height: 900 }); await page.goto(BASE + route, { waitUntil: "networkidle0" });
      await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } scrollTo(0, 0); }); await new Promise((r) => setTimeout(r, 500));
      const d = await page.evaluate(() => ({ h1: document.querySelectorAll("h1").length, imgs: [...document.images].filter((i) => !i.closest("dialog:not([open])")).filter((i) => !i.getAttribute("width") || !i.getAttribute("height") || !i.hasAttribute("alt")).length, broken: [...document.images].filter((i) => !i.closest("dialog:not([open])") && i.complete && !i.naturalWidth).length }));
      page.off("pageerror", onErr); page.off("response", onResp);
      check(`صفحه ${route}: یک h1، تصاویر کامل، بدون خطا`, d.h1 === 1 && d.imgs === 0 && d.broken === 0 && bad.length === 0, JSON.stringify({ ...d, bad }));
    }

    // ۴.۵) هر صفحهٔ پنل: آماده‌شدن app.js، یک h1، تصویر سالم، بدون خطای JS/درخواست ناموفق
    for (const route of BACK) {
      const bad: string[] = []; const onErr = (e: unknown) => { bad.push(String(e).slice(0, 80)); }; const onResp = (r: { status(): number; url(): string }) => { if (r.status() >= 400) bad.push(r.status() + " " + r.url()); };
      page.on("pageerror", onErr); page.on("response", onResp);
      await page.setViewport({ width: 1280, height: 900 }); await page.goto(BASE + route, { waitUntil: "networkidle0" });
      let ready = true; try { await page.waitForSelector("body[data-ready=true]", { timeout: 8000 }); } catch { ready = false; }
      await new Promise((r) => setTimeout(r, 200));
      const d = await page.evaluate(() => ({ h1: document.querySelectorAll("h1").length, broken: [...document.images].filter((i) => !i.closest("dialog:not([open])") && i.loading !== "lazy" && (!i.complete || !i.naturalWidth)).length, skeleton: document.querySelectorAll(".skeleton").length }));
      page.off("pageerror", onErr); page.off("response", onResp);
      check(`پنل ${route}: آماده، یک h1، تصاویر سالم، بدون خطا`, ready && d.h1 === 1 && d.broken === 0 && d.skeleton === 0 && bad.length === 0, JSON.stringify({ ready, ...d, bad }));
    }

    // ۵) کیبورد/فوکوس: منوی موبایل، مگامنو و دیالوگ‌ها
    await page.setViewport({ width: 390, height: 800 });
    await page.goto(BASE + "/", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    await page.focus("#mobile-menu-toggle"); await page.keyboard.press("Enter"); await new Promise((r) => setTimeout(r, 250));
    check("منوی موبایل با Enter باز می‌شود", await page.evaluate(() => !document.querySelector<HTMLElement>("#mobile-drawer")!.hidden));
    await page.keyboard.press("Escape"); await new Promise((r) => setTimeout(r, 250));
    check("Esc منوی موبایل را می‌بندد و فوکوس برمی‌گردد", await page.evaluate(() => document.querySelector<HTMLElement>("#mobile-drawer")!.hidden && document.activeElement?.id === "mobile-menu-toggle"));
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(BASE + "/", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    await page.focus("[data-mega-trigger=products]"); await page.keyboard.press("Enter"); await new Promise((r) => setTimeout(r, 250));
    check("مگامنو با کیبورد باز می‌شود (aria-expanded)", await page.evaluate(() => document.querySelector("[data-mega-trigger=products]")?.getAttribute("aria-expanded") === "true" && !!!document.querySelector<HTMLElement>("#mega-menu")!.hidden));
    await page.keyboard.press("Escape"); await new Promise((r) => setTimeout(r, 250));
    check("Esc مگامنو را می‌بندد", await page.evaluate(() => !!document.querySelector<HTMLElement>("#mega-menu")!.hidden));
    await page.goto(BASE + "/", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    await page.evaluate(() => document.querySelector<HTMLElement>("[data-open=city-modal]")!.focus()); await page.keyboard.press("Enter"); await new Promise((r) => setTimeout(r, 250));
    check("دیالوگ انتخاب شهر باز می‌شود و فوکوس داخل آن است", await page.evaluate(() => !!document.querySelector("dialog[open]") && !!document.activeElement?.closest("dialog[open]")));
    await page.keyboard.press("Escape"); await new Promise((r) => setTimeout(r, 250));
    check("Esc دیالوگ را می‌بندد", await page.evaluate(() => !document.querySelector("dialog[open]")));

    // ۶) صفحهٔ محصول: گالری، رنگ، تعداد
    await page.setViewport({ width: 1280, height: 900 }); await page.goto(BASE + "/p/sofa-nava", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    const src1 = await page.evaluate(() => document.querySelector<HTMLImageElement>("#gallery-main-image")!.src);
    await page.click("[data-gallery]:nth-child(2)"); const src2 = await page.evaluate(() => document.querySelector<HTMLImageElement>("#gallery-main-image")!.src);
    check("بندانگشتی گالری تصویر اصلی را عوض می‌کند", src1 !== src2, `${src1} → ${src2}`);
    await page.click("[data-color-option]:nth-child(2)");
    check("انتخاب رنگ در برچسب انتخاب‌شده اثر می‌گذارد", await page.evaluate(() => document.querySelector("#selected-color")?.textContent === "بژ"));
    await page.click("[data-product-qty='1']"); check("افزایش تعداد", await page.evaluate(() => document.querySelector("#product-qty")?.textContent === "۲"));
    await page.goto(BASE + "/p/dining-riva", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    check("محصول ناموجود: دکمهٔ افزودن غیرفعال و برچسب «فعلاً ناموجود»", await page.evaluate(() => { const b = document.querySelector<HTMLButtonElement>("[data-add-current]")!; return b.disabled && b.textContent!.includes("ناموجود"); }));

    // ۷) فیلتر، جست‌وجو و حالت بدون نتیجه
    await page.goto(BASE + "/category", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    const all = await page.evaluate(() => document.querySelectorAll("#shop-grid .product-card").length);
    await page.evaluate(() => { const c = document.querySelector<HTMLInputElement>("[data-shop-filters] [name=category][value=sofa]")!; c.click(); });
    await new Promise((r) => setTimeout(r, 300));
    const some = await page.evaluate(() => document.querySelectorAll("#shop-grid .product-card").length);
    check("فیلتر دسته تعداد کارت‌ها را کم می‌کند", some > 0 && some < all, `${all} → ${some}`);
    await page.goto(BASE + "/search?q=zzzz", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    check("جست‌وجوی بدون نتیجه: حالت خالی با اقدام", await page.evaluate(() => !!document.querySelector(".empty-state a, .empty-state button")));

    // ۸) مقایسه و علاقه‌مندی
    await page.goto(BASE + "/category", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    await page.click('[data-compare="sofa-nava"]'); await new Promise((r) => setTimeout(r, 300)); await page.click('[data-compare="table-gardo"]'); await new Promise((r) => setTimeout(r, 300));
    await page.goto(BASE + "/compare", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    check("مقایسه: جدول با دست‌کم دو ستون محصول", await page.evaluate(() => document.querySelectorAll(".compare-table thead td").length >= 2));

    // ۹) جریان خرید با سبد/سفارش سروری: بخش «سبد و سفارش از رابط واقعی» در انتهای همین فایل (جایگزین جریان کوپن/درگاه نمونه)
    // ورود با OTP آزمایشی
    // ورود واقعی با سرور: کد غلط، کد درست، کوکی HttpOnly، خروج
    manualAuth = true; await page.deleteCookie(...(await page.cookies(BASE)));
    await page.evaluate(() => localStorage.clear()); await page.goto(BASE + "/login", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    check("صفحهٔ ورود کد ثابت را در متن نشان نمی‌دهد", !(await page.evaluate(() => document.body.innerText)).includes("۱۲۳۴۵"));
    await page.type("#auth-mobile", "09129991111"); await page.click("#auth-phone-form button[type=submit]"); await new Promise((r) => setTimeout(r, 600));
    check("ورود: پس از شماره مرحلهٔ کد نمایش داده می‌شود", await page.evaluate(() => !document.querySelector<HTMLElement>("#auth-stage-code")!.hidden));
    await page.type("#otp-code", "11111"); await page.click("#auth-verify-form button[type=submit]"); await new Promise((r) => setTimeout(r, 600));
    check("کد غلط: خطای سرور نمایش داده می‌شود و ورود انجام نمی‌شود", await page.evaluate(() => (document.querySelector("#otp-code-error")?.textContent ?? "").length > 3 && !!document.querySelector<HTMLElement>("#auth-stage-success")?.hidden));
    check("کد غلط: کوکی نشست ساخته نمی‌شود", !(await page.cookies(BASE)).some((c) => c.name === "kh_session"));
    await page.click("#otp-code", { clickCount: 3 }); await page.type("#otp-code", "12345"); await page.click("#auth-verify-form button[type=submit]"); await new Promise((r) => setTimeout(r, 700));
    check("کد درست: مرحلهٔ موفقیت نمایش داده می‌شود", await page.evaluate(() => !document.querySelector<HTMLElement>("#auth-stage-success")!.hidden));
    const ck = (await page.cookies(BASE)).find((c) => c.name === "kh_session");
    check("کوکی نشست HttpOnly و SameSite=Lax است", !!ck && !!ck.httpOnly && ck.sameSite === "Lax", JSON.stringify(ck && { httpOnly: ck.httpOnly, sameSite: ck.sameSite }));
    check("توکن نشست در localStorage/JS قابل دسترس نیست", await page.evaluate(() => !document.cookie.includes("kh_session") && !Object.keys(localStorage).some((k) => /session|token/i.test(k))));
    await page.goto(BASE + "/account", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 600));
    check("حساب من: شمارهٔ ورودی از نشست سرور نمایش داده می‌شود", (await page.evaluate(() => document.body.innerText)).includes("09129991111"));
    const sessionCookie = `${ck?.name}=${ck?.value}`;
    await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), page.click("[data-logout]")]); await new Promise((r) => setTimeout(r, 400));
    check("خروج: به صفحهٔ ورود می‌رود", new URL(page.url()).pathname === "/login");
    const afterOut = await (await fetch(BASE + "/api/auth/me", { headers: { cookie: sessionCookie } })).json() as { authenticated: boolean };
    check("خروج: توکن قبلی در سرور باطل شده است", afterOut.authenticated === false);
    manualAuth = false;

    // دروازهٔ صفحه‌ها (هدایت/۴۰۳ سمت سرور) — با ماتریس نقش
    const hit = (path: string, cookie?: string) => fetch(BASE + path, { redirect: "manual", headers: cookie ? { cookie } : {} });
    for (const p of ["/admin", "/admin/orders", "/panel", "/panel/orders", "/account"]) {
      const r = await hit(p); const loc = r.headers.get("location") ?? "";
      check(`بی‌ورود ${p} → هدایت به ورود با return`, [307, 308].includes(r.status) && loc.includes("/login") && loc.includes("return="), `${r.status} ${loc}`);
    }
    const expect = (name: string, status: number, got: number) => check(name, got === status, `${got} ≠ ${status}`);
    expect("مشتری /admin → ۴۰۳", 403, (await hit("/admin", sessions.customer)).status);
    expect("مشتری /panel → ۴۰۳", 403, (await hit("/panel", sessions.customer)).status);
    expect("فروشنده /admin → ۴۰۳", 403, (await hit("/admin/orders", sessions.seller)).status);
    expect("مدیر /panel → ۴۰۳ (مدیر فروشنده نیست)", 403, (await hit("/panel", sessions.admin)).status);
    expect("فروشنده /panel → ۲۰۰", 200, (await hit("/panel/orders", sessions.seller)).status);
    expect("مدیر /admin → ۲۰۰", 200, (await hit("/admin/orders", sessions.admin)).status);
    expect("مشتری /account → ۲۰۰", 200, (await hit("/account", sessions.customer)).status);
    expect("API بی‌ورود → ۴۰۱ از مسیر Next", 401, (await fetch(BASE + "/api/me/addresses")).status);
    expect("/api/dev در محیط test فقط وقتی کد ثابت فعال است (مسیر موجود نیست در staging؛ اینجا نمونه‌ای از آن)", 404, (await fetch(BASE + "/api/dev/nothing")).status);

    // ۱۰) سئوی عمومی: HTML اولیه (بدون JS) محتوا و داده ساخت‌یافته دارد
    const raw = async (p: string) => (await fetch(BASE + p)).text();
    const prod = await raw("/p/armchair-roza");
    check("HTML اولیهٔ محصول: h1 و قیمت همان محصول (نه پیش‌فرض)", prod.includes('<h1 data-current-title="">مبل تک‌نفره رزا</h1>') && prod.includes("۲۷٬۹۰۰٬۰۰۰"));
    check("JSON-LD محصول: Product/Offer با IRR و BreadcrumbList", prod.includes('"priceCurrency":"IRR"') && prod.includes("BreadcrumbList") && prod.includes('"@type":"Product"'));
    check("canonical و OG محصول", prod.includes('rel="canonical" href="') && prod.includes('property="og:image"'));
    check("متای robots در محیط آزمایشی noindex است", prod.includes('name="robots" content="noindex'));
    check("HTML اولیهٔ صفحهٔ اصلی کارت‌های محصول دارد", (await raw("/")).split('class="product-card"').length > 6);
    check("HTML اولیهٔ مقاله: عنوان و JSON-LD Article", (await raw("/blog/sofa-guide")).includes('"@type":"Article"'));
    const sm = await raw("/sitemap.xml");
    check("sitemap.xml در محیط آزمایشی/noindex خالی است (نشانی محصول ندارد)", !sm.includes("/p/sofa-nava") && !sm.includes("/s/own"));
    check("robots.txt در محیط آزمایشی همه‌چیز را می‌بندد", (await raw("/robots.txt")).includes("Disallow: /"));
    check("محصول ناموجود در کاتالوگ ۴۰۴ است", (await fetch(BASE + "/p/nope")).status === 404);
    const nf = await page.goto(BASE + "/nope"); check("۴۰۴ با صفحهٔ راهنما", nf?.status() === 404 && (await page.content()).includes("این صفحه پیدا نشد"));

    // ۹.۵) پنل‌ها (طراحی کیت: مدیر و فروشنده)
    const ready = async (u: string) => { await page.goto(BASE + u, { waitUntil: "networkidle0" }); await page.waitForSelector("body[data-ready=true]", { timeout: 8000 }); };
    const rowsOf = () => page.evaluate(() => [...document.querySelectorAll("main table tbody tr")].map((r) => (r as HTMLElement).innerText.replace(/\s+/g, " ").trim()));
    await page.setViewport({ width: 1440, height: 900 });
    await ready("/admin/orders");
    check("پنل ادمین noindex است", ((await page.evaluate(() => document.querySelector("meta[name=robots]")?.getAttribute("content"))) ?? "").includes("noindex"));
    const lay = await page.evaluate(() => ({ r: Math.round(document.querySelector("#sidebar")!.getBoundingClientRect().right), vw: innerWidth, dir: document.documentElement.dir }));
    check("منوی کناری در RTL سمت راست است", lay.dir === "rtl" && lay.r === lay.vw, JSON.stringify(lay));
    // (بلوک قدیمی سفارش‌های نمونهٔ کیت S-100x حذف شد: پنل اکنون سفارش‌های واقعی سرور را نشان می‌دهد؛ مسیر سفارش در بخش «سبد و سفارش از رابط واقعی» آزموده می‌شود.)

    // ───── کاتالوگ سروری مشترک: ایجاد/ویرایش در پنل → دیتابیس → فروشگاه، با تأیید پس از reload ─────
    const api = async (role: keyof typeof sessions, method: string, path: string, body?: unknown) => { const r = await fetch(BASE + "/api" + path, { method, headers: { "content-type": "application/json", origin: BASE, cookie: sessions[role] }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, json: (await r.json().catch(() => ({}))) as any }; };
    const setF = (name: string, value: string) => page.evaluate((n, v) => { const el = document.querySelector<HTMLInputElement>(`#editor-form [name=${n}]`)!; el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); }, name, value);
    const getF = (name: string) => page.evaluate((n) => (document.querySelector<HTMLInputElement>(`#editor-form [name=${n}]`)?.value ?? null), name);
    const saveForm = async (_label?: string) => { await page.evaluate(() => { const f = document.querySelector<HTMLFormElement>("#editor-form") ?? document.querySelector<HTMLInputElement>("[name=title]")!.closest("form")!; (f.querySelector("button[type=submit]") as HTMLButtonElement).click(); }); await new Promise((r) => setTimeout(r, 1200)); };
    const storeHas = async (slug: string) => (await fetch(BASE + "/p/" + slug)).status;
    const catalogOf = async (slug: string) => ((await (await fetch(BASE + "/api/catalog")).json()) as { products: { id: string; price: string; stock: number; title: string }[] }).products.find((p) => p.id === slug);

    // ۱) مدیر محصول جدید می‌سازد (منتشرشده) → در دیتابیس، پنل و فروشگاه
    await ready("/admin/products/new");
    await setF("title", "میز آزمایشی تست"); await setF("price", "1250000"); await setF("sku", "KH-E2E-1"); await setF("stock", "6"); await setF("seller", "choob"); await setF("status", "published"); await setF("seoSlug", "e2e-table-1");
    await saveForm();
    await page.waitForFunction(() => location.pathname.endsWith("/admin/products/edit") && location.search.includes("id="), { timeout: 8000 }).catch(() => {});
    check("ذخیرهٔ محصول جدید به ویرایشگر همان محصول (با نامک سرور) می‌رود", page.url().includes("/admin/products/edit?id=e2e-table-1"), page.url());
    const inDb = await catalogOf("e2e-table-1");
    check("محصول منتشرشده در کاتالوگ عمومی سرور است (قیمت ریالی دقیق و موجودی)", !!inDb && inDb.price === "1250000" && inDb.stock === 6, JSON.stringify(inDb));
    check("صفحهٔ فروشگاه محصول جدید ۲۰۰ است و عنوان را در HTML اولیه دارد", (await storeHas("e2e-table-1")) === 200 && (await (await fetch(BASE + "/p/e2e-table-1")).text()).includes("میز آزمایشی تست"));
    check("فهرست فروشگاه (SSR) محصول جدید را نشان می‌دهد", (await (await fetch(BASE + "/category")).text()).includes("میز آزمایشی تست"));
    await ready("/admin/products");
    await page.type('input[type=search]', "میز آزمایشی تست"); await new Promise((r) => setTimeout(r, 200));
    const prow = await rowsOf();
    check("محصول ذخیره‌شده در فهرست پنل است، قیمت تومانی دارد و لینک نمایشش کار می‌کند", prow.length === 1 && !!prow[0]?.includes("تومان") && (await page.evaluate(() => !!document.querySelector('main table tbody tr a[href="/p/e2e-table-1"]'))), JSON.stringify(prow));

    // ۲) ویرایش قیمت/موجودی/تنوع و ماندگاری پس از reload و در فروشگاه
    await ready("/admin/products/edit?id=e2e-table-1");
    check("فرم ویرایش مقادیر ذخیره‌شده را از سرور می‌خواند", (await getF("title")) === "میز آزمایشی تست" && (await getF("price")) === "1250000" && (await getF("sku")) === "KH-E2E-1" && (await getF("seller")) === "choob");
    await setF("price", "1400000"); await setF("stock", "3");
    await page.click("#tab-product-variants"); await page.click("[data-add-variant]");
    await page.evaluate(() => { const set = (n: string, v: string) => { const e = document.querySelector<HTMLInputElement>(`[name=${n}]`)!; e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); }; set("variant-name-1", "بزرگ"); set("variant-sku-1", "KH-E2E-1-L"); set("variant-stock-1", "2"); set("variant-price-1", "1100000"); });
    await saveForm();
    const afterEdit = await catalogOf("e2e-table-1");
    check("پس از ویرایش: قیمت عمومی = ارزان‌ترین تنوع و موجودی = جمع تنوع‌ها", !!afterEdit && afterEdit.price === "1100000" && afterEdit.stock === 5, JSON.stringify(afterEdit));
    await page.reload({ waitUntil: "networkidle0" }); await page.waitForSelector("body[data-ready=true]");
    check("پس از reload: قیمت و موجودی پایه از سرور برمی‌گردد", (await getF("price")) === "1400000" && (await getF("stock")) === "3");
    check("پس از reload: تنوع افزوده‌شده با SKU/قیمت/موجودی حفظ شده است", await page.evaluate(() => { const g = (n: string) => document.querySelector<HTMLInputElement>(`[name=${n}]`)?.value; return g("variant-sku-1") === "KH-E2E-1-L" && g("variant-stock-1") === "2" && g("variant-price-1") === "1100000" && g("variant-name-1") === "بزرگ"; }));
    check("فروشگاه قیمت جدید را در HTML اولیه نشان می‌دهد (۱۱۰٬۰۰۰ تومان = ۱۱۰۰۰۰۰ ریال)", (await (await fetch(BASE + "/p/e2e-table-1")).text()).includes("۱۱۰٬۰۰۰"));
    // فیلد بدون ستون جدا (گارانتی) گم نمی‌شود
    await setF("warranty", "24"); await saveForm();
    await page.reload({ waitUntil: "networkidle0" }); await page.waitForSelector("body[data-ready=true]");
    check("فیلد فرم بدون ستون جدا (گارانتی) پس از reload حفظ می‌شود", (await getF("warranty")) === "24");
    // ۳) پیش‌نویس: از فروشگاه برمی‌دارد و لینک نمایش در پنل نمی‌ماند
    await setF("status", "draft"); await saveForm();
    check("پس از پیش‌نویس‌شدن: صفحهٔ فروشگاه ۴۰۴ و حذف از کاتالوگ عمومی", (await storeHas("e2e-table-1")) === 404 && !(await catalogOf("e2e-table-1")));
    await ready("/admin/products"); await page.type('input[type=search]', "میز آزمایشی تست"); await new Promise((r) => setTimeout(r, 200));
    const draftRow = await page.evaluate(() => { const r = document.querySelector("main table tbody tr"); return { a: !!r?.querySelector('a[href^="/p/"]'), txt: r?.textContent ?? "" }; });
    check("ردیف پیش‌نویس: بدون لینک ۴۰۴ و با توضیح «در فروشگاه نیست»", !draftRow.a && draftRow.txt.includes("در فروشگاه نیست"), draftRow.txt.slice(0, 100));
    // ۴) ویرایش با نسخهٔ قدیمی: ۴۰۹ و پیام روشن
    const cur = (await api("admin", "GET", "/panel/products/e2e-table-1")).json.product;
    const stale = await api("admin", "PATCH", "/panel/products/e2e-table-1", { title: cur.title, category: cur.category, status: "draft", price: "1500000", sku: cur.sku, onHand: 3, seenOnHand: 3, version: cur.version - 1 });
    check("نسخهٔ قدیمی ویرایش رد می‌شود (۴۰۹) و قیمت تغییر نمی‌کند", stale.status === 409 && (await api("admin", "GET", "/panel/products/e2e-table-1")).json.product.price !== "1500000");

    // ۵) فروشنده: ساخت از پنل خودش؛ انتشار مستقیم ممکن نیست؛ جدایی از فروشندهٔ دیگر
    await ready("/panel/products/new");
    await setF("title", "کنسول فروشنده آزمایشی"); await setF("price", "2200000"); await setF("sku", "ARM-E2E-1"); await setF("stock", "4"); await setF("seoSlug", "e2e-console-1");
    await saveForm();
    await page.waitForFunction(() => location.pathname.endsWith("/panel/products/edit") && location.search.includes("id="), { timeout: 8000 }).catch(() => {});
    let spd = (await api("seller", "GET", "/panel/products/e2e-console-1")).json.product;
    const reqPub = await api("seller", "PATCH", "/panel/products/e2e-console-1", { title: spd.title, category: spd.category, status: "published", price: spd.basePrice, sku: spd.sku, onHand: 4, seenOnHand: 4, version: spd.version });
    if (reqPub.status === 200) spd = reqPub.json.product;
    check("فروشنده: محصول برای فروشندهٔ خودش با وضعیت «در انتظار» ساخته می‌شود و در فروشگاه نیست", !!spd && spd.seller === "arman" && spd.status === "pending" && (await storeHas("e2e-console-1")) === 404, JSON.stringify({ s: spd?.seller, st: spd?.status }));
    check("فروشنده لیست پنل خودش را می‌بیند و فقط محصولات خودش", (await api("seller", "GET", "/panel/bootstrap")).json.products.every((x: { seller: string }) => x.seller === "arman"));
    const choobCookie = await loginCookie(SM.choobOwner);
    const foreign = await fetch(BASE + "/api/panel/products/e2e-console-1", { headers: { cookie: choobCookie } });
    check("فروشندهٔ دیگر با تغییر نامک در API محصول فروشنده ۱ را نمی‌بیند (۴۰۴)", foreign.status === 404);
    manualAuth = true; await page.deleteCookie(...(await page.cookies(BASE)));
    { const [n, v] = choobCookie.split("="); await page.setCookie({ name: n!, value: v!, url: BASE, httpOnly: true, sameSite: "Lax" }); }
    await page.goto(BASE + "/panel/products/edit?id=e2e-console-1", { waitUntil: "networkidle0" }); await page.waitForSelector("body[data-ready=true]");
    check("فروشندهٔ دیگر در رابط پنل هم محصول را نمی‌بیند (پیام «در دسترس نیست»)", await page.evaluate(() => document.body.innerText.includes("این مورد در دسترس نیست")));
    manualAuth = false;
    const pub1 = await api("admin", "POST", "/panel/products/e2e-console-1/status", { status: "published", version: spd.version });
    check("مدیر منتشر می‌کند و محصول در فروشگاه ۲۰۰ می‌شود", pub1.status === 200 && (await storeHas("e2e-console-1")) === 200);
    const lowered = await api("seller", "POST", "/panel/products/e2e-console-1/stock", { sku: "ARM-E2E-1", delta: -4, reason: "e2e" });
    check("تعدیل موجودی توسط فروشنده: موجودی صفر و در کاتالوگ عمومی صفر", lowered.status === 200 && (await catalogOf("e2e-console-1"))?.stock === 0);
    check("کاهش بیش از موجودی رد می‌شود (۴۰۹) و موجودی منفی نمی‌شود", (await api("seller", "POST", "/panel/products/e2e-console-1/stock", { sku: "ARM-E2E-1", delta: -1 })).status === 409);

    // فروشندگان: نرخ صفر ≠ پیش‌فرض
    await ready("/admin/sellers");
    const sl = await rowsOf();
    const choob = sl.find((r) => r.includes("خانه چوب")) ?? "", avang = sl.find((r) => r.includes("کارگاه آونگ")) ?? "";
    check("کمیسیون: صفر اختصاصی از پیش‌فرض جداست", choob.includes("۰٪") && choob.includes("اختصاصی") && avang.includes("پیش‌فرض"), choob.slice(0, 80) + " | " + avang.slice(0, 80));
    check("فروشگاه خود سایت: فروش مستقیم، بدون اشتراک", sl.some((r) => r.includes("فروش مستقیم") && r.includes("بدون اشتراک")));
    await ready("/admin/products");
    const links = await page.evaluate(() => [...new Set([...document.querySelectorAll('main a[href^="/p/"]')].map((a) => a.getAttribute("href")!))]);
    const codes = await Promise.all(links.map(async (l) => (await fetch(BASE + l)).status));
    check("همهٔ لینک‌های «نمایش» محصول به صفحهٔ موجود فروشگاه می‌روند (۲۰۰)", links.length >= 3 && codes.every((c) => c === 200), JSON.stringify(codes));

    // ───── ایمنی خروجی: XSS ذخیره‌شده در عنوان/متریال/رنگ/توضیح محصول و نام فروشنده ─────
    const EVIL_T = '"><img src=x onerror="window.__xss=1">محصول <b>خطرناک</b> & «نقل»';
    const EVIL_S = '<svg onload="window.__xss=2"> فروشگاه <script>window.__xss=3</script> & co';
    const mkEvil = await api("admin", "POST", "/panel/products", { title: EVIL_T, category: "sofa", status: "published", width: 100, height: 70, depth: 50, price: "1000000", sku: "XSS-1", onHand: 3, slug: "xss-prod", seller: "arman", material: '<i onclick="window.__xss=5">چوب</i>', color: '"><u>قرمز</u>', description: "<script>window.__xss=4</script>متن\nخط دوم <img src=y onerror=window.__xss=6>", extra: { included: "<img src=z onerror=window.__xss=7>", warranty: "24" } });
    check("ساخت محصول با عنوان/فیلدهای HTML‌دار پذیرفته می‌شود (داده، نه کد)", mkEvil.status === 201, JSON.stringify(mkEvil.json).slice(0, 160));
    await db.pool.query("UPDATE sellers_sellers SET name = $1 WHERE slug = 'arman'", [EVIL_S]);
    const BADRE = /<img\s+src=["']?[xyz]["']?[\s>\/]|<svg\s+onload|<script>window\.__xss|<i\s+onclick|<u>قرمز|<b>خطرناک/;
    // تحلیل واقعی HTML (نه regex): نشانهٔ نشت = عنصر/رویدادِ ساخته‌شده؛ متن داخل مقدار attribute بی‌خطر است
    const bad = (h: string) => { const d = new JSDOM(h).window.document; return !!d.querySelector('img[src="x"],img[src="y"],img[src="z"],svg[onload],i[onclick],main u,[data-product-detail] b,[onerror],[onload],[onclick]') || [...d.querySelectorAll("script")].some((x) => /^\s*window\.__xss/.test(x.textContent ?? "")); };
    for (const u of ["/p/xss-prod", "/category", "/s/arman", "/", "/search?q=xss"]) { const h = await (await fetch(BASE + u)).text(); { const m = h.match(BADRE); check(`HTML اولیهٔ سرور ${u}: هیچ عنصر/رویداد تزریق‌شده‌ای نیست`, !bad(h), m ? h.slice(Math.max(0, (m.index ?? 0) - 80), (m.index ?? 0) + 160) : ""); } }
    const probe = () => page.evaluate(() => ({ x: (window as unknown as { __xss?: number }).__xss ?? null, el: !!document.querySelector('img[src="x"],img[src="y"],img[src="z"],svg[onload],i[onclick],main u,[data-product-detail] b') }));
    const clean = async (label: string) => { const r = await probe(); check(`مرورگر ${label}: بدون اجرای اسکریپت و بدون عنصر تزریقی`, r.x === null && !r.el, JSON.stringify(r)); };
    const go = async (u: string) => { await page.goto(BASE + u, { waitUntil: "networkidle0" }); if (/^\/(admin|panel)/.test(u)) await page.waitForSelector("body[data-ready=true]", { timeout: 8000 }); await new Promise((r) => setTimeout(r, 150)); };
    await go("/p/xss-prod");
    await clean("/p/xss-prod");
    check("عنوان محصول در صفحه عیناً به‌صورت متن دیده می‌شود", await page.evaluate((t) => document.querySelector("h1")?.textContent === t, EVIL_T));
    check("نام فروشندهٔ دست‌کاری‌شده عیناً به‌صورت متن در پیشنهاد فروشنده دیده می‌شود", await page.evaluate((t) => [...document.querySelectorAll("#seller-offers h3")].some((h) => h.textContent === t), EVIL_S));
    check("aria-label گالری عنوان را فقط به‌صورت متن دارد", await page.evaluate((t) => [...document.querySelectorAll("[data-gallery]")].every((b) => (b.getAttribute("aria-label") ?? "").includes(t)) && !document.querySelector("[data-gallery] ~ img[src=x]"), EVIL_T));
    await page.click("[data-add-current]").catch(() => {}); await page.click("[data-compare-current]").catch(() => {}); await new Promise((r) => setTimeout(r, 300));
    for (const u of ["/category", "/s/arman", "/", "/search?q=xss", "/compare", "/cart", "/checkout"]) { await go(u); await clean(u); }
    for (const u of ["/admin", "/admin/products", "/admin/products/edit?id=xss-prod", "/admin/sellers", "/admin/sellers/detail?id=arman", "/admin/products/categories", "/panel", "/panel/products", "/panel/inventory", "/panel/orders", "/panel/profile"]) { await go(u); await clean(u); }
    await db.pool.query("UPDATE sellers_sellers SET name = 'مبلمان آرام' WHERE slug = 'arman'");
    await api("admin", "POST", "/panel/products/xss-prod/status", { status: "archived", version: (await api("admin", "GET", "/panel/products/xss-prod")).json.product.version });

    // ───── فرم قدیمی باز، موجودی مستقل تغییر می‌کند، ذخیرهٔ عنوان نباید موجودی را برگرداند (از رابط) ─────
    const adminProduct = async (slug: string) => (await api("admin", "GET", "/panel/products/" + slug)).json.product as any;
    const onHandDb = async (sku: string) => Number((await db.pool.query("SELECT i.on_hand FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = $1", [sku])).rows[0]!.on_hand);
    const mk1 = await api("admin", "POST", "/panel/products", { title: "محصول فرم قدیمی", category: "sofa", status: "published", price: "5000000", sku: "STALE-UI", onHand: 10, slug: "stale-ui", seller: "choob", width: 100, height: 70, depth: 50, material: "چوب راش", color: "گردویی" });
    check("محصول آزمایشی فرم قدیمی ساخته شد", mk1.status === 201);
    await ready("/admin/products/edit?id=stale-ui");
    check("فرم با موجودی فیزیکی ۱۰ باز می‌شود", (await getF("stock")) === "10");
    await api("admin", "POST", "/panel/products/stale-ui/stock", { sku: "STALE-UI", delta: -2, reason: "e2e" });
    await setF("title", "عنوان تازه از فرم قدیمی"); await setF("price", "5500000"); await saveForm();
    check("ذخیرهٔ عنوان/قیمت از فرم قدیمی موجودی مستقل ۸ را به ۱۰ برنمی‌گرداند", (await onHandDb("STALE-UI")) === 8 && (await adminProduct("stale-ui")).title === "عنوان تازه از فرم قدیمی", JSON.stringify({ oh: await onHandDb("STALE-UI"), t: (await adminProduct("stale-ui")).title, toast: await page.evaluate(() => document.querySelector(".toast")?.textContent ?? document.querySelector(".field-error:not(:empty)")?.textContent ?? ""), stockField: await getF("stock"), invalid: await page.evaluate(() => [...document.querySelectorAll("#editor-form :invalid, #editor-form [aria-invalid=true]")].map((e) => (e as HTMLInputElement).name + "=" + (e as HTMLInputElement).value + "|" + ((e as HTMLInputElement).validationMessage || "")).concat([...document.querySelectorAll(".field-error")].map((e) => e.textContent ?? "").filter(Boolean))), errs: pageErrs.slice(-1) }));
    check("پس از ذخیره، فیلد موجودی ۸ (مقدار واقعی سرور) را نشان می‌دهد", (await getF("stock")) === "8");
    await api("admin", "POST", "/panel/products/stale-ui/stock", { sku: "STALE-UI", delta: -1, reason: "e2e" });
    await setF("stock", "20"); await saveForm();
    check("تغییر موجودی از فرم کهنه رد می‌شود (۴۰۹) و موجودی ۷ دست‌نخورده می‌ماند", (await onHandDb("STALE-UI")) === 7 && (await page.evaluate(() => document.body.innerText.includes("تغییر کرده"))));
    // رزرو غیرصفر: ذخیرهٔ بدون تغییر از رابط، موجودی فیزیکی را کم نکند
    const vrow = (await db.pool.query("SELECT id FROM catalog_variants WHERE sku = 'STALE-UI'")).rows[0]!;
    await db.pool.query("UPDATE inventory_stock SET reserved = 3 WHERE variant_id = $1", [vrow.id]);
    await ready("/admin/products/edit?id=stale-ui");
    check("فرم موجودی فیزیکی (۷) را نشان می‌دهد نه «قابل فروش» (۴) با رزرو ۳", (await getF("stock")) === "7");
    await saveForm();
    check("ذخیرهٔ بدون تغییر با رزرو ۳: موجودی فیزیکی ۷ می‌ماند", (await onHandDb("STALE-UI")) === 7);

    // ───── ذخیرهٔ بدون تغییر: گالری، سبک، تنوع و فیلدهای دیگر حفظ شوند ─────
    const mk2 = await api("admin", "POST", "/panel/products", { title: "محصول کامل ذخیره بدون تغییر", category: "sofa", status: "published", price: "7000000", sku: "KEEP-UI", onHand: 4, slug: "keep-ui", seller: "choob", style: "classic", image: "cream-sofa", gallery: ["cream-sofa", "oak-table", "walnut-bed"], material: "چوب راش", color: "گردویی", width: 130, height: 80, depth: 70, ready: false, description: "توضیح ۱\nتوضیح ۲", seoTitle: "سئو", seoDescription: "توضیح سئو", extra: { warranty: "12", excerpt: "خلاصه" }, variants: [{ name: "بزرگ", sku: "KEEP-UI-L", onHand: 2, price: "8000000" }] });
    check("محصول کامل برای تست ذخیرهٔ بدون تغییر ساخته شد", mk2.status === 201, JSON.stringify(mk2.json).slice(0, 120));
    const before2 = await adminProduct("keep-ui");
    await ready("/admin/products/edit?id=keep-ui"); await saveForm(); await new Promise((r) => setTimeout(r, 400));
    const after2 = await adminProduct("keep-ui"); const norm = (o: any): any => (Array.isArray(o) ? o.map(norm) : o && typeof o === "object" ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, norm(o[k])])) : o); const strip = ({ version, updatedAt, ...r }: any) => norm(r); const diffKeys = Object.keys(strip(before2)).filter((k) => JSON.stringify(norm(before2[k])) !== JSON.stringify(norm(after2[k]))).map((k) => k + ": " + JSON.stringify(before2[k]).slice(0, 60) + " → " + JSON.stringify(after2[k]).slice(0, 60)).join(" ; ");
    check("ذخیرهٔ بدون تغییر از رابط: گالری ۳ تصویر و سبک classic حفظ می‌شود", JSON.stringify(after2.gallery) === JSON.stringify(["cream-sofa", "oak-table", "walnut-bed"]) && after2.style === "classic", JSON.stringify({ g: after2.gallery, s: after2.style }));
    check("ذخیرهٔ بدون تغییر از رابط: تنوع‌ها، موجودی و همهٔ فیلدهای دیگر دقیقاً برابر قبل است", JSON.stringify(strip(after2)) === JSON.stringify(strip(before2)), diffKeys);

    // ───── صفحهٔ موجودی فروشنده: از خود دکمهٔ رابط، به سرور ─────
    const mk3 = await api("admin", "POST", "/panel/products", { title: "محصول صفحهٔ موجودی", category: "sofa", status: "published", width: 100, height: 70, depth: 50, material: "چوب راش", price: "9000000", sku: "INV-UI", onHand: 9, slug: "inv-ui", seller: "arman", variants: [{ name: "دوتایی", sku: "INV-UI-2", onHand: 5 }] });
    check("محصول فروشندهٔ آرام برای صفحهٔ موجودی ساخته شد", mk3.status === 201);
    await ready("/panel/inventory");
    const invSet = (sku: string, v: string) => page.evaluate((k, val) => { const i = document.querySelector<HTMLInputElement>(`[data-stock="inv-ui"][data-sku="${k}"]`)!; i.value = val; i.dispatchEvent(new Event("input", { bubbles: true })); (document.querySelector(`button[data-inventory-save="inv-ui"][data-sku="${k}"]`) as HTMLButtonElement).click(); }, sku, v);
    await invSet("INV-UI", "6"); await new Promise((r) => setTimeout(r, 900));
    check("دکمهٔ ذخیره در صفحهٔ موجودی: موجودی فیزیکی در دیتابیس ۶ شد", (await onHandDb("INV-UI")) === 6 && (await onHandDb("INV-UI-2")) === 5);
    await page.reload({ waitUntil: "networkidle0" }); await page.waitForSelector("body[data-ready=true]");
    check("پس از reload صفحهٔ موجودی همان ۶ را نشان می‌دهد", await page.evaluate(() => document.querySelector<HTMLInputElement>('[data-stock="inv-ui"][data-sku="INV-UI"]')?.value === "6"));
    check("همان تغییر در پنل مدیر (API مدیر) دیده می‌شود", (await adminProduct("inv-ui")).baseOnHand === 6);
    check("و در فروشگاه عمومی (موجودی قابل فروش جمعاً ۱۱)", (await catalogOf("inv-ui"))?.stock === 11);
    await ready("/admin/products/edit?id=inv-ui"); check("و در فرم ویرایش مدیر", (await getF("stock")) === "6");
    // تنوع دوم از همان صفحه، و تعارض: تغییر مستقل بین بازکردن و ذخیره
    await ready("/panel/inventory");
    await db.pool.query("UPDATE inventory_stock SET on_hand = 12 WHERE variant_id = (SELECT id FROM catalog_variants WHERE sku = 'INV-UI-2')");
    await invSet("INV-UI-2", "7"); await new Promise((r) => setTimeout(r, 900));
    check("ذخیرهٔ موجودی با مقدار دیده‌شدهٔ کهنه رد می‌شود و تغییر مستقل (۱۲) بازنویسی نمی‌شود", (await onHandDb("INV-UI-2")) === 12);
    await invSet("INV-UI", "-3"); await new Promise((r) => setTimeout(r, 400));
    check("مقدار نامعتبر در رابط رد می‌شود و دیتابیس دست‌نخورده است", (await onHandDb("INV-UI")) === 6);

    // ───── محصول ناقص: پیش‌نویس قابل ذخیره؛ انتشار با خطای واضح و هدایت به تب/فیلد ─────
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const bootProducts = async () => (await api("admin", "GET", "/panel/bootstrap")).json.products as any[];
    await ready("/admin/products/new");
    await setF("title", "پیش‌نویس ناقص از رابط"); await setF("status", "draft"); await saveForm(); await sleep(1200);
    const drf = (await bootProducts()).find((p) => p.title === "پیش‌نویس ناقص از رابط");
    check("محصول ناقص (فقط عنوان) از رابط به‌عنوان پیش‌نویس ذخیره می‌شود", drf?.status === "draft", JSON.stringify({ drf: drf?.status, url: page.url(), err: await page.evaluate(() => (document.querySelector("[data-form-error]")?.textContent ?? "") + "|" + (document.querySelector(".toast")?.textContent ?? "") + "|" + [...document.querySelectorAll("#editor-form [aria-invalid=true], #editor-form :invalid")].map((e) => (e as HTMLInputElement).name).join(",")), pe: pageErrs.slice(-2) }));
    if (drf) {
      await ready("/admin/products/edit?id=" + drf.id);
      check("SKU خودکار پیش‌نویس در فرم نمایش داده نمی‌شود", (await getF("sku")) === "");
      await setF("status", "published"); await saveForm(); await sleep(500);
      const ui = await page.evaluate(() => { const a = document.activeElement as HTMLElement | null; const panel = a?.closest("[role=tabpanel]") as HTMLElement | null; return { msg: document.querySelector("[data-form-error]")?.textContent ?? "", invalid: document.querySelectorAll("#editor-form [aria-invalid=true]").length, focusName: (a as HTMLInputElement | null)?.name ?? "", focusInvalid: a?.getAttribute("aria-invalid") === "true", panelVisible: panel ? !panel.hidden : true, tab: panel ? document.getElementById("tab-" + panel.id)?.getAttribute("aria-selected") : "n/a" }; });
      check("انتشار ناقص: فهرست خطا نمایش داده می‌شود و فیلدها aria-invalid می‌شوند", ui.msg.includes("برای انتشار") && ui.invalid >= 2, JSON.stringify(ui));
      check("فوکوس روی نخستین فیلد ناقص است و تب آن باز/انتخاب‌شده است", ui.focusInvalid && ui.panelVisible && (ui.tab === "true" || ui.tab === "n/a"), JSON.stringify(ui));
      check("پیام خطا نام تب فیلد را هم می‌گوید", /تب «/.test(ui.msg), ui.msg);
      check("انتشار ناقص هیچ تغییری روی سرور نمی‌دهد (هنوز پیش‌نویس)", (await adminProduct(drf.id)).status === "draft");
      // خطای سروری انتشار (۴۲۲) هم باید همین‌گونه نمایش داده شود: اعتبارسنجی کلاینت را دور می‌زنیم
      const r422 = await api("admin", "POST", `/panel/products/${drf.id}/status`, { status: "published", version: (await adminProduct(drf.id)).version });
      check("سرور هم انتشار ناقص را با ۴۲۲ و فهرست مسئله رد می‌کند", r422.status === 422 && Array.isArray(r422.json.error?.issues) && r422.json.error.issues.length >= 2, JSON.stringify(r422.json).slice(0, 160));
    }

    // ───── فروشنده‌ها: ذخیره از رابط فقط با تأیید سرور؛ بدون پیام موفقیت دروغین ─────
    const sellerRow = async (slug: string) => (await db.pool.query("SELECT name, city, status, subscription_state AS sub, CAST(shipping_rial AS CHAR) AS ship FROM sellers_sellers WHERE slug = $1", [slug])).rows[0] as any;
    const formSet = (formSel: string, name: string, v: string) => page.evaluate((fs, n, val) => { const el = document.querySelector<HTMLInputElement>(`${fs} [name=${n}]`)!; el.value = val; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); }, formSel, name, v);
    const formSubmit = (formSel: string) => page.evaluate((fs) => (document.querySelector(`${fs} button[type=submit]`) as HTMLButtonElement).click(), formSel);
    const toastText = () => page.evaluate(() => document.querySelector(".toast")?.textContent ?? "");
    await ready("/admin/sellers/detail?id=avang");
    await formSet("form[data-form=seller-detail]", "name", "کارگاه آونگ (ویرایش‌شده)"); await formSet("form[data-form=seller-detail]", "city", "کرمان"); await formSet("form[data-form=seller-detail]", "subscription", "active");
    await formSubmit("form[data-form=seller-detail]"); await sleep(1200);
    const av = await sellerRow("avang");
    check("مدیر: نام/شهر/اشتراک فروشنده از رابط در دیتابیس ذخیره می‌شود", av.name === "کارگاه آونگ (ویرایش‌شده)" && av.city === "کرمان" && av.sub === "active", JSON.stringify(av));
    await ready("/admin/sellers/detail?id=avang");
    check("پس از بارگذاری دوباره، مقدار سرور نمایش داده می‌شود (نه نمونهٔ محلی)", (await page.evaluate(() => document.querySelector<HTMLInputElement>("form[data-form=seller-detail] [name=name]")?.value)) === "کارگاه آونگ (ویرایش‌شده)");
    check("گزینهٔ جعلی «در انتظار بررسی» در فرم نیست", !(await page.evaluate(() => [...document.querySelectorAll("form[data-form=seller-detail] [name=status] option")].some((o) => o.getAttribute("value") === "waiting"))));
    await formSet("form[data-form=seller-detail]", "name", "ا"); await formSubmit("form[data-form=seller-detail]"); await sleep(500);
    check("نام نامعتبر: پیام خطا و بدون تغییر در دیتابیس", (await sellerRow("avang")).name === "کارگاه آونگ (ویرایش‌شده)" && (await page.evaluate(() => document.querySelectorAll("form[data-form=seller-detail] [aria-invalid=true]").length)) > 0);
    await db.pool.query("UPDATE sellers_sellers SET name = 'کارگاه آونگ', city = 'شیراز', subscription_state = 'expired' WHERE slug = 'avang'");
    await ready("/panel/profile");
    await formSet("form[data-form=seller-profile]", "name", "مبلمان آرام (ویرایش)"); await formSubmit("form[data-form=seller-profile]"); await sleep(1200);
    check("فروشنده: نام فروشگاه از رابط در دیتابیس ذخیره می‌شود", (await sellerRow("arman")).name === "مبلمان آرام (ویرایش)", JSON.stringify(await sellerRow("arman")));
    check("پیام موفقیت پس از تأیید سرور است و «محلی» نیست", !(await toastText()).includes("محلی"));
    await db.pool.query("UPDATE sellers_sellers SET name = 'مبلمان آرام' WHERE slug = 'arman'");

    // ───── توضیح و سئوی ذخیره‌شده در HTML اولیهٔ صفحهٔ محصول ─────
    const mk4 = await api("admin", "POST", "/panel/products", { title: "محصول سئو", category: "sofa", status: "published", width: 100, height: 70, depth: 50, material: "چوب راش", price: "3000000", sku: "SEO-UI", onHand: 2, slug: "seo-ui", seller: "choob", description: "پاراگراف نخست توضیح واقعی\nپاراگراف دوم توضیح واقعی", seoTitle: "عنوان سئوی ویژه", seoDescription: "توضیح متای ویژه برای این محصول", extra: { noindex: true, nofollow: true, canonical: "https://example.test/canon-seo", ogTitle: "عنوان اجتماعی", ogDescription: "توضیح اجتماعی", warranty: "24", included: "اقلام همراه آزمایشی", leadTime: "۱۰ روز" } });
    check("محصول سئو ساخته شد", mk4.status === 201);
    const sh = await (await fetch(BASE + "/p/seo-ui")).text();
    const mt = (re: RegExp) => sh.match(re)?.[1];
    check("<title> از seoTitle ذخیره‌شده می‌آید", /<title>عنوان سئوی ویژه \|/.test(sh));
    check("meta description از seoDescription ذخیره‌شده می‌آید", mt(/<meta name="description" content="([^"]*)"/) === "توضیح متای ویژه برای این محصول");
    check("canonical تنظیم‌شده اعمال می‌شود", mt(/<link rel="canonical" href="([^"]*)"/) === "https://example.test/canon-seo");
    check("og:title و og:description از تنظیمات اجتماعی می‌آیند", /<meta property="og:title" content="عنوان اجتماعی \|/.test(sh) && mt(/<meta property="og:description" content="([^"]*)"/) === "توضیح اجتماعی");
    check("robots: noindex و nofollow (تنظیم صفحه + noindex سراسری محیط آزمایشی)", /<meta name="robots" content="noindex, nofollow"/.test(sh));
    check("توضیح محصول (دو پاراگراف) در HTML اولیه است، نه متن عمومی کیت", sh.includes("پاراگراف نخست توضیح واقعی") && sh.includes("پاراگراف دوم توضیح واقعی") && !sh.includes("جزئیاتی که در استفاده روزمره دیده می‌شوند"));
    check("مشخصات عمومی (ضمانت ۲۴ ماه، اقلام همراه، زمان تحویل) در HTML اولیه است", sh.includes("اقلام همراه آزمایشی") && sh.includes("۲۴ ماه") && sh.includes("۱۰ روز"));
    check("JSON-LD محصول توضیح سئوی ذخیره‌شده را دارد", sh.includes('"description":"توضیح متای ویژه برای این محصول"'));
    const mk5 = await api("admin", "POST", "/panel/products", { title: "محصول بدون سئوی اختصاصی", category: "sofa", status: "published", width: 100, height: 70, depth: 50, material: "چوب راش", price: "3100000", sku: "SEO-UI-2", onHand: 2, slug: "seo-ui-2", seller: "choob", canonical: undefined });
    const sh2 = await (await fetch(BASE + "/p/seo-ui-2")).text();
    check("محصول بدون سئوی اختصاصی: عنوان و canonical پیش‌فرض و noindex سراسری برقرار", /<title>محصول بدون سئوی اختصاصی \|/.test(sh2) && /<link rel="canonical" href="http[^"]*\/p\/seo-ui-2"/.test(sh2) && /<meta name="robots" content="noindex, nofollow"/.test(sh2) && mk5.status === 201);
    check("canonical غیرمجاز (javascript:) نادیده گرفته می‌شود", await (async () => { await api("admin", "POST", "/panel/products", { title: "محصول کانونیکال بد", category: "sofa", status: "published", width: 100, height: 70, depth: 50, material: "چوب راش", price: "3200000", sku: "SEO-UI-3", onHand: 2, slug: "seo-ui-3", seller: "choob", extra: { canonical: "javascript:alert(1)" } }); const h = await (await fetch(BASE + "/p/seo-ui-3")).text(); return !h.includes("javascript:alert") && /<link rel="canonical" href="http/.test(h); })());
    await go("/p/seo-ui"); await clean("/p/seo-ui");
    check("توضیح در مرورگر هم حفظ می‌شود (دو پاراگراف)", await page.evaluate(() => [...document.querySelectorAll("#p-description p")].map((x) => x.textContent).join("|") === "پاراگراف نخست توضیح واقعی|پاراگراف دوم توضیح واقعی"));
    const rd = await fetch(BASE + "/s/khanehara", { redirect: "manual" });
    check("/s/khanehara ریدایرکت دائمی (۳۰۸) به /s/own", rd.status === 308 && (rd.headers.get("location") ?? "").endsWith("/s/own"), `${rd.status} ${rd.headers.get("location")}`);
    check("/s/own صفحهٔ فروشندهٔ سایت را می‌دهد", (await fetch(BASE + "/s/own")).status === 200);
    const nfA = await page.goto(BASE + "/admin/nope"); check("مسیر ناموجود پنل ۴۰۴ است", nfA?.status() === 404);

    await ready("/panel/orders");
    check("پنل فروشنده noindex و منوی فروشنده دارد", await page.evaluate(() => (document.querySelector("meta[name=robots]")?.getAttribute("content") ?? "").includes("noindex") && document.body.innerText.includes("تنظیمات فروش")));

    // موبایل: منو بسته، با دکمه باز، Esc می‌بندد
    await page.setViewport({ width: 390, height: 800 });
    await ready("/admin");
    const closedX = await page.evaluate(() => Math.round(document.querySelector("#sidebar")!.getBoundingClientRect().left));
    check("موبایل: منو در ابتدا خارج از صفحه است", closedX >= 390, String(closedX));
    await page.click("[data-open-sidebar]"); await new Promise((r) => setTimeout(r, 350));
    check("موبایل: منو با دکمه باز می‌شود (aria-expanded)", await page.evaluate(() => document.querySelector("[data-open-sidebar]")!.getAttribute("aria-expanded") === "true" && document.querySelector("#sidebar")!.getBoundingClientRect().right <= innerWidth + 1));
    await page.keyboard.press("Escape"); await new Promise((r) => setTimeout(r, 350));
    check("موبایل: Esc منو را می‌بندد", await page.evaluate(() => document.querySelector("#sidebar")!.getBoundingClientRect().left >= 389));

    // ───── سبد و سفارش از رابط واقعی (بدون پرداخت): تنوع → سبد → نشانی → ثبت → جزئیات → حساب → پنل فروشنده → لغو/انقضا ─────
    {
      const cust2 = await loginCookie(SM.customer2); const [cn, cv] = cust2.split("=");
      const asCust = async () => { await page.deleteCookie(...(await page.cookies(BASE))); await page.setCookie({ name: cn!, value: cv!, url: BASE, httpOnly: true, sameSite: "Lax" }); };
      const asNobody = async () => { await page.deleteCookie(...(await page.cookies(BASE))); };
      const pj = (path: string, method = "GET", body?: unknown) => page.evaluate(async (p, m, b) => { const r = await fetch(p, { method: m, headers: { "content-type": "application/json", "x-requested-with": "khanehara" }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, json: await r.json().catch(() => ({})) }; }, path, method, body);
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const text = () => page.evaluate(() => document.body.innerText);
      const faN = (n: number) => new Intl.NumberFormat("fa-IR").format(n);
      const uiErr0 = pageErrs.length;
      manualAuth = true; await page.setViewport({ width: 390, height: 900 });
      const A = await api("admin", "POST", "/panel/products", { title: "صندلی تنوع‌دار آزمون", category: "sofa", status: "published", width: 60, height: 90, depth: 55, material: "چوب راش", color: "گردویی", price: "100000000", sku: "UI-BASE", onHand: 5, slug: "ui-chair", seller: "arman", variants: [{ name: "قرمز", sku: "UI-RED", price: "120000000", onHand: 3 }] });
      const B = await api("admin", "POST", "/panel/products", { title: "میز آزمون سبد", category: "sofa", status: "published", width: 100, height: 70, depth: 50, material: "چوب راش", color: "گردویی", price: "50000000", sku: "UI-TABLE", onHand: 4, slug: "ui-table", seller: "choob" });
      check("محصولات آزمون سبد ساخته شدند", A.status === 201 && B.status === 201, JSON.stringify([A.json, B.json]).slice(0, 200));
      // ناوردیِ مهمان: سبد درخواست ورود می‌دهد و افزودن به ورود هدایت می‌کند
      await asNobody(); await page.goto(BASE + "/cart", { waitUntil: "networkidle0" }); await wait(600);
      check("سبد برای مهمان: دعوت به ورود، بدون دادهٔ نمونه", (await text()).includes("برای دیدن سبد وارد شو") && !(await text()).includes("مبل سه‌نفره نوا"));
      await page.goto(BASE + "/p/ui-table", { waitUntil: "networkidle0" }); await wait(600);
      await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), page.click("[data-add-current]")]);
      check("افزودن به سبد بدون ورود: هدایت به ورود با بازگشت به محصول", new URL(page.url()).pathname === "/login" && new URL(page.url()).searchParams.get("return") === "/p/ui-table", page.url());
      // تنوع واقعی در صفحهٔ محصول
      await asCust(); await page.goto(BASE + "/p/ui-chair", { waitUntil: "networkidle0" }); await page.waitForSelector("#variant-select", { timeout: 8000 });
      check("صفحهٔ محصول: انتخاب تنوع واقعی (۲ گزینه) نمایش داده می‌شود", (await page.$$eval("#variant-select option", (o) => o.length)) === 2);
      await page.select("#variant-select", "UI-RED"); await wait(200);
      check("تغییر تنوع قیمت و SKU را عوض می‌کند", (await page.evaluate(() => document.querySelector("[data-current-price]")!.textContent!)).includes(faN(12000000)) && (await page.evaluate(() => document.querySelector("[data-current-sku]")!.textContent)) === "UI-RED");
      await page.click("[data-product-qty='1']"); await wait(150);
      await page.click("[data-add-current]"); await wait(900);
      let cart = (await pj("/api/cart")).json.cart;
      check("افزودن از رابط: تنوع قرمز با تعداد ۲ در سبد سرور", cart.itemCount === 2 && cart.groups[0].items[0].sku === "UI-RED" && cart.groups[0].items[0].qty === 2, JSON.stringify(cart.groups?.[0]?.items?.[0]));
      check("شمارندهٔ سبد هدر از سرور است", (await page.evaluate(() => document.querySelector("[data-cart-count]")?.textContent ?? "")) === faN(2));
      await page.goto(BASE + "/p/ui-table", { waitUntil: "networkidle0" }); await wait(500); await page.click("[data-add-current]"); await wait(900);
      { const cx = (await api("admin", "GET", "/panel/products/xss-prod")).json.product; await api("admin", "POST", "/panel/products/xss-prod/status", { status: "published", version: cx.version }); }
      await page.goto(BASE + "/p/xss-prod", { waitUntil: "networkidle0" }); await wait(500); await page.waitForSelector("[data-add-current]", { timeout: 8000 }); await page.click("[data-add-current]"); await wait(900);
      // صفحهٔ سبد
      await page.goto(BASE + "/cart", { waitUntil: "networkidle0" }); await page.waitForSelector("[data-cq]", { timeout: 8000 });
      check("سبد: دو مرسولهٔ جدا (دو فروشنده؛ آزمون و تنوع‌دار هر دو از arman)", (await page.$$eval(".cart-group", (g) => g.length)) === 2);
      check("سبد: عدم اجرای نمونهٔ کیت (کالای نمونهٔ ثابت نیست)", !(await text()).includes("مبل سه‌نفره نوا"));
      const inc = await page.$("[data-cq='1'][data-sku='UI-RED']"); await inc!.click(); await wait(700);
      cart = (await pj("/api/cart")).json.cart; check("سبد: افزایش تعداد از رابط (۳)", cart.groups.flatMap((g: any) => g.items).find((i: any) => i.sku === "UI-RED").qty === 3);
      await (await page.$("[data-cq='-1'][data-sku='UI-RED']"))!.click(); await wait(700);
      cart = (await pj("/api/cart")).json.cart; check("سبد: کاهش تعداد از رابط (۲)", cart.groups.flatMap((g: any) => g.items).find((i: any) => i.sku === "UI-RED").qty === 2);
      for (let i = 0; i < 4; i++) { await (await page.$("[data-cq='1'][data-sku='UI-RED']"))!.click(); await wait(400); }
      check("سبد: بیش از موجودی (۳) رد می‌شود و پیام می‌دهد", (await pj("/api/cart")).json.cart.groups.flatMap((g: any) => g.items).find((i: any) => i.sku === "UI-RED").qty === 3);
      await (await page.$("[data-cq='-1'][data-sku='UI-RED']"))!.click(); await wait(600);
      await (await page.$("[data-cr][data-sku='UI-TABLE']"))!.click(); await wait(700);
      check("سبد: حذف ردیف از رابط (یک مرسوله می‌ماند)", (await page.$$eval(".cart-group", (g) => g.length)) === 1 && !(await text()).includes("میز آزمون سبد"));
      await page.goto(BASE + "/p/ui-table", { waitUntil: "networkidle0" }); await wait(500); await page.click("[data-add-current]"); await wait(900);
      // حذف کالای غیرفعال از رابط: محصول توسط مدیر بایگانی می‌شود
      const cur = (await api("admin", "GET", "/panel/products/xss-prod")).json.product;
      await api("admin", "POST", "/panel/products/xss-prod/status", { status: "archived", version: cur.version });
      await page.goto(BASE + "/cart", { waitUntil: "networkidle0" }); await page.waitForSelector("[data-cq]", { timeout: 8000 });
      check("سبد: کالای بایگانی‌شده مشکل نشان می‌دهد و ادامه بسته است", (await text()).includes("دیگر در دسترس نیست") && (await page.$("a[data-blocked]")) !== null);
      check("XSS سبد: عنوان محصول خطرناک اجرا نمی‌شود", (await page.evaluate(() => (window as any).__xss)) === undefined && (await page.$("img[src=x]")) === null);
      await (await page.$("[data-cr][data-sku='XSS-1']"))!.click(); await wait(800);
      check("سبد: کالای بایگانی‌شده از رابط حذف می‌شود و ادامه باز می‌شود", (await page.$("a[data-blocked]")) === null && (await page.$$eval(".cart-group", (g) => g.length)) === 2);
      // تسویه: نشانی جدید، اعتبارسنجی، ثبت یک‌باره
      await page.goto(BASE + "/checkout", { waitUntil: "networkidle0" }); await page.waitForSelector("#place-order", { timeout: 8000 });
      await page.click("input[name=address][value=new]"); await wait(150);
      check("تسویه: انتخاب «نشانی جدید» فرم نشانی را نشان می‌دهد", await page.evaluate(() => !document.querySelector<HTMLElement>("#new-address")!.hidden));
      await page.click("#place-order"); await wait(500);
      check("تسویه: بدون انتخاب/تأیید سفارش ثبت نمی‌شود", (await pj("/api/orders")).json.orders.length === 0 && (await text()).includes("تأیید مشخصات سفارش لازم است"));
      await page.click("#accept-order"); await page.click("#place-order"); await wait(500);
      check("تسویه: نشانی ناقص خطای فیلد می‌دهد", (await page.$eval("#postal-error", (e) => e.textContent!)).length > 3 && (await pj("/api/orders")).json.orders.length === 0);
      await page.type("#full-name", "گیرندهٔ آزمون"); await page.$eval("#mobile", (e: any) => { e.value = ""; }); await page.type("#mobile", "09129998877");
      await page.select("#city", "تهران"); await page.type("#postal", "1234567890"); await page.type("#address", "تهران، خیابان آزمون، پلاک ۱۲، واحد ۳");
      await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0", timeout: 15000 }), page.click("#place-order", { clickCount: 2 })]);
      check("ثبت سفارش از رابط: رفتن به صفحهٔ جزئیات سفارش", new URL(page.url()).pathname === "/order" && !!new URL(page.url()).searchParams.get("order"), page.url());
      const orders = (await pj("/api/orders")).json.orders; check("دوبار کلیک سریع: دقیقاً یک سفارش ثبت شد", orders.length === 1, String(orders.length));
      const ord = orders[0]; await page.waitForSelector("[data-cancel-order]", { timeout: 8000 });
      const ot = await text();
      check("جزئیات سفارش: شماره، دو فروشنده، وضعیت پرداخت‌نشده و مبلغ از سرور", ot.includes(ord.number) && ot.includes("پرداخت‌نشده") && ot.includes("در انتظار پرداخت") && ot.includes(faN(Number(BigInt(ord.total) / 10n))), ord.number);
      check("جزئیات سفارش: اقلام و تنوع (قرمز، ۲ عدد) و قیمت تنوع", ot.includes("قرمز") && ot.includes(faN(12000000)) && ot.includes(faN(24000000)));
      check("ثبت سفارش: سبد خالی شد و شمارندهٔ هدر صفر است", (await pj("/api/cart")).json.cart.itemCount === 0 && !!(await page.evaluate(() => document.querySelector<HTMLElement>("[data-cart-count]")?.hidden ?? true)));
      check("ثبت سفارش بدون پرداخت: هیچ وضعیت پرداختی تغییر نکرده", ord.paymentStatus === "unpaid" && ord.groups.every((g: any) => g.paymentStatus === "unpaid"));
      check("XSS سفارش: هیچ اسکریپتی اجرا نشد", (await page.evaluate(() => (window as any).__xss)) === undefined);
      // حساب مشتری و پیگیری با شماره
      await page.goto(BASE + "/account", { waitUntil: "networkidle0" }); await page.waitForSelector("[data-order-row]", { timeout: 8000 });
      check("حساب من: سفارش ثبت‌شده از سرور دیده می‌شود", (await text()).includes(ord.number));
      await page.goto(BASE + "/order", { waitUntil: "networkidle0" }); await wait(700);
      check("پیگیری: فهرست سفارش‌های من نمایش داده می‌شود", (await text()).includes(ord.number));
      await page.type("#tracking-code", ord.number); await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), page.keyboard.press("Enter")]);
      check("پیگیری با شماره: به همان سفارش می‌رود", new URL(page.url()).searchParams.get("order") === ord.id);
      // پرداخت sandbox از رابط: گزینه‌ها از سرور، مبلغ غیرقابل‌تغییر، ناموفق ← تلاش دوباره، انصراف ← پرداخت در جریان مانع لغو
      await page.goto(BASE + "/order?order=" + ord.id, { waitUntil: "networkidle0" }); await page.waitForSelector("[data-pay-kind]", { timeout: 8000 });
      const kinds = await page.$$eval("[data-pay-kind]", (b) => b.map((x) => (x as HTMLElement).dataset.payKind));
      check("پرداخت: گزینه‌های پرداخت از سرور می‌آید (کامل حتماً هست)", kinds.includes("full"), kinds.join(","));
      await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0", timeout: 15000 }), page.click("[data-pay-kind=full]")]);
      await page.waitForSelector("[data-pay-amount]", { timeout: 8000 });
      check("صفحهٔ درگاه: سفارش و مبلغ سروری نمایش داده می‌شود و اطلاعات کارت فقط‌خواندنی است", (await text()).includes(ord.number) && (await page.$eval("#test-card", (e: any) => e.readOnly)) === true && (await page.$$eval("[data-payment-result]", (b) => b.every((x) => !(x as HTMLButtonElement).disabled))));
      await page.click("[data-payment-result=failed]"); await page.waitForFunction(() => location.pathname === "/order", { timeout: 10000 }); await page.waitForSelector("[data-pay-result]", { timeout: 8000 });
      check("پرداخت ناموفق: پیام روی صفحهٔ سفارش، هنوز پرداخت‌نشده و امکان تلاش دوباره", (await page.$eval("[data-pay-result]", (e) => (e as HTMLElement).dataset.payResult)) === "failed" && (await pj("/api/orders/" + ord.id)).json.order.paymentStatus === "unpaid" && (await page.$("[data-pay-kind=full]")) !== null);
      await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0", timeout: 15000 }), page.click("[data-pay-kind=full]")]);
      await page.waitForSelector("[data-pay-amount]", { timeout: 8000 });
      await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0", timeout: 15000 }), page.click("[data-payment-result=cancelled]")]);
      await page.waitForSelector("[data-continue-pay]", { timeout: 8000 });
      check("انصراف از درگاه: پرداخت در جریان می‌ماند و لینک ادامه دیده می‌شود", (await page.$("[data-continue-pay]")) !== null && (await pj("/api/orders/" + ord.id)).json.order.paymentStatus === "unpaid");
      const lg = await pj("/api/orders/" + ord.id + "/cancel", "POST", {}); check("لغو سفارش با پرداخت در جریان ۴۰۹ می‌شود", lg.status === 409 && lg.json.error.code === "payment_pending");
      await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0", timeout: 15000 }), page.click("[data-continue-pay]")]);
      await page.waitForSelector("[data-pay-amount]", { timeout: 8000 });
      await page.click("[data-payment-result=failed]"); await page.waitForFunction(() => location.pathname === "/order", { timeout: 10000 }); await page.waitForSelector("[data-cancel-order]", { timeout: 8000 });
      // سفارش در پنل فروشنده و مدیر؛ فروشندهٔ دیگر مرسولهٔ آن را نمی‌بیند
      manualAuth = true; await page.deleteCookie(...(await page.cookies(BASE)));
      const sc = sessions.seller.split("="); await page.setCookie({ name: sc[0]!, value: sc[1]!, url: BASE, httpOnly: true, sameSite: "Lax" });
      await page.setViewport({ width: 1280, height: 900 });
      await ready("/panel/orders"); await wait(300);
      const panelRows = await rowsOf(); check("پنل فروشنده: مرسولهٔ سفارش جدید دیده می‌شود (سفارش واقعی، نه نمونه)", panelRows.some((r) => r.includes(ord.number)) && !panelRows.some((r) => r.includes("S-1001")), panelRows.join("|").slice(0, 160));
      await ready("/panel/orders/detail?id=" + encodeURIComponent(ord.number)); await wait(300);
      const pd = await text(); check("پنل فروشنده: جزئیات فقط مرسولهٔ خودش + یادداشت خواندنی بودن", pd.includes("صندلی تنوع‌دار آزمون") && !pd.includes("میز آزمون سبد") && pd.includes("یادداشت‌ها و مغایرت‌ها"));
      await page.deleteCookie(...(await page.cookies(BASE)));
      const ac = sessions.admin.split("="); await page.setCookie({ name: ac[0]!, value: ac[1]!, url: BASE, httpOnly: true, sameSite: "Lax" });
      await ready("/admin/orders"); await wait(300); check("پنل مدیر: سفارش جدید در فهرست است", (await rowsOf()).some((r) => r.includes(ord.number)));
      // لغو از رابط (تأیید دومرحله‌ای) و آزادشدن رزرو
      await page.setViewport({ width: 390, height: 900 }); await asCust();
      const stockBefore = (await (await fetch(BASE + "/api/catalog")).json() as any).products.find((p: any) => p.id === "ui-chair").variants.find((v: any) => v.sku === "UI-RED").stock;
      await page.goto(BASE + "/order?order=" + ord.id, { waitUntil: "networkidle0" }); await page.waitForSelector("[data-cancel-order]", { timeout: 8000 });
      await page.click("[data-cancel-order]"); await wait(200);
      check("لغو: کلیک اول فقط تأیید می‌خواهد (سفارش هنوز فعال)", (await pj("/api/orders/" + ord.id)).json.order.status === "placed");
      await page.click("[data-cancel-order]"); await wait(900);
      check("لغو از رابط: سفارش لغو و مرسوله‌ها لغو شدند", (await text()).includes("سفارش لغو شد") && (await pj("/api/orders/" + ord.id)).json.order.status === "cancelled");
      const stockAfter = (await (await fetch(BASE + "/api/catalog")).json() as any).products.find((p: any) => p.id === "ui-chair").variants.find((v: any) => v.sku === "UI-RED").stock;
      check("لغو: موجودی رزروشده در کاتالوگ آزاد شد", stockAfter === stockBefore + 2, `${stockBefore}→${stockAfter}`);
      // انقضای رزرو: سفارش دوم، گذشتن مهلت، job انقضا
      await page.goto(BASE + "/p/ui-table", { waitUntil: "networkidle0" }); await wait(500); await page.click("[data-add-current]"); await wait(900);
      await page.goto(BASE + "/checkout", { waitUntil: "networkidle0" }); await page.waitForSelector("#place-order", { timeout: 8000 });
      const savedRadio = await page.$("[name=address]:not([value=new])"); check("تسویه: نشانی ذخیره‌شدهٔ قبلی برای انتخاب هست", savedRadio !== null);
      await savedRadio!.click(); await page.click("#accept-order");
      await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0", timeout: 15000 }), page.click("#place-order")]);
      const o2id = new URL(page.url()).searchParams.get("order")!;
      check("ثبت سفارش با نشانی ذخیره‌شده", !!o2id && (await pj("/api/orders")).json.orders.length === 2);
      await db.pool.query("UPDATE orders_orders SET expires_at = DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 1 MINUTE) WHERE id = $1", [o2id]);
      const ex = await expireStaleOrders(db.pool); check("job انقضا سفارش پرداخت‌نشدهٔ گذشته از مهلت را منقضی کرد", ex.expired === 1, JSON.stringify(ex));
      await page.goto(BASE + "/order?order=" + o2id, { waitUntil: "networkidle0" }); await wait(700);
      check("رابط: سفارش منقضی با پیام مهلت رزرو و بدون دکمهٔ لغو", (await text()).includes("مهلت رزرو سفارش تمام شد") && (await page.$("[data-cancel-order]")) === null);
      // سیاست نصب باید توسط مدیر «تأیید» شود تا گزینهٔ نصب در تسویه دیده شود (بدون سیاست تأییدشده، گزینه‌ای نمایش داده نمی‌شود)
      { const ah = { "content-type": "application/json", origin: BASE, cookie: sessions.admin }; const put = async (k: string, v: string) => { const cur = ((await (await fetch(BASE + "/api/admin/settings", { headers: ah })).json()).settings as any[]).find((x) => x.key === k); return fetch(BASE + "/api/admin/settings/" + k, { method: "PUT", headers: ah, body: JSON.stringify({ expectedVersion: Number(cur?.version ?? 0), value: v, confirm: true }) }); };
        const a = await put("installation_terms", "نصب در محل پس از تحویل، با هماهنگی فروشنده انجام می‌شود."); const b = await put("installation_policy", "inquiry_required"); check("آماده‌سازی: سیاست نصب (استعلامی) توسط مدیر تأیید شد", a.status === 200 && b.status === 200, `${a.status} ${b.status}`); }
      // پرداخت موفق از رابط روی سفارش سوم
      await page.goto(BASE + "/p/ui-table", { waitUntil: "networkidle0" }); await wait(500); await page.click("[data-add-current]"); await wait(900);
      await page.goto(BASE + "/checkout", { waitUntil: "networkidle0" }); await page.waitForSelector("#place-order", { timeout: 8000 });
      await (await page.$("[name=address]:not([value=new])"))!.click(); await page.click("#install-order"); await page.click("#accept-order");
      await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0", timeout: 15000 }), page.click("#place-order")]);
      const o3id = new URL(page.url()).searchParams.get("order")!;
      check("تسویه: درخواست نصب روی سفارش ثبت می‌شود", (await pj("/api/orders/" + o3id)).json.order.installationRequested === true);
      await page.waitForSelector("[data-pay-kind=full]", { timeout: 8000 });
      await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0", timeout: 15000 }), page.click("[data-pay-kind=full]")]);
      await page.waitForSelector("[data-pay-amount]", { timeout: 8000 });
      await page.click("[data-payment-result=success]"); await page.waitForFunction(() => location.pathname === "/order", { timeout: 10000 }); await page.waitForSelector("[data-pay-result]", { timeout: 8000 });
      const o3 = (await pj("/api/orders/" + o3id)).json.order;
      check("پرداخت موفق از رابط: سفارش پرداخت‌شده، مانده صفر، بدون دکمهٔ پرداخت/لغو", o3.paymentStatus === "paid" && o3.due === "0" && o3.paid === o3.total && (await text()).includes("پرداخت کامل شد") && (await page.$("[data-pay-kind]")) === null && (await page.$("[data-cancel-order]")) === null);
      const tbal = await db.pool.query("SELECT COALESCE(SUM(debit),0) d, COALESCE(SUM(credit),0) c FROM fin_lines"); check("دفتر مالی پس از پرداخت از رابط متوازن است", tbal.rows[0].d === tbal.rows[0].c && tbal.rows[0].d > 0n);
      check("هیچ خطای صفحه (pageerror) در مسیر سبد/سفارش", pageErrs.length === uiErr0, pageErrs.slice(uiErr0).join(" | ").slice(0, 200));
      manualAuth = false;
    }
  } finally { await browser.close(); srv.kill(); api.kill(); await db.drop(); }

  // ۱۰) بررسی ایستا: رنگ خام خارج از CSS بستهٔ طراحی نیست (DSN-01)
  const files: string[] = []; const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); } };
  walk("src");
  const offenders = files.filter((f) => /\.(css|tsx)$/.test(f) && !f.endsWith("panels.css") && !f.endsWith("panels-a11y.css") && !f.endsWith("kit.css") && !f.endsWith("kit-a11y.css") && !f.includes("/kit/html/") && !f.includes("/panels/html/") && !f.endsWith("catalog.ts") && /#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(readFileSync(f, "utf8")));
  check("هیچ رنگ خامی خارج از CSS بستهٔ طراحی نیست", offenders.length === 0, offenders.join(","));

  if (bestPractice.length) console.log("\nیافته‌های best-practice در صفحه‌های فروشگاه (اطلاعاتی، غیرگیت):\n" + bestPractice.map((x) => "  · " + x).join("\n"));
  const fail = results.filter((r) => !r.ok);
  console.log(`\n${results.length - fail.length}/${results.length} بررسی موفق`);
  fail.forEach((f) => console.log("  ✗", f.name, f.detail));
  process.exit(fail.length ? 1 : 0);
})();

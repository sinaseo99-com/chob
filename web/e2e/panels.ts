/* آزمون مرورگر واقعی پنل‌های مدیر/فروشنده برای عملیات سفارش و مالی (دکمه‌های واقعی → API → دیتابیس → بازخوانی).
   سفارش و پرداخت sandbox از طریق API ساخته می‌شود (مسیر مشتری قبلاً در e2e اصلی آزموده شده)؛ همهٔ اقدام‌های پنل از UI است. */
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Diag, assertPortFree, runId, spawnLogged } from "./diag.js";
import puppeteer, { type Page } from "puppeteer-core";
import { freshDb } from "../../tests/helpers.js";
import { up } from "../../src/db/migrate.js";
import { seedDev, seedCatalog, seedContent, SEED_MOBILES as M } from "../../src/dev/seed.js";

const PORT = 3198, API_PORT = 4000, BASE = `http://127.0.0.1:${PORT}`;
const results: { name: string; ok: boolean; detail?: string }[] = [];
let diag: Diag | null = null;
const check = (name: string, ok: boolean, detail = "") => { results.push({ name, ok, detail }); if (diag) { diag.step = "بعد از: " + name; if (!ok) diag.dump("بررسی ناموفق: " + name).catch(() => {}); } console.log(ok ? "✓" : "✗", name, ok ? "" : detail); };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const uid = () => randomUUID().replace(/-/g, "");

(async () => {
  const RUN = runId("panels"); console.log(`[run ${RUN}] شروع`); await assertPortFree(PORT, "next start"); await assertPortFree(API_PORT, "API");
  const db = await freshDb(RUN.replace(/-/g, "_")); await up(db.pool, join(process.cwd(), "../db/migrations")); await seedDev(db.pool); await seedCatalog(db.pool); await seedContent(db.pool);
  const apiEnv = { ...process.env, DATABASE_URL: db.url, API_PORT: String(API_PORT), APP_ENV: "test", OTP_FIXED_CODE: "12345", OTP_RESEND_SECONDS: "0", OTP_MAX_PER_MOBILE: "1000", OTP_MAX_PER_IP: "10000", ALLOWED_ORIGINS: BASE, AUTH_SECRET: "pan-".padEnd(40, "x") };
  const api = spawnLogged(RUN, "api", "node_modules/.bin/tsx", ["src/api/server.ts"], { cwd: join(process.cwd(), ".."), env: apiEnv });
  const srv = spawnLogged(RUN, "next", "node_modules/.bin/next", ["start", "-H", "127.0.0.1", "-p", String(PORT)], { env: { ...process.env, API_PORT: String(API_PORT) } });
  const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-gpu"] });
  let fail = false;
  try {
    for (let i = 0; i < 120; i++) { try { if ((await fetch(BASE + "/api/auth/me")).status === 200) break; } catch {} await wait(500); }
    const login = async (mobile: string) => { const h = { "content-type": "application/json", origin: BASE }; await fetch(BASE + "/api/auth/otp/request", { method: "POST", headers: h, body: JSON.stringify({ mobile }) }); const r = await fetch(BASE + "/api/auth/otp/verify", { method: "POST", headers: h, body: JSON.stringify({ mobile, code: "12345" }) }); if (r.status !== 200) throw new Error("login " + r.status); const [name, ...v] = (r.headers.get("set-cookie") ?? "").split(";")[0]!.split("="); return { name: name!, value: v.join("="), header: `${name}=${v.join("=")}` }; };
    const ck = { admin: await login(M.admin), arman: await login(M.armanOwner), choob: await login(M.choobOwner), c1: await login(M.customer1) };
    const call = async (who: keyof typeof ck | null, method: string, path: string, body?: unknown) => { const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", origin: BASE, ...(who ? { cookie: ck[who].header } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); const t = await r.text(); let json: any = {}; try { json = JSON.parse(t); } catch {} return { status: r.status, json }; };

    // ── آماده‌سازی داده: دو محصول (آرام + خانه چوب)، آدرس، سفارش، پرداخت کامل sandbox
    const mk = async (seller: string, n: number) => { const slug = `pl-${n}-${uid().slice(0, 4)}`; const r = await call("admin", "POST", "/api/panel/products", { title: "محصول پنل " + n, category: "sofa", status: "published", price: "200000000", sku: slug.toUpperCase(), onHand: 9, slug, seller, width: 100, height: 70, depth: 50, material: "چوب راش", color: "گردویی" }); if (r.status !== 201) throw new Error("mk " + JSON.stringify(r.json)); return { slug, sku: r.json.product.sku as string }; };
    const pa = await mk("arman", 1), pc = await mk("choob", 2);
    const addr = (await call("c1", "POST", "/api/me/addresses", { label: "خانه", recipient: "گیرندهٔ پنل", mobile: "09121234567", city: "تهران", address: "تهران، خیابان آزمون، پلاک ۱۲", postalCode: "1234567890" })).json.item.id;
    await call("c1", "PUT", "/api/cart/items", { product: pa.slug, sku: pa.sku, qty: 2 }); await call("c1", "PUT", "/api/cart/items", { product: pc.slug, sku: pc.sku, qty: 1 });
    const ord = (await call("c1", "POST", "/api/orders", { idempotencyKey: uid(), addressId: addr })).json.order;
    const pay = (await call("c1", "POST", `/api/orders/${ord.id}/payments`, { kind: "full", idempotencyKey: uid() })).json.payment;
    await call("c1", "POST", `/api/sandbox-gateway/${pay.authority}/decide`, { outcome: "success" }); await call(null, "POST", "/api/payments/callback", { authority: pay.authority });
    check("آماده‌سازی: سفارش دو‌فروشنده‌ای پرداخت‌شده", (await call("c1", "GET", `/api/orders/${ord.id}`)).json.order.paymentStatus === "paid");

    const page = await browser.newPage(); const errs: string[] = []; page.on("pageerror", (e) => errs.push(String(e).slice(0, 200))); diag = new Diag(page, RUN);
    await page.setViewport({ width: 1280, height: 900 });
    const as = async (who: keyof typeof ck) => { await page.deleteCookie(...(await page.cookies(BASE))); await page.setCookie({ name: ck[who].name, value: ck[who].value, url: BASE }); };
    const open = async (path: string, sel: string) => { try { await page.goto(BASE + path, { waitUntil: "networkidle0" }); await page.waitForSelector("body[data-ready=true]", { timeout: 15000 }); await page.waitForSelector(sel, { timeout: 15000 }); } catch (e) { await diag!.dump(`باز‌کردن ${path} (انتظار ${sel}) ناموفق: ${String(e).slice(0, 120)}`).catch(() => {}); throw e; } };
    const until = (fn: () => Promise<boolean>, ms = 5000) => diag!.until(fn, diag!.step, ms);
    const text = () => page.evaluate(() => document.body.innerText);
    const clickText = async (sel: string, label?: string) => { const ok = await page.evaluate((s, l) => { const el = [...document.querySelectorAll<HTMLElement>(s)].find((e) => !l || e.textContent!.includes(l)); if (!el) return false; el.click(); return true; }, sel, label ?? ""); if (!ok) throw new Error("دکمه پیدا نشد: " + sel + " " + (label ?? "")); };
    const fill = async (form: string, name: string, v: string) => { await page.$eval(`${form} [name=${name}]`, (e: any) => { e.value = ""; }); await page.type(`${form} [name=${name}]`, v); };
    const formSubmit = (f: string) => page.click(`${f} button[type=submit]`);
    const setVal = async (sel: string, v: string) => { await page.$eval(sel, (e: any, val: string) => { e.value = val; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }, v); };
    const dlgSubmit = async () => { await page.click("#app-dialog form[data-live-form] button[type=submit]"); };
    const dlgClosed = () => until(() => page.evaluate(() => !document.querySelector("#app-dialog[open]")));
    const detail = `/panel/orders/detail?id=${encodeURIComponent(ord.number)}`, adetail = `/admin/orders/detail?id=${encodeURIComponent(ord.number)}`;

    // ── ۱) فروشنده: پردازش → ارسال → تحویل از دکمه‌های واقعی، ماندگار پس از بازخوانی
    await as("arman"); await open(detail, "[data-order-detail] .detail-hero");
    let t = await text();
    check("فروشنده: فقط مرسولهٔ خودش را می‌بیند و مرسولهٔ دیگری/پرداخت‌ها/بازپرداخت را نه", t.includes("مبلمان آرام") && !t.includes("خانه چوب") && !t.includes("بازپرداخت‌ها") && !t.includes("ثبت بازپرداخت"), t.slice(0, 200));
    check("هیچ متن «داده‌های نمونه/آزمایشی محلی» روی صفحهٔ سفارش واقعی نیست", !/نمونه|آزمایشی/.test(await page.$eval("[data-order-detail]", (e) => (e as HTMLElement).innerText)));
    await clickText("[data-live-ful]", "شروع آماده‌سازی"); check("شروع آماده‌سازی از UI", await until(async () => (await text()).includes("در حال آماده‌سازی")));
    await page.reload({ waitUntil: "networkidle0" }); await page.waitForSelector("[data-order-detail] .detail-hero", { timeout: 15000 });
    check("آماده‌سازی پس از بازخوانی ماندگار است (سرور)", (await text()).includes("در حال آماده‌سازی"));
    await clickText("[data-live-ful]", "آماده ارسال شد"); await until(async () => (await text()).includes("ثبت ارسال"));
    await clickText("[data-live-ship]"); await page.waitForSelector("#app-dialog form[data-live-form=ship]");
    await dlgSubmit(); check("ارسال بدون روش حمل: خطای اعتبارسنجی سمت فرم و بدون ثبت", await page.evaluate(() => !!document.querySelector("#app-dialog[open]")) && (await call("c1", "GET", `/api/orders/${ord.id}`)).json.order.groups.every((g: any) => g.shippingStatus === "not_shipped"));
    await fill("#app-dialog form", "carrier", "باربری آزمون"); await fill("#app-dialog form", "trackingCode", "TRK-12345"); await dlgSubmit(); check("ثبت ارسال با کد رهگیری", await dlgClosed() && await until(async () => (await text()).includes("TRK-12345")));
    check("سرور: مرسولهٔ آرام ارسال‌شده، خانه چوب دست‌نخورده", await (async () => { const o = (await call("c1", "GET", `/api/orders/${ord.id}`)).json.order; return o.groups.find((g: any) => g.seller.name.includes("آرام")).shippingStatus === "shipped" && o.groups.find((g: any) => !g.seller.name.includes("آرام")).shippingStatus === "not_shipped"; })());
    await clickText("[data-live-deliver]"); await page.waitForSelector("#app-dialog form[data-live-form=deliver]"); await dlgSubmit(); check("ثبت تحویل از UI", await dlgClosed() && await until(async () => (await text()).includes("تحویل‌شده")));
    // فروشندهٔ دیگر مرسولهٔ آرام را نمی‌بیند (IDOR)
    await as("choob"); await page.goto(BASE + detail, { waitUntil: "networkidle0" }); await page.waitForSelector("body[data-ready=true]"); await page.waitForSelector("[data-order-detail]");
    check("IDOR: فروشندهٔ دیگر به سفارش/مرسولهٔ آرام دسترسی ندارد (مرسوله‌ی خودش را می‌بیند، نه آرام)", await until(async () => { const x = await text(); return !x.includes("TRK-12345") && !x.includes("مبلمان آرام"); }));

    // ── ۲) مدیر: پرداخت‌ها، بازپرداخت و مرجوعی
    await as("admin"); await open(adetail, "[data-order-detail] .detail-hero"); t = await text();
    check("مدیر: هر دو مرسوله، پرداخت‌ها و فرم بازپرداخت دیده می‌شود", t.includes("مبلمان آرام") && t.includes("خانه چوب") && t.includes("پرداخت‌ها") && t.includes("ثبت بازپرداخت"));
    // مشتری مرجوعی ثبت می‌کند (API؛ رابط مشتری جداست)
    const gA = (await call("c1", "GET", `/api/orders/${ord.id}`)).json.order.groups.find((g: any) => g.seller.name.includes("آرام"));
    const rr = await call("c1", "POST", `/api/orders/${ord.id}/returns`, { groupId: gA.id, idempotencyKey: uid(), reason: "کالا آسیب‌دیده رسید", items: [{ sku: pa.sku, qty: 1 }] }); check("مشتری مرجوعی ثبت کرد", rr.status === 201, JSON.stringify(rr.json));
    await as("arman"); await open(detail, "[data-order-detail] .detail-hero"); check("فروشنده مرجوعی را با دکمه‌ی «تأیید» می‌پذیرد", (await clickText("[data-live-ret=approve]"), await until(async () => (await text()).includes("تأییدشده"))));
    await clickText("[data-live-ret=receive]"); await page.waitForSelector("#app-dialog form[data-live-form=ret-receive]");
    await dlgSubmit(); check("دریافت و بازرسی با تعداد سالم ثبت شد", await dlgClosed() && await until(async () => (await text()).includes("دریافت‌شده")));
    const stock = async () => Number((await db.pool.query<any>("SELECT i.on_hand AS n FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = $1", [pa.sku])).rows[0].n);
    check("موجودی فقط پس از دریافت+بازرسی سالم افزایش یافت (۹−۲+۱=۸)", (await stock()) === 8, String(await stock()));
    { await open("/panel/inventory", `[data-inv-numbers="${pa.sku}"]`); const fan = (t: string) => Number(t.replace(/[۰-۹]/g, (c) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c))).replace(/[^0-9]/g, ""));
      const ui = await page.$eval(`[data-inv-numbers="${pa.sku}"]`, (e) => ({ p: e.querySelector("[data-inv-physical]")!.textContent!, r: e.querySelector("[data-inv-reserved]")!.textContent!, s: e.querySelector("[data-inv-sellable]")!.textContent! }));
      const dbv = (await db.pool.query<any>("SELECT i.on_hand h, i.reserved r FROM inventory_stock i JOIN catalog_variants v ON v.id = i.variant_id WHERE v.sku = $1", [pa.sku])).rows[0];
      check("موجودی فیزیکی، رزرو و قابل‌فروش در رابط فروشنده با دیتابیس برابر است (قابل فروش = فیزیکی − رزرو)", fan(ui.p) === Number(dbv.h) && fan(ui.r) === Number(dbv.r) && fan(ui.s) === Number(dbv.h) - Number(dbv.r), JSON.stringify({ ui, dbv })); }
    await as("admin"); await open(adetail, "[data-order-detail] .detail-hero");
    await clickText("[data-live-ret=close]"); await page.waitForSelector("#app-dialog form[data-live-form=ret-close]"); await dlgSubmit();
    check("بستن مرجوعی با «بازپرداخت» بدون بازپرداخت مرتبط رد می‌شود (پیام سرور)", await until(async () => page.evaluate(() => (document.querySelector("#app-dialog [data-form-error]")?.textContent ?? "").length > 3)) && await page.evaluate(() => !!document.querySelector("#app-dialog[open]")));
    await clickText("#app-dialog [data-close-dialog]");
    const retId = (await call("admin", "GET", "/api/panel/returns")).json.returns[0].id;
    await page.select("form[data-live-form=refund] [name=groupId]", gA.id); await page.select("form[data-live-form=refund] [name=returnId]", retId);
    await page.type("form[data-live-form=refund] [name=amount]", "5000"); await page.type("form[data-live-form=refund] [name=reason]", "بازپرداخت کالای مرجوعی");
    await page.click("form[data-live-form=refund] button[type=submit]"); check("بازپرداخت مرتبط با مرجوعی از UI", await until(async () => (await text()).includes("بازپرداخت‌شده")));
    await open(adetail, "[data-order-detail] .detail-hero"); await clickText("[data-live-ret=close]"); await page.waitForSelector("#app-dialog form[data-live-form=ret-close]"); await dlgSubmit();
    check("اکنون بستن مرجوعی ممکن است", await dlgClosed() && await until(async () => (await text()).includes("بسته‌شده")));
    // یادداشت و مغایرت
    await page.select("form[data-live-form=note] [name=groupId]", gA.id); await page.type("form[data-live-form=note] [name=body]", "مغایرت در بسته‌بندی"); await page.select("form[data-live-form=note] [name=kind]", "discrepancy"); await page.click("form[data-live-form=note] button[type=submit]");
    check("مغایرت از UI ثبت شد و «باز» است", await until(async () => (await text()).includes("مغایرت باز")));
    const gAfter = (await call("admin", "GET", "/api/finance/summary")).json; check("خلاصهٔ مالی پلتفرم متوازن", gAfter.balanced === true);

    // ── ۳) تسویه: پیش‌نمایش → درخواست فروشنده → تأیید/پرداخت مدیر
    await as("arman"); await open("/panel/settlements", "[data-live-preview]");
    await until(async () => (await text()).includes("مجاز بودن تسویه"));
    check("فروشنده: مغایرت باز مرسوله را از «قابل تسویه» کنار گذاشته (موانع/صفر)", await until(async () => (await call("arman", "GET", "/api/seller/settlements/preview")).json.settleable === "0"));
    await as("admin"); await open(adetail, "[data-order-detail] .detail-hero"); await clickText("[data-live-resolve]"); await page.waitForSelector("#app-dialog form[data-live-form=resolve]"); await fill("#app-dialog form", "resolution", "بررسی شد؛ مشکلی نبود"); await dlgSubmit();
    check("مدیر مغایرت را رفع کرد", await dlgClosed() && await until(async () => (await text()).includes("مغایرت رفع‌شده")));
    await as("arman"); await open("/panel/settlements", "[data-seller-settlement-request]");
    check("فروشنده: مبلغ قابل تسویه پس از رفع مغایرت مثبت است", BigInt((await call("arman", "GET", "/api/seller/settlements/preview")).json.settleable) > 0n);
    await page.click("[data-seller-settlement-request]"); check("درخواست تسویه ثبت شد و در جدول می‌آید", await until(async () => (await page.evaluate(() => document.querySelectorAll("[data-table=seller-settlements] tbody tr").length)) >= 1 && (await text()).includes("درخواست‌شده")));
    await as("admin"); await open("/admin/finance/settlements", "[data-table=settlements] tbody tr"); await clickText("[data-table=settlements] tbody a"); await page.waitForSelector("[data-live-settle]");
    await clickText("[data-live-settle=approve]"); check("مدیر تسویه را تأیید کرد", await until(async () => (await text()).includes("تأییدشده")));
    await clickText("[data-live-settle=pay]"); await page.waitForSelector("#app-dialog form[data-live-form=settle-pay]"); await fill("#app-dialog form", "payoutRef", "SBX-PAYOUT-1"); await dlgSubmit();
    check("پرداخت sandbox ثبت شد (مرجع دیده می‌شود)", await dlgClosed() && await until(async () => (await text()).includes("SBX-PAYOUT-1")));
    await open("/admin/finance/ledger", "[data-table=ledger] tbody tr"); { const tt = await text(); check("دفتر کل اسناد واقعی (پرداخت/بازپرداخت/تسویه) را نشان می‌دهد", tt.includes("تسویه با فروشنده") && tt.includes("بازپرداخت"), tt.slice(tt.indexOf("سند"), tt.indexOf("سند") + 500)); }
    check("ارقام کاشی‌های مالی از سرور آمد (وجود «وجه نزد درگاه»)", (await text()).includes("وجه نزد درگاه"));
    // ── کوپن فروشنده (فقط فروشگاه خودش)، گزارش‌ها و طبقه‌بندی‌ها
    await as("arman"); await page.goto(BASE + "/panel/coupons", { waitUntil: "networkidle0" }); try { await page.waitForSelector("button[data-la=cnew]", { timeout: 8000 }); } catch (e) { await diag!.dump("صفحهٔ کوپن فروشنده دکمهٔ «کوپن جدید» را نساخت"); throw e; }
    check("منوی فروشنده پیوند «کوپن‌های من» دارد و فیلد دامنه/فروشنده در فرم نیست", !!(await page.$("a[href='/panel/coupons']")) && (await (async () => { await page.click("button[data-la=cnew]"); await page.waitForSelector("#app-dialog form[data-la-form=coupon]"); return !(await page.$("#app-dialog [name=scope]")) && !(await page.$("#app-dialog [name=fundedBy]")); })()));
    await fill("#app-dialog form", "code", "SELLER5"); await fill("#app-dialog form", "title", "کوپن فروشنده"); await fill("#app-dialog form", "value", "5");
    await diag!.op(/\/api\/panel\/coupons$/, "POST", () => page.click("#app-dialog form button[type=submit]"));
    { const cs = (await call("arman", "GET", "/api/panel/coupons")).json.coupons ?? []; const c = cs.find((x: any) => x.code === "SELLER5"); check("کوپن با دامنهٔ seller و تأمین‌کنندهٔ seller ساخته شد", !!c && c.scope === "seller" && c.fundedBy === "seller", JSON.stringify(c)); }
    check("فروشندهٔ دیگر کوپن آرام را در فهرست خود نمی‌بیند", !((await call("choob", "GET", "/api/panel/coupons")).json.coupons ?? []).some((x: any) => x.code === "SELLER5"));
    await as("admin"); await open("/admin/reports", "[data-live-admin]"); check("گزارش فروش از سرور (بدون برچسب وصل‌نشده)", !(await page.$("[data-unwired]")) && (await text()).includes("کمیسیون"));
    await open("/admin/products/categories", "[data-live-admin]"); check("دسته‌بندی‌ها از سرور و بدون برچسب وصل‌نشده", !(await page.$("[data-unwired]")));
    // ── پروفایل و تنظیمات فروشنده: ذخیرهٔ واقعی، لوگو، نشانی، شرایط فقط‌خواندنی، ایزولاسیون
    await as("arman"); await open("/panel/profile", "form[data-la-form=sprofile]");
    check("بدون لوگو تصویر شکسته/درخواست ۴۰۴ ساخته نمی‌شود", !!(await page.$("[data-no-logo]")) && !(await page.$("img[data-seller-logo]")));
    check("پروفایل از سرور و بدون برچسب وصل‌نشده", !(await page.$("[data-unwired]")) && (await page.$eval("form[data-la-form=sprofile] [name=name]", (e: any) => e.value)).includes("آرام"));
    { const sid = (await db.pool.query<any>("SELECT id FROM sellers_sellers WHERE slug='arman'")).rows[0].id as string;
      await setVal("form[data-la-form=sprofile] [name=city]", "اصفهان"); await setVal("form[data-la-form=sprofile] [name=shipping]", "۳۵۰۰۰۰"); await formSubmit("form[data-la-form=sprofile]");
      check("مشخصات فروشگاه ذخیره شد (شهر و هزینهٔ ارسال به ریال در دیتابیس)", await until(async () => { const r = (await db.pool.query<any>("SELECT city, shipping_rial s FROM sellers_sellers WHERE id=$1", [sid])).rows[0]; return r.city === "اصفهان" && String(r.s) === "3500000"; }));
      await open("/panel/profile", "form[data-la-form=sprofile]"); check("پس از بارگذاری دوباره همان مقدار می‌ماند", (await page.$eval("form[data-la-form=sprofile] [name=city]", (e: any) => e.value)) === "اصفهان" && (await page.$eval("form[data-la-form=sprofile] [name=shipping]", (e: any) => e.value)) === "350000");
      await setVal("form[data-la-form=sprofile] [name=shipping]", "abc"); await formSubmit("form[data-la-form=sprofile]"); check("هزینهٔ ارسال نامعتبر در رابط خطا می‌دهد", await until(async () => !(await page.$eval("form[data-la-form=sprofile] [data-form-error]", (e: any) => e.hidden))));
      const { writeFileSync } = await import("node:fs"); writeFileSync("/tmp/e2e-logo.png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
      await (await page.$("form[data-la-form=slogo] input[type=file]"))!.uploadFile("/tmp/e2e-logo.png"); await formSubmit("form[data-la-form=slogo]");
      check("لوگو بارگذاری و در دیتابیس ثبت شد", await until(async () => !!(await db.pool.query<any>("SELECT logo_key FROM sellers_sellers WHERE id=$1", [sid])).rows[0].logo_key));
      const lg = await fetch(`${BASE}/api/files/seller-logo/${sid}`); check("لوگو عمومی سرو می‌شود (image/png)", lg.status === 200 && (lg.headers.get("content-type") ?? "").includes("image/png"));
      await page.evaluate(() => { const i = document.querySelector("form[data-la-form=slogo] input[type=file]") as HTMLInputElement; i.value = ""; }); await formSubmit("form[data-la-form=slogo]"); check("ارسال بدون فایل خطا می‌دهد", await until(async () => !(await page.$eval("form[data-la-form=slogo] [data-form-error]", (e: any) => e.hidden))));
      await open("/panel/settings", "[data-seller-terms]"); const terms = await page.$eval("[data-seller-terms]", (e) => e.textContent!);
      check("شرایط مالی فقط‌خواندنی از سرور (کمیسیون، بیعانه، اشتراک، تسویه)", /کمیسیون/.test(terms) && /بیعانه/.test(terms) && /اشتراک/.test(terms) && !(await page.$("[data-seller-terms] input")));
      await setVal("form[data-kind=origin] [name=province]", "تهران"); await setVal("form[data-kind=origin] [name=city]", "تهران"); await setVal("form[data-kind=origin] [name=address]", "خیابان آزمون پلاک ۱"); await setVal("form[data-kind=origin] [name=postalCode]", "1234567890"); await formSubmit("form[data-kind=origin]");
      check("نشانی مبدأ ذخیره شد", await until(async () => Number((await db.pool.query<any>("SELECT COUNT(*) n FROM seller_addresses WHERE seller_id=$1 AND kind='origin' AND postal_code='1234567890'", [sid])).rows[0].n) === 1));
      await setVal("form[data-kind=warehouse] [name=province]", "تهران"); await setVal("form[data-kind=warehouse] [name=city]", "تهران"); await setVal("form[data-kind=warehouse] [name=address]", "خیابان انبار"); await setVal("form[data-kind=warehouse] [name=postalCode]", "123"); await formSubmit("form[data-kind=warehouse]");
      check("کد پستی نامعتبر در رابط رد می‌شود و ذخیره نمی‌شود", await until(async () => !(await page.$eval("form[data-kind=warehouse] [data-form-error]", (e: any) => e.hidden))) && Number((await db.pool.query<any>("SELECT COUNT(*) n FROM seller_addresses WHERE seller_id=$1 AND kind='warehouse'", [sid])).rows[0].n) === 0);
      await as("choob"); await open("/panel/profile", "form[data-la-form=sprofile]"); check("فروشندهٔ دیگر فقط پروفایل خودش را می‌بیند", (await page.$eval("form[data-la-form=sprofile] [name=name]", (e: any) => e.value)).includes("چوب") && (await call("choob", "PATCH", `/api/seller/${sid}/profile`, { city: "x" })).status === 404);
      await as("arman"); }
    // ── کاربران و نقش‌ها: مسدودسازی/اعطای نقش با دلیل از رابط واقعی
    { await as("admin"); const uid2 = (await db.pool.query<any>("SELECT id FROM iam_users WHERE mobile='09120000022'")).rows[0].id as string; const row = `form[data-la-form=uact][data-id="${uid2}"]`;
      await open("/admin/users", "form[data-la-form=uact]"); check("صفحهٔ کاربران ستون عملیات دارد و بدون برچسب وصل‌نشده", !(await page.$("[data-unwired]")) && !!(await page.$(row)));
      await page.click(`${row} button[data-op=block]`); check("بدون دلیل مسدودسازی انجام نمی‌شود (اعتبارسنجی رابط)", (await db.pool.query<any>("SELECT status FROM iam_users WHERE id=$1", [uid2])).rows[0].status === "active");
      await setVal(`${row} [name=reason]`, "تخلف آزمایشی e2e"); await page.click(`${row} button[data-op=block]`);
      check("مسدودسازی از رابط در دیتابیس ثبت شد", await until(async () => (await db.pool.query<any>("SELECT status FROM iam_users WHERE id=$1", [uid2])).rows[0].status === "blocked"));
      check("ممیزی همراه دلیل ثبت شد", (await db.pool.query<any>("SELECT COUNT(*) n FROM ops_audit_log WHERE action='user.status_changed' AND entity_id=$1 AND reason=$2", [uid2, "تخلف آزمایشی e2e"])).rows[0].n > 0);
      await open("/admin/users", "form[data-la-form=uact]"); await setVal(`${row} [name=reason]`, "رفع مسدودی آزمایشی e2e"); await page.click(`${row} button[data-op=unblock]`);
      check("فعال‌سازی دوباره از رابط", await until(async () => (await db.pool.query<any>("SELECT status FROM iam_users WHERE id=$1", [uid2])).rows[0].status === "active"));
      const me = (await db.pool.query<any>("SELECT id FROM iam_users WHERE mobile='09120000001'")).rows[0].id as string; await open("/admin/users", "form[data-la-form=uact]");
      await setVal(`form[data-la-form=uact][data-id="${me}"] [name=reason]`, "خودتنزلی آزمایشی"); await page.click(`form[data-la-form=uact][data-id="${me}"] button[data-op=revoke]`);
      check("تنزل خودِ مدیر در رابط خطا می‌دهد و نقش می‌ماند", await until(async () => ((await page.$eval(`form[data-la-form=uact][data-id="${me}"] [data-form-error]`, (e: any) => e.textContent)) ?? "").length > 0) && (await db.pool.query<any>("SELECT COUNT(*) n FROM iam_user_roles WHERE user_id=$1 AND role='admin'", [me])).rows[0].n == 1);
      await open("/admin/users/roles", "[data-live-admin]"); check("صفحهٔ نقش‌ها شمار واقعی را نشان می‌دهد و وصل‌نشده نیست", !(await page.$("[data-unwired]")) && (await text()).includes("مدیر") && (await text()).includes("مشتری")); }
    // ── اشتراک فروشنده: فقط‌خواندنی و sandbox (فروش واقعی غیرفعال)
    { await as("arman"); await open("/panel/subscription", "[data-subscription-sandbox]"); const t = await text();
      check("صفحهٔ اشتراک وضعیت واقعی را نشان می‌دهد و فروش را غیرفعال اعلام می‌کند", !(await page.$("[data-unwired]")) && t.includes("غیرفعال است") && !!(await page.$("[data-subscription-state]")) && !(await page.$("form")));
      const r = await call("admin", "PUT", "/api/admin/settings/subscription_sales_enabled", { expectedVersion: 0, value: "on", confirm: true });
      check("فعال‌سازی فروش اشتراک در API رد می‌شود (infrastructure_missing)", r.status === 409); }
    // ── سرریز افقی صفحه‌های تازه در موبایل (عنصر مقصر چاپ می‌شود)
    await page.setViewport({ width: 360, height: 800 });
    for (const rt of ["/admin/products/categories", "/admin/products/tags", "/admin/products/attributes", "/admin/audit", "/admin/users", "/admin/customers", "/admin/reports", "/panel/coupons", "/panel/profile", "/panel/settings"]) {
      await as(rt.startsWith("/panel") ? "arman" : "admin"); await open(rt, "[data-live-admin]"); await page.waitForSelector("[data-live-admin] table, [data-live-admin] .card");
      const o = await page.evaluate(() => { const vw = document.documentElement.clientWidth; const bad = [...document.querySelectorAll<HTMLElement>("main *")].filter((e) => { const r = e.getBoundingClientRect(); return r.right > vw + 1 || r.left < -1; }).filter((e) => !e.closest("td,th") || e.tagName === "TABLE").slice(0, 5).map((e) => e.tagName + "." + e.className + " r=" + Math.round(e.getBoundingClientRect().right) + " w=" + Math.round(e.getBoundingClientRect().width) + " ov=" + getComputedStyle(e).overflowX + " par=" + (e.parentElement?.tagName + "." + e.parentElement?.className + " pov=" + (e.parentElement ? getComputedStyle(e.parentElement).overflowX + "/" + Math.round(e.parentElement.getBoundingClientRect().width) + "/" + (e.parentElement.getAttribute("style") ?? "") : ""))); return { sw: document.documentElement.scrollWidth, vw, bad }; });
      check(`بدون سرریز افقی ۳۶۰px ${rt}`, o.sw <= o.vw, JSON.stringify(o));
    }
    await page.setViewport({ width: 1280, height: 900 });
    check("خطای جاوااسکریپت صفحه نداشتیم", errs.length === 0, errs.join(" | "));
    await as("arman"); await open("/panel/settings", "form[data-la-form=slogoutall]"); await formSubmit("form[data-la-form=slogoutall]");
    check("خروج از همهٔ دستگاه‌ها نشست را باطل می‌کند", await until(async () => (await call("arman", "GET", "/api/orders")).status === 401));
  } catch (e) { fail = true; console.log("✗ خطای اجرا", e); }
  finally { await browser.close(); api.kill(); srv.kill(); await db.drop().catch(() => {}); }
  const bad = results.filter((r) => !r.ok); console.log(`\npanels: ${results.length - bad.length}/${results.length} موفق`); process.exit(fail || bad.length ? 1 : 0);
})();

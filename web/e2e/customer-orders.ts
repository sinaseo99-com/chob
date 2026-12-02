/* آزمون مرورگر واقعی ماندهٔ سفارش چندمرسوله در رابط مشتری: دو مرسولهٔ ۱۰۰۰ ریالی، بیعانهٔ ۳۰۰ هرکدام، بازپرداخت و لغو اولی، ماندهٔ ۷۰۰. */
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Diag, assertPortFree, runId, spawnLogged } from "./diag.js";
import puppeteer, { type Page } from "puppeteer-core";
import { freshDb } from "../../tests/helpers.js";
import { up } from "../../src/db/migrate.js";
import { seedDev, seedCatalog, seedContent, SEED_MOBILES as M } from "../../src/dev/seed.js";

const PORT = 3199, API_PORT = 4000, BASE = `http://127.0.0.1:${PORT}`;
const results: { name: string; ok: boolean; detail?: string }[] = [];
let diag: Diag | null = null;
const check = (name: string, ok: boolean, detail = "") => { results.push({ name, ok, detail }); if (diag) { diag.step = "بعد از: " + name; if (!ok) diag.dump("بررسی ناموفق: " + name).catch(() => {}); } console.log(ok ? "✓" : "✗", name, ok ? "" : detail); };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const uid = () => randomUUID().replace(/-/g, "");

(async () => {
  const RUN = runId("custorders"); console.log(`[run ${RUN}] شروع`); await assertPortFree(PORT, "next start"); await assertPortFree(API_PORT, "API");
  const db = await freshDb(RUN.replace(/-/g, "_")); await up(db.pool, join(process.cwd(), "../db/migrations")); await seedDev(db.pool); await seedCatalog(db.pool); await seedContent(db.pool);
  const apiEnv = { ...process.env, DATABASE_URL: db.url, API_PORT: String(API_PORT), APP_ENV: "test", OTP_FIXED_CODE: "12345", OTP_RESEND_SECONDS: "0", OTP_MAX_PER_MOBILE: "1000", OTP_MAX_PER_IP: "10000", ALLOWED_ORIGINS: BASE, AUTH_SECRET: "pan-".padEnd(40, "x") };
  const api = spawnLogged(RUN, "api", "node_modules/.bin/tsx", ["src/api/server.ts"], { cwd: join(process.cwd(), ".."), env: apiEnv });
  const srv = spawnLogged(RUN, "next", "node_modules/.bin/next", ["start", "-H", "127.0.0.1", "-p", String(PORT)], { env: { ...process.env, API_PORT: String(API_PORT) } });
  const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-gpu"] });
  const section = async (name: string, fn: () => Promise<void>) => { try { await fn(); } catch (e) { check(`بخش «${name}» تا پایان اجرا نشد`, false, String(e).slice(0, 300)); await diag?.dump(`بخش ناقص: ${name}`).catch(() => {}); } };
  let fail = false;
  try {
    for (let i = 0; i < 120; i++) { try { if ((await fetch(BASE + "/api/auth/me")).status === 200) break; } catch {} await wait(500); }
    const login = async (mobile: string) => { const h = { "content-type": "application/json", origin: BASE }; await fetch(BASE + "/api/auth/otp/request", { method: "POST", headers: h, body: JSON.stringify({ mobile }) }); const r = await fetch(BASE + "/api/auth/otp/verify", { method: "POST", headers: h, body: JSON.stringify({ mobile, code: "12345" }) }); if (r.status !== 200) throw new Error("login " + r.status); const [name, ...v] = (r.headers.get("set-cookie") ?? "").split(";")[0]!.split("="); return { name: name!, value: v.join("="), header: `${name}=${v.join("=")}` }; };
    const ck = { admin: await login(M.admin), arman: await login(M.armanOwner), choob: await login(M.choobOwner), c1: await login(M.customer1) };
    const call = async (who: keyof typeof ck | null, method: string, path: string, body?: unknown) => { const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", origin: BASE, ...(who ? { cookie: ck[who].header } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); const t = await r.text(); let json: any = {}; try { json = JSON.parse(t); } catch {} return { status: r.status, json }; };

    const page = await browser.newPage(); const errs: string[] = []; page.on("pageerror", (e) => errs.push(String(e).slice(0, 200))); diag = new Diag(page, RUN);
    await page.setViewport({ width: 1280, height: 900 });
    const as = async (who: keyof typeof ck) => { await page.deleteCookie(...(await page.cookies(BASE))); await page.setCookie({ name: ck[who].name, value: ck[who].value, url: BASE }); };
    const open = async (path: string, sel: string) => { await page.goto(BASE + path, { waitUntil: "networkidle0" }); await page.waitForSelector("body[data-ready=true]", { timeout: 15000 }); await page.waitForSelector(sel, { timeout: 15000 }); };
    const until = (fn: () => Promise<boolean>, ms = 5000) => diag!.until(fn, diag!.step, ms);
    const text = () => page.evaluate(() => document.body.innerText);
    const clickText = async (sel: string, label?: string) => { const ok = await page.evaluate((s, l) => { const el = [...document.querySelectorAll<HTMLElement>(s)].find((e) => !l || e.textContent!.includes(l)); if (!el) return false; el.click(); return true; }, sel, label ?? ""); if (!ok) throw new Error("دکمه پیدا نشد: " + sel + " " + (label ?? "")); };
    const fill = async (form: string, name: string, v: string) => { await page.$eval(`${form} [name=${name}]`, (e: any) => { e.value = ""; }); await page.type(`${form} [name=${name}]`, v); };
    const dlgSubmit = async () => { await page.click("#app-dialog form[data-live-form] button[type=submit]"); };
    const dlgClosed = () => until(() => page.evaluate(() => !document.querySelector("#app-dialog[open]")));

    const sh = (n: string) => `${BASE}${n}`;
    const pub = async (path: string) => { const r = await fetch(BASE + path, { redirect: "manual" }); return { status: r.status, text: await r.text(), loc: r.headers.get("location") ?? "" }; };
    /** صفحهٔ عمومی تا ۵ثانیه کش سرور دارد (ثابت مستند)؛ به‌جای خواب ثابت، تا برقراری شرط همان عملیات نظرسنجی می‌شود. */
    const pollPub = async (path: string, ok: (r: { status: number; text: string; loc: string }) => boolean, label: string) => { let r = await pub(path); const t = Date.now(); while (!ok(r) && Date.now() - t < 7000) { await wait(200); r = await pub(path); } if (!ok(r)) await diag!.dump(`نظرسنجی ${label} برقرار نشد؛ آخرین وضعیت ${r.status} ${r.loc}`); return r; };
    const formSubmit = (f: string) => page.click(`${f} button[type=submit]`);
    const setVal = async (sel: string, v: string) => { await page.$eval(sel, (e: any, val: string) => { e.value = val; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }, v); };
    await as("admin");
    const mk = async (seller: string) => { const slug = "rem-" + uid().slice(0, 8); const r = await call("admin", "POST", "/api/panel/products", { title: "محصول مانده", category: "sofa", status: "published", price: "1000", sku: slug.toUpperCase(), onHand: 5, slug, seller, width: 100, height: 70, depth: 50, material: "چوب", color: "قهوه‌ای" }); return { slug, sku: r.json.product.sku as string }; };
    const ship0 = (await db.pool.query<any>("SELECT slug, shipping_rial s FROM sellers_sellers WHERE slug IN ('arman','choob')")).rows;
    await db.pool.query("UPDATE sellers_sellers SET deposit_enabled = 1, deposit_bp = 3000, shipping_rial = 0 WHERE slug IN ('arman','choob')");
    const pa = await mk("arman"), pc = await mk("choob");
    for (const p of [pa, pc]) await call("c1", "PUT", "/api/cart/items", { product: p.slug, sku: p.sku, qty: 1 });
    const addr = (await call("c1", "POST", "/api/me/addresses", { label: "خانه", recipient: "گیرنده", mobile: "09121234567", city: "تهران", address: "تهران، خیابان آزمون، پلاک ۱", postalCode: "1234567890" })).json.item.id;
    const o = (await call("c1", "POST", "/api/orders", { idempotencyKey: uid(), addressId: addr })).json.order; check("سفارش دو مرسولهٔ ۱۰۰۰ ریالی ساخته شد", o.total === "2000", o.total);
    const pay = async (kind: string) => { const s = await call("c1", "POST", `/api/orders/${o.id}/payments`, { kind, idempotencyKey: uid() }); const a = s.json.payment.authority; await call("c1", "POST", `/api/sandbox-gateway/${a}/decide`, { outcome: "success" }); return call(null, "POST", "/api/payments/callback", { authority: a }); };
    await pay("deposit");
    const A = (await db.pool.query<any>("SELECT id FROM orders_groups WHERE order_id=$1 AND seller_name='مبلمان آرام'", [o.id])).rows[0].id;
    const rf = await call("admin", "POST", `/api/admin/orders/${o.id}/refunds`, { groupId: A, reason: "بازپرداخت آزمون رابط", idempotencyKey: uid() }); check("بازپرداخت و لغو مرسولهٔ اول", rf.status === 201, String(rf.status));
    const dd = (await call("c1", "GET", `/api/orders/${o.id}`)).json.order; check("API: مانده ۷۰۰ و گزینهٔ پرداخت فقط ۷۰۰", dd.due === "700" && dd.total === "2000" && dd.netPaid === "300" && JSON.stringify(dd.paymentOptions) === JSON.stringify([{ kind: "remaining", amount: "700" }]), JSON.stringify({ due: dd.due, po: dd.paymentOptions }));
    await as("c1"); await page.goto(BASE + "/order?order=" + o.id, { waitUntil: "networkidle0" }); await page.waitForSelector("[data-order-due]", { timeout: 15000 });
    const due1 = await page.$eval("[data-order-due]", (e) => e.textContent!); const btn = await page.$$eval("[data-pay-kind]", (b) => b.map((x) => x.textContent));
    check("رابط مشتری: مانده ۷۰ تومان (۷۰۰ ریال) نمایش داده می‌شود", /۷۰(?!۰)/.test(due1) && !/۳۰۰|۱٬?۴۰۰/.test(due1), due1);
    check("رابط مشتری: فقط یک دکمهٔ پرداخت مانده با مبلغ ۷۰۰ ریال", btn.length === 1 && /مانده/.test(btn[0]!) && /۷۰/.test(btn[0]!), JSON.stringify(btn));
    check("رابط مشتری: خالص دریافتی ۳۰ تومان و بازگشت وجه دیده می‌شود", await page.$eval("[data-net-paid]", (e) => /۳۰/.test(e.textContent!)) && (await text()).includes("بازگشت وجه"));
    { const pr = await pay("remaining"); check("پرداخت مانده ۷۰۰ ریال موفق شد", pr.status === 200 && pr.json.payment.status === "succeeded" && pr.json.payment.amount === "700", JSON.stringify(pr.json).slice(0, 200)); }
    const d2 = (await call("c1", "GET", `/api/orders/${o.id}`)).json.order; check("API پس از پرداخت: due صفر، گزینهٔ پرداخت خالی، وضعیت پرداخت paid", d2.due === "0" && d2.paymentOptions.length === 0 && d2.paymentStatus === "paid" && d2.total === "2000" && d2.netPaid === "1000", JSON.stringify({ due: d2.due, ps: d2.paymentStatus, po: d2.paymentOptions }));
    await page.goto(BASE + "/order?order=" + o.id, { waitUntil: "networkidle0" }); await page.waitForSelector("[data-order-due]", { timeout: 15000 });
    check("رابط مشتری پس از پرداخت: مانده صفر و دکمهٔ پرداخت نیست", (await page.$eval("[data-order-due]", (e) => !/[۱-۹]/.test(e.textContent!))) && (await page.$$("[data-pay-kind]")).length === 0);
    // ── پیگیری مرسوله و مرجوعی مشتری (رابط واقعی ← API ← دیتابیس)
    {
      const rp = await mk("choob"); await call("c1", "PUT", "/api/cart/items", { product: rp.slug, sku: rp.sku, qty: 3 });
      const o3 = (await call("c1", "POST", "/api/orders", { idempotencyKey: uid(), addressId: addr })).json.order;
      const pay3 = async (kind: string) => { const st = await call("c1", "POST", `/api/orders/${o3.id}/payments`, { kind, idempotencyKey: uid() }); const a = st.json.payment.authority; await call("c1", "POST", `/api/sandbox-gateway/${a}/decide`, { outcome: "success" }); return call(null, "POST", "/api/payments/callback", { authority: a }); };
      await pay3("deposit"); await pay3("remaining");
      const G = (await db.pool.query<any>("SELECT id FROM orders_groups WHERE order_id=$1", [o3.id])).rows[0].id;
      await call("choob", "POST", `/api/panel/groups/${G}/fulfillment`, { status: "ready" });
      const sh = await call("choob", "POST", `/api/panel/groups/${G}/ship`, { carrier: "پست پیشتاز", trackingCode: "TRK12345" }); check("فروشنده مرسوله را با کد رهگیری ارسال کرد", sh.status === 201, String(sh.status));
      await call("choob", "POST", `/api/panel/groups/${G}/tracking`, { note: "رسیده به مرکز تهران" });
      await page.goto(BASE + "/order?order=" + o3.id, { waitUntil: "networkidle0" }); await page.waitForSelector("[data-tracking]", { timeout: 15000 });
      check("رابط مشتری: وضعیت ارسال، حامل، کد رهگیری و رویداد پیگیری دیده می‌شود", await page.$eval("[data-tracking]", (e) => /پست پیشتاز/.test(e.textContent!) && /رسیده به مرکز تهران/.test(e.textContent!)) && (await page.$eval("[data-tracking-code]", (e) => e.textContent)) === "TRK12345");
      check("پیش از تحویل، فرم مرجوعی نیست", (await page.$$("[data-return-form]")).length === 0);
      await call("choob", "POST", `/api/panel/groups/${G}/deliver`, {});
      await page.goto(BASE + "/order?order=" + o3.id, { waitUntil: "networkidle0" }); await page.waitForSelector("[data-return-form]", { timeout: 15000 });
      const qtySel = `[data-return-sku="${rp.sku}"]`;
      await page.click("[data-return-form] button[type=submit]"); check("مرجوعی بدون تعداد/دلیل در رابط خطا می‌دهد و چیزی ثبت نمی‌شود", await until(async () => /تعداد/.test(await page.$eval("[data-return-error]", (e) => e.textContent!))) && (await call("c1", "GET", "/api/returns")).json.returns.length === 0);
      await setVal(qtySel, "2"); await setVal("[data-return-form] [name=reason]", "کالا با توضیحات مطابقت ندارد"); await page.click("[data-return-form] button[type=submit]");
      check("درخواست مرجوعی ۲ از ۳ عدد از رابط ثبت شد و در لیست مشتری با وضعیت «در انتظار بررسی» است", await until(async () => (await page.$$("[data-return-list] li[data-return-status=requested]")).length === 1) && (await call("c1", "GET", "/api/returns")).json.returns[0].items[0].qty === 2);
      check("فرم حداکثر ۱ عدد باقی‌مانده را اجازه می‌دهد", await page.$eval(qtySel, (e: any) => e.max === "1"));
      await setVal(qtySel, "1"); { const rid = (await call("c1", "GET", "/api/returns")).json.returns[0].id; const ap = await call("choob", "POST", `/api/panel/returns/${rid}/approve`, { note: "تأیید شد" }); check("فروشنده مرجوعی را تأیید کرد", ap.status === 200, String(ap.status) + JSON.stringify(ap.json).slice(0, 120)); }
      await page.goto(BASE + "/order?order=" + o3.id, { waitUntil: "networkidle0" }); await page.waitForSelector("[data-return-list]", { timeout: 15000 });
      check("پس از تأیید فروشنده وضعیت جدید به مشتری نشان داده می‌شود", (await page.$$eval("[data-return-list] li", (l) => l.map((x) => x.getAttribute("data-return-status")))).includes("approved"));
      await setVal(qtySel, "1"); await setVal("[data-return-form] [name=reason]", "تلاش مجدد"); await page.$eval(qtySel, (e: any) => { e.max = "9"; e.value = "2"; }); await page.click("[data-return-form] button[type=submit]");
      check("مرجوعی بیش از تعداد باقی‌مانده را سرور رد می‌کند و پیام به مشتری می‌رسد", await until(async () => (await page.$eval("[data-return-error]", (e) => e.textContent!)).length > 0) && (await call("c1", "GET", "/api/returns")).json.returns.length === 1);
    }
    for (const r of ship0) await db.pool.query("UPDATE sellers_sellers SET deposit_enabled = 0, deposit_bp = NULL, shipping_rial = $2 WHERE slug = $1", [r.slug, String(r.s)]);
    check("خطای جاوااسکریپت صفحه نداشتیم", errs.length === 0, errs.join(" | "));
  } catch (e) { fail = true; console.log("✗ خطای اجرا", e); }
  finally { await browser.close(); api.kill(); srv.kill(); await db.drop().catch(() => {}); }
  const bad = results.filter((r) => !r.ok); console.log(`\ncustomer-orders: ${results.length - bad.length}/${results.length} موفق`); process.exit(fail || bad.length ? 1 : 0);
})();

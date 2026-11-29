/* آزمون مرورگر واقعی مسیر «فروشنده شوید»: لندینگ → ثبت‌نام با OTP → ۹ مرحله → ارسال → وضعیت؛ سپس تصمیم مدیر. */
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import puppeteer, { type Page } from "puppeteer-core";
import { freshDb } from "../../tests/helpers.js";
import { up } from "../../src/db/migrate.js";
import { seedDev, seedCatalog, SEED_MOBILES as SM } from "../../src/dev/seed.js";

const PORT = 3199, API_PORT = 4000, BASE = `http://127.0.0.1:${PORT}`;
const res: { name: string; ok: boolean; d?: string }[] = [];
const check = (name: string, ok: boolean, d = "") => { res.push({ name, ok, d }); console.log(ok ? "✓" : "✗", name, ok ? "" : d); };
const nid = (b: string) => { const r = [...b].reduce((n, c, i) => n + Number(c) * (10 - i), 0) % 11; return b + (r < 2 ? r : 11 - r); };
const iban = (() => { const body = "0629600000001003242001"; for (let c = 0; c < 100; c++) { const cd = String(c).padStart(2, "0"); let r = 0; for (const ch of body + "1827" + cd) r = (r * 10 + Number(ch)) % 97; if (r === 1) return "IR" + cd + body; } throw new Error(); })();
const card = (() => { for (let d = 0; d < 10; d++) { const v = "603799100000001" + d; if ([...v].reduce((n, c, k) => { const x = Number(c) * (k % 2 ? 1 : 2); return n + (x > 9 ? x - 9 : x); }, 0) % 10 === 0) return v; } throw new Error(); })();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fill(page: Page, f: Record<string, string>) {
  for (const [k, v] of Object.entries(f)) {
    const sel = `[name="${k}"]`; const t = await page.$eval(sel, (e) => (e as HTMLInputElement).type).catch(() => "");
    if (!t) continue;
    if (t === "radio") { await page.click(`${sel}[value="${v}"]`); continue; }
    if (t === "checkbox") { if (v === "1") await page.click(sel); continue; }
    await page.$eval(sel, (e) => { (e as HTMLInputElement).value = ""; });
    await page.type(sel, v);
  }
}
async function next(page: Page) { await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0", timeout: 20000 }), page.click("form[data-journey-form] button[type=submit]")]); }

(async () => {
  const db = await freshDb("e2esell"); await up(db.pool, join(process.cwd(), "../db/migrations")); await seedDev(db.pool); await seedCatalog(db.pool);
  const body = "متن نمونهٔ آزمایشی؛ حقوقی نیست.";
  await db.pool.query("INSERT INTO seller_terms_versions(id, version, status, title, body, body_hash) VALUES ($1,1,'proposed','پیشنهادی نمونه',$2,$3)", [randomUUID(), body, createHash("sha256").update(body).digest("hex")]);
  const env = { ...process.env, DATABASE_URL: db.url, API_PORT: String(API_PORT), APP_ENV: "test", OTP_FIXED_CODE: "12345", OTP_RESEND_SECONDS: "0", OTP_MAX_PER_MOBILE: "1000", OTP_MAX_PER_IP: "10000", ALLOWED_ORIGINS: BASE, AUTH_SECRET: "e2e-".padEnd(40, "x"), STORAGE_DIR: "/tmp/kh-e2e-docs" };
  const api = spawn("node_modules/.bin/tsx", ["src/api/server.ts"], { cwd: join(process.cwd(), ".."), env, stdio: "ignore" });
  const srv = spawn("node_modules/.bin/next", ["start", "-H", "127.0.0.1", "-p", String(PORT)], { stdio: "ignore", env: { ...process.env, API_PORT: String(API_PORT) } });
  const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-gpu"] });
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + "/sell")).ok && (await fetch(BASE + "/api/auth/me")).ok) break; } catch { /* هنوز بالا نیامده */ } await sleep(500); }
    const page = await browser.newPage(); await page.setViewport({ width: 1100, height: 900 });
    const pdf = "/tmp/kh-e2e.pdf"; writeFileSync(pdf, "%PDF-1.4\n%e2e\n");
    // لینک‌ها
    await page.goto(BASE + "/", { waitUntil: "networkidle0" });
    check("هدر/منو: «فروشنده شوید» لینک /sell است", await page.$$eval("a", (as) => as.filter((a) => /فروشنده شوید/.test(a.textContent || "")).every((a) => a.getAttribute("href") === "/sell")) && (await page.$$eval("a", (as) => as.some((a) => /فروشنده شوید/.test(a.textContent || "")))));
    for (const p of ["/sell", "/buying-guide", "/payment-methods", "/shipping-methods", "/faq"]) { const r = await fetch(BASE + p); check("۲۰۰ " + p, r.status === 200); }
    const html = await (await fetch(BASE + "/")).text();
    check("لینک‌های فوتر به چهار راهنما", ["/buying-guide", "/payment-methods", "/shipping-methods", "/faq"].every((h) => html.includes(`href="${h}"`)));
    check("بدون ورود: /seller/register/identity به حساب هدایت می‌شود", (await fetch(BASE + "/seller/register/identity", { redirect: "manual" })).status >= 300);
    // حساب + OTP واقعی
    await page.goto(BASE + "/seller/register/account", { waitUntil: "networkidle0" }); await sleep(800);
    await page.type("#mobile", "09125550001"); await page.click("[data-send-otp]"); await sleep(500); await page.type("#otp", "12345");
    await next(page); check("OTP واقعی پذیرفته شد و به هویت رفت", page.url().endsWith("/seller/register/identity"));
    await sleep(800);
    const mobile = "09125550001", NID = nid("123456789");
    await fill(page, { entityType: "personal", firstName: "نمونه", lastName: "آزمایشی", nationalId: "1234567890" });
    await page.click("form[data-journey-form] button[type=submit]"); await sleep(1500);
    check("کد ملی نامعتبر در سرور رد می‌شود و در همان صفحه می‌ماند", page.url().endsWith("/identity"));
    await fill(page, { nationalId: NID }); await next(page);
    check("→ فروشگاه", page.url().endsWith("/store")); await sleep(600);
    await fill(page, { storeName: "کارگاه آزمایشی", storeSlug: "e2e-shop", storeDescription: "توضیح آزمایشی برای فروشگاه نمونه", activityType: "تولیدکننده", productCategory: "مبلمان" });
    await page.select("[name=activityType]", await page.$eval("[name=activityType]", (e) => (e as HTMLSelectElement).options?.[1]?.value ?? "")).catch(() => undefined);
    await next(page); check("→ نشانی‌ها", page.url().endsWith("/locations")); await sleep(600);
    await page.evaluate(() => { for (const n of ["locationType", "province", "city"]) { const e = document.querySelector(`[name=${n}]`) as HTMLSelectElement | null; if (e && e.tagName === "SELECT" && !e.value) e.selectedIndex = 1; } });
    await fill(page, { landline: "02112345678", contactMobile: mobile, postalCode: "4567891234", unit: "۱", businessAddress: "نشانی آزمایشی", workingHours: "۹ تا ۱۷" });
    await page.evaluate(() => { const e = document.querySelector("[name=locationType]") as HTMLInputElement; if (e && e.type === "radio") e.click(); });
    await page.click("form[data-journey-form] button[type=submit]"); await sleep(1500);
    if (!page.url().endsWith("/bank")) { await page.evaluate(() => { for (const n of ["province", "city", "locationType"]) { const e = document.querySelector(`[name=${n}]`) as HTMLInputElement; if (e && !e.value) e.value = e.tagName === "SELECT" ? ((e as unknown as HTMLSelectElement).options[1]?.value ?? "تهران") : "تهران"; } }); await page.click("form[data-journey-form] button[type=submit]"); await sleep(1500); }
    check("→ بانک", page.url().endsWith("/bank"), await page.$eval(".form-summary", (e) => e.textContent || "").catch(() => ""));
    await fill(page, { bankOwner: "نمونه آزمایشی", bankName: "بانک نمونه", iban, accountNo: "1234567890", cardNo: card });
    await next(page).catch(() => undefined); check("→ مدارک", page.url().endsWith("/documents"));
    await sleep(600);
    const up1 = await page.$("#personalIdentity") as import("puppeteer-core").ElementHandle<HTMLInputElement> | null; if (up1) await up1.uploadFile(pdf);
    await next(page).catch(() => undefined); check("→ عملیات", page.url().endsWith("/operations")); await sleep(600);
    await fill(page, { preparationDays: "3", coverage: "سراسر ایران", shippingType: "ترکیبی", shippingPolicy: "تعرفه بر اساس مقصد", installation: "ارائه نمی‌شود", warranty: "گارانتی دوازده ماهه با پیگیری تلفنی", returnsContact: "نمونه", returnsMobile: mobile });
    await next(page).catch(() => undefined); check("→ شرایط", page.url().endsWith("/terms")); await sleep(600);
    check("صفحهٔ شرایط وضعیت «متن نهایی منتشر نشده» را صادقانه نشان می‌دهد", (await page.evaluate(() => document.body.innerText)).includes("پیش‌نویس پیشنهادی"));
    await next(page).catch(() => undefined); check("→ بازبینی", page.url().endsWith("/review")); await sleep(800);
    const txt = await page.content(); check("بازبینی: کد ملی/شبا نقاب‌دار است و مقدار کامل در HTML نیست", !txt.includes(NID) && !txt.includes(iban) && txt.includes("•••"));
    await fill(page, { confirmAccuracy: "1", confirmReview: "1" }); await next(page).catch(() => undefined);
    check("→ وضعیت: ارسال‌شده", page.url().endsWith("/status") && (await page.content()).includes("ارسال‌شده"));
    // مدیر
    const h = { "content-type": "application/json", origin: BASE };
    await fetch(BASE + "/api/auth/otp/request", { method: "POST", headers: h, body: JSON.stringify({ mobile: SM.admin }) });
    const lr = await fetch(BASE + "/api/auth/otp/verify", { method: "POST", headers: h, body: JSON.stringify({ mobile: SM.admin, code: "12345" }) });
    const ck = (lr.headers.get("set-cookie") ?? "").split(";")[0]!; const ah = { ...h, cookie: ck };
    const list = await (await fetch(BASE + "/api/admin/seller-applications", { headers: ah })).json() as any;
    check("ادمین پرونده را در لیست می‌بیند", list.total === 1);
    const id = list.items[0].id; let ver = (await (await fetch(BASE + `/api/admin/seller-applications/${id}`, { headers: ah })).json() as any).application.version;
    const dec = async (action: string, extra = {}) => { const r = await fetch(BASE + `/api/admin/seller-applications/${id}/decision`, { method: "POST", headers: ah, body: JSON.stringify({ action, expectedVersion: ver, ...extra }) }); const j = await r.json() as any; if (r.ok) ver = (await (await fetch(BASE + `/api/admin/seller-applications/${id}`, { headers: ah })).json() as any).application.version; return r.status; };
    await dec("start_review"); check("درخواست اصلاح", (await dec("request_changes", { publicMessage: "عکس محل کار را اضافه کن" })) === 200);
    await page.goto(BASE + "/seller/register/status", { waitUntil: "networkidle0" }); await sleep(800);
    check("متقاضی پیام عمومی مدیر را می‌بیند", (await page.content()).includes("عکس محل کار را اضافه کن"));

    // رابط مدیر
    const ap = await browser.newPage(); await ap.setViewport({ width: 1200, height: 900 });
    await ap.setCookie({ name: ck.split("=")[0]!, value: ck.split("=").slice(1).join("="), url: BASE });
    await ap.goto(BASE + "/admin/sellers", { waitUntil: "networkidle0" }); await sleep(1200);
    const rows = await ap.$$eval("[data-sellers-body] tr", (r) => r.length); const txt1 = await ap.evaluate(() => document.body.innerText);
    check("/admin/sellers: جدول از API واقعی و بدون دادهٔ نمونهٔ کیت", rows >= 3 && !txt1.includes("اطلاعات نمونهٔ طراحی") &&  (await ap.$eval("[data-sellers-body]", (e) => e.textContent || "")).includes("arman"), "rows=" + rows);
    await ap.type("[data-seller-search]", "arman"); await sleep(1200);
    check("جست‌وجوی سروری فیلتر می‌کند", (await ap.$$eval("[data-sellers-body] tr", (r) => r.length)) === 1);
    await ap.click("[data-sellers-body] [data-sel]"); await sleep(300);
    check("نوار ویرایش گروهی با انتخاب باز می‌شود", await ap.$eval("[data-bulkbar]", (e) => !(e as HTMLElement).hidden));
    await Promise.all([ap.waitForNavigation({ waitUntil: "networkidle0" }), ap.click("[data-open-bulk]")]); await sleep(800);
    await ap.select("[name=bulkCommissionMode]", "custom"); await ap.$eval("[name=bulkCommission]", (e) => { (e as HTMLInputElement).value = "5"; });
    await ap.type("#bulkReason", "آزمون مرورگر"); await ap.click("[data-preview-bulk]"); await sleep(1200);
    check("پیش‌نمایش گروهی نمایش داده می‌شود", await ap.$eval("[data-bulk-preview]", (e) => !(e as HTMLElement).hidden));
    await ap.click("#confirmBulk"); await ap.click("[data-apply-bulk]"); await sleep(1200);
    const after = await (await fetch(BASE + "/api/admin/sellers/search?q=arman", { headers: ah })).json() as any;
    check("اعمال گروهی روی پایگاه داده اثر کرد (۵٪)", after.items[0].commissionBp === 500, JSON.stringify(after.items[0]));
    await ap.goto(BASE + "/admin/sellers/applications", { waitUntil: "networkidle0" }); await sleep(1200);
    { const n = await ap.$$eval("tbody tr", (r) => r.length), c = await ap.evaluate(() => document.body.innerText); check("/admin/sellers/applications: ردیف واقعی", n === 1 && !c.includes("DEMO-10"), "rows=" + n + " demo=" + c.includes("DEMO-10")); }
    await ap.goto(BASE + `/admin/sellers/applications/${id}`, { waitUntil: "networkidle0" }); await sleep(1500);
    const rv = await ap.evaluate(() => document.body.innerText);
    check("صفحهٔ بررسی: داده واقعی و حساس نقاب‌دار", rv.includes("کارگاه آزمایشی") && !rv.includes(NID) && !rv.includes(iban) && rv.includes("•••"));
    const nonAdmin = await fetch(BASE + "/admin/sellers", { redirect: "manual", headers: { cookie: "" } }); check("بدون ورود: /admin/sellers هدایت می‌شود", nonAdmin.status >= 300);

    // ── قرارداد منتشرشده: نمایش متن واقعی و مسیر مثبت پذیرش، با تغییر نسخه بین دیدن و پذیرفتن ──
    {
      await db.pool.query("INSERT IGNORE INTO iam_users(id, mobile, display_name) VALUES (UUID(), '09125559999', 'مدیر دوم آزمون')");
      await db.pool.query("INSERT IGNORE INTO iam_user_roles(user_id, role) SELECT id, 'admin' FROM iam_users WHERE mobile = '09125559999'");
      await fetch(BASE + "/api/auth/otp/request", { method: "POST", headers: h, body: JSON.stringify({ mobile: "09125559999" }) });
      const l2 = await fetch(BASE + "/api/auth/otp/verify", { method: "POST", headers: h, body: JSON.stringify({ mobile: "09125559999", code: "12345" }) });
      const ah2 = { ...h, cookie: (l2.headers.get("set-cookie") ?? "").split(";")[0]! };
      const publish = async (title: string, text: string) => {
        const v = (await (await fetch(BASE + "/api/admin/seller-terms", { method: "POST", headers: ah, body: JSON.stringify({ title, body: text }) })).json() as any).version;
        await fetch(BASE + `/api/admin/seller-terms/${v.id}/owner-approve`, { method: "POST", headers: ah2, body: JSON.stringify({ bodyHash: v.bodyHash }) });
        const p = await fetch(BASE + `/api/admin/seller-terms/${v.id}/publish`, { method: "POST", headers: ah, body: JSON.stringify({ bodyHash: v.bodyHash, reason: "آزمون مرورگر" }) });
        return { v, status: p.status };
      };
      const t2 = await publish("شرایط همکاری — نمونهٔ آزمون", "ماده ۱ — این متن فقط نمونهٔ آزمایشی است و حقوقی نیست.\nماده ۲ — <script>window.__xss=1</script> متن اسکریپت‌نما");
      check("نسخهٔ ۲ با تأیید نفر دوم منتشر شد", t2.status === 200);
      const ctx = await browser.createBrowserContext(); const tp = await ctx.newPage(); await tp.setViewport({ width: 1100, height: 900 });
      let dialogs = 0; tp.on("dialog", async (d) => { dialogs++; await d.dismiss(); });
      await tp.goto(BASE + "/seller/register/account", { waitUntil: "networkidle0" }); await sleep(800);
      await tp.type("#mobile", "09125550002"); await tp.click("[data-send-otp]"); await sleep(500); await tp.type("#otp", "12345");
      await next(tp); await sleep(500);
      await tp.goto(BASE + "/seller/register/terms", { waitUntil: "networkidle0" }); await sleep(1000);
      const vis = await tp.evaluate(() => document.querySelector("[data-terms-body]")?.textContent ?? "");
      check("متن کامل قرارداد منتشرشده نمایش داده می‌شود", vis.includes("ماده ۱") && vis.includes("window.__xss=1"), vis.slice(0, 80));
      check("متن قرارداد امن رندر می‌شود (اسکریپت اجرا نمی‌شود)", (await tp.evaluate(() => (window as any).__xss)) === undefined && dialogs === 0);
      check("برچسب «نهایی» و شناسهٔ متن دیده می‌شود", (await tp.evaluate(() => document.body.innerText)).includes("منتشر شده است") && !(await tp.evaluate(() => document.body.innerText)).includes("(پیش‌نویس)"));
      // نسخهٔ جدید بین دیدن و پذیرفتن
      await publish("شرایط همکاری — نمونهٔ آزمون ۳", "ماده ۱ — نسخهٔ سوم آزمایشی؛ حقوقی نیست.");
      await tp.click("#acceptTerms"); await tp.click("#acceptPrivacy"); await tp.click("form[data-journey-form] button[type=submit]"); await sleep(1500);
      const accN = async () => Number((await db.pool.query<{ n: number }>("SELECT COUNT(*) AS n FROM seller_terms_acceptances")).rows[0]!.n);
      check("پذیرش نسخهٔ کهنه رد شد و چیزی ثبت نشد", tp.url().endsWith("/terms") && (await accN()) === 0, tp.url());
      check("متن تازه جایگزین شد و باید دوباره پذیرفت", (await tp.evaluate(() => document.querySelector("[data-terms-body]")?.textContent ?? "")).includes("نسخهٔ سوم آزمایشی"));
      await tp.evaluate(() => { for (const id of ["acceptTerms", "acceptPrivacy"]) { const c = document.getElementById(id) as HTMLInputElement; if (!c.checked) c.click(); } });
      await next(tp).catch(() => undefined); await sleep(500);
      const acc = (await db.pool.query<{ body_hash: string; h: string }>("SELECT a.body_hash, v.body_hash AS h FROM seller_terms_acceptances a JOIN seller_terms_versions v ON v.id = a.terms_version_id WHERE v.status = 'published'")).rows;
      check("پذیرش مثبت: ردیف شواهد با hash نسخهٔ منتشرشده ثبت شد", acc.length === 1 && acc[0]!.body_hash === acc[0]!.h, JSON.stringify(acc));
      check("پس از پذیرش به بازبینی می‌رود", tp.url().endsWith("/review"), tp.url());
      await ctx.close();
    }
  } finally { await browser.close(); api.kill(); srv.kill(); await db.drop(); }
  const bad = res.filter((r) => !r.ok); console.log(`\n${res.length - bad.length}/${res.length} ✓`); process.exit(bad.length ? 1 : 0);
})();

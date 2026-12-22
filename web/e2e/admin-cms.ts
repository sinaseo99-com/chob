/* آزمون مرورگر واقعی پنل مدیر برای محتوا/سئو/رسانه/منو/کوپن/تنظیمات/آمادگی (فرم‌های واقعی → API → دیتابیس → سایت عمومی). */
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
  const RUN = runId("admincms"); console.log(`[run ${RUN}] شروع`); await assertPortFree(PORT, "next start"); await assertPortFree(API_PORT, "API");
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

    // ── مقاله: ساخت، انتشار، نمایش عمومی، لغو انتشار
    await section("مقاله: ساخت، انتشار، نمایش عمومی، لغو انتشار", async () => {
    await open("/admin/posts/new", "form[data-la-form=article]");
    await setVal("form[name], form [name=title]", "مقالهٔ آزمون پنل"); await setVal("form [name=slug]", "e2e-post"); await setVal("form [name=excerpt]", "خلاصهٔ آزمون"); await setVal("form [name=body]", "## بخش اول\n\nمتن آزمون مقاله."); await setVal("form [name=status]", "published");
    await formSubmit("form[data-la-form=article]"); check("ذخیرهٔ مقاله از فرم و رفتن به ویرایش", await until(async () => page.url().includes("/admin/posts/edit?id=")));
    let r1 = await pub("/blog/e2e-post"); check("مقالهٔ منتشرشده در سایت عمومی (HTML اولیه)", r1.status === 200 && r1.text.includes("مقالهٔ آزمون پنل") && r1.text.includes("متن آزمون مقاله"), String(r1.status));
    await open("/admin/posts", "[data-live-admin] table"); await clickText("button[data-la=unpub]"); await until(async () => (await pub("/blog/e2e-post")).status === 404);
    check("لغو انتشار: مسیر عمومی ۴۰۴", (await pub("/blog/e2e-post")).status === 404);
    await clickText("button[data-la=pub]"); await until(async () => (await pub("/blog/e2e-post")).status === 200); check("انتشار مجدد از دکمهٔ لیست", (await pub("/blog/e2e-post")).status === 200);
    // تغییر نامک → ریدایرکت خودکار ۳۰۱
    await open("/admin/posts", "[data-live-admin] table"); const href = await page.$eval("[data-live-admin] a[href*='/admin/posts/edit?id=']", (a) => a.getAttribute("href")!); await open(href, "form[data-la-form=article]");
    await setVal("form [name=slug]", "e2e-post-renamed"); await formSubmit("form[data-la-form=article]"); await until(async () => (await pub("/blog/e2e-post-renamed")).status === 200); await wait(3500);
    const oldp = await pub("/blog/e2e-post"); check("تغییر نامک: ریدایرکت ۳۰۱ خودکار از نشانی قدیمی", oldp.status === 301 && oldp.loc.endsWith("/blog/e2e-post-renamed"), `${oldp.status} ${oldp.loc}`);
    // تعارض نسخه: ذخیرهٔ فرم کهنه رد می‌شود
    await open(href, "form[data-la-form=article]"); const stale = await page.$eval("form[data-la-form=article]", (f: any) => f.dataset.version); await call("admin", "GET", "/api/admin/content/articles");
    const aid = new URL(sh(href)).searchParams.get("id")!; const cur = (await call("admin", "GET", `/api/admin/content/articles/${aid}`)).json;
    await call("admin", "PUT", `/api/admin/content/articles/${aid}`, { expectedVersion: cur.version, data: { slug: cur.slug, title: "تغییر هم‌زمان", excerpt: cur.excerpt, body: cur.body, authorId: cur.authorId, category: cur.category, status: "published", publishAt: null, coverMediaId: null, seoTitle: "", seoDescription: "", noindex: false, canonical: null } });
    await formSubmit("form[data-la-form=article]"); check("ذخیرهٔ هم‌زمان با نسخهٔ کهنه رد می‌شود (تعارض نسخه)", await until(async () => !(await page.$eval("[data-form-error]", (e: any) => e.hidden))) && Number(stale) === cur.version);

    });
    // ── صفحهٔ بلوکی با سازنده
    await section("صفحهٔ بلوکی با سازنده", async () => {
    await open("/admin/pages/new", "form[data-la-form=page]");
    await setVal("form [name=title]", "صفحهٔ آزمون"); await setVal("form [name=slug]", "e2e-page"); await setVal("form [name=status]", "published");
    await page.click("button[data-la=badd][data-t=text]"); await page.waitForSelector("fieldset[data-block=text]"); await setVal("fieldset[data-block=text] [name=heading]", "عنوان بلوک"); await setVal("fieldset[data-block=text] [name=body]", "متن بلوک آزمون");
    await page.click("button[data-la=badd][data-t=cta]"); await page.waitForSelector("fieldset[data-block=cta]"); await setVal("fieldset[data-block=cta] [name=label]", "برو به دسته‌ها"); await setVal("fieldset[data-block=cta] [name=href]", "/category");
    await page.click("fieldset[data-block=cta] button[data-la=bup]"); check("جابه‌جایی بلوک (بالا)", await page.$eval("[data-blocks] fieldset", (e) => (e as HTMLElement).dataset.block) === "cta");
    await formSubmit("form[data-la-form=page]"); await until(async () => page.url().includes("/admin/pages/edit?id=")); await page.waitForSelector("form[data-la-form=page]");
    const pg = await pub("/e2e-page"); check("صفحهٔ بلوکی عمومی شد و ترتیب/متن بلوک‌ها در HTML اولیه است", pg.status === 200 && pg.text.includes("متن بلوک آزمون") && pg.text.indexOf('data-block="cta"') > 0 && pg.text.indexOf('data-block="cta"') < pg.text.indexOf('data-block="text"'), `${pg.status} cta@${pg.text.indexOf('data-block="cta"')} text@${pg.text.indexOf('data-block="text"')}`);
    await setVal("form [name=slug]", "admin"); await formSubmit("form[data-la-form=page]"); check("نامک رزرو (admin) رد می‌شود", await until(async () => !(await page.$eval("[data-form-error]", (e: any) => e.hidden))));

    });
    // ── دیدگاه
    await section("دیدگاه", async () => {
    const sofa = (await db.pool.query<{ slug: string }>("SELECT slug FROM content_articles WHERE slug = 'sofa-guide'")).rows[0]!.slug;
    const cm = await call("c1", "POST", `/api/content/articles/${sofa}/comments`, { body: "دیدگاه آزمون پنل" }); check("ثبت دیدگاه مشتری (در انتظار)", cm.status === 201, String(cm.status));
    await open("/admin/comments", "[data-live-admin] table"); await clickText("button[data-la=cmod]", "تأیید"); check("تأیید دیدگاه از UI و ماندگاری در دیتابیس", await until(async () => Number(((await db.pool.query<any>("SELECT COUNT(*) AS n FROM content_comments WHERE status='approved'")).rows[0]).n) === 1));

    });
    // ── ریدایرکت از UI
    await section("ریدایرکت از UI", async () => {
    await open("/admin/seo/redirects", "form[data-la-form=redirect]"); await setVal("form [name=from]", "/old-e2e"); await setVal("form [name=to]", "/blog/sofa-guide"); await formSubmit("form[data-la-form=redirect]");
    await until(async () => (await pub("/old-e2e")).status === 301); const rd = await pub("/old-e2e"); check("ریدایرکت ثبت‌شده از UI اجرا می‌شود", rd.status === 301 && rd.loc.endsWith("/blog/sofa-guide"), `${rd.status}`);
    await setVal("form [name=from]", "/blog/sofa-guide"); await setVal("form [name=to]", "/old-e2e"); await formSubmit("form[data-la-form=redirect]"); check("ثبت ریدایرکتِ حلقه‌ساز رد می‌شود", await until(async () => !(await page.$eval("[data-form-error]", (e: any) => e.hidden))));
    await open("/admin/seo/redirects", "[data-live-admin] table"); await diag!.op(/\/api\/admin\/seo\/redirects\/[^/]+\/active$/, "POST", () => clickText("button[data-la=ract]", "غیرفعال")); check("غیرفعال‌سازی ریدایرکت (پس از انقضای کش ۵ثانیه‌ای) اجرای آن را متوقف می‌کند", (await pollPub("/old-e2e", (r) => r.status === 404, "ریدایرکت غیرفعال")).status === 404);

    });
    // ── نامک فارسی: نشانی کدگذاری‌شده، canonical، ریدایرکت پس از تغییر نامک، نامک نامعتبر
    await section("نامک فارسی: نشانی کدگذاری‌شده، canonical، ریدایرکت پس از تغییر نامک، نامک نامعتبر", async () => {
    {
      const fa = "راهنمای-مبل-" + Date.now().toString(36), fa2 = fa + "-جدید", enc = (x: string) => encodeURIComponent(x);
      const cr = await call("admin", "POST", "/api/admin/content/articles", { slug: fa, title: "مقالهٔ نامک فارسی", body: "متن فارسی آزمون", status: "published" });
      check("مقاله با نامک فارسی ساخته شد", cr.status === 201, JSON.stringify(cr.json));
      const r = await pub(`/blog/${enc(fa)}`);
      check("نشانی درصدکدگذاریِ نامک فارسی صفحهٔ عمومی را باز می‌کند", r.status === 200 && r.text.includes("مقالهٔ نامک فارسی"), String(r.status));
      const canon = /<link rel="canonical" href="([^"]+)"/.exec(r.text)?.[1] ?? "";
      check("canonical درصدکدگذاری‌شده و بدون نویسهٔ فارسی خام است", canon.endsWith(`/blog/${enc(fa)}`) && !/[\u0600-\u06FF]/.test(canon), canon);
      const arab = await pub(`/blog/${enc(fa.replace(/ی/g, "ي"))}`);
      check("شکل غیرکانونی (ي عربی) ۳۰۸/۳۰۱ به نشانی کانونی می‌رود", [301, 308].includes(arab.status) && decodeURIComponent(arab.loc).endsWith(`/blog/${fa}`), `${arab.status} ${arab.loc}`);
      const aid2 = cr.json.id as string; const cur2 = (await call("admin", "GET", `/api/admin/content/articles/${aid2}`)).json;
      await call("admin", "PUT", `/api/admin/content/articles/${aid2}`, { expectedVersion: cur2.version, data: { slug: fa2, title: cur2.title, excerpt: cur2.excerpt ?? "", body: cur2.body, authorId: cur2.authorId ?? null, category: cur2.category, status: "published", publishAt: null, coverMediaId: null, seoTitle: "", seoDescription: "", noindex: false, canonical: null } });
      const old2 = await pollPub(`/blog/${enc(fa)}`, (r) => r.status === 301, "ریدایرکت نامک فارسی");
      check("تغییر نامک فارسی: ریدایرکت ۳۰۱ از نشانی کدگذاری‌شدهٔ قدیمی", old2.status === 301 && decodeURIComponent(old2.loc).endsWith(`/blog/${fa2}`), `${old2.status} ${old2.loc}`);
      check("نامک نامعتبر در مسیر عمومی ۴۰۴ می‌دهد", (await pub(`/blog/${enc("مبل زیر")}`)).status === 404 && (await pub("/blog/a%2Fb")).status === 404);
      const pg = await call("admin", "POST", "/api/admin/content/pages", { slug: "درباره-ما-" + Date.now().toString(36), title: "درباره ما آزمون", blocks: [{ type: "text", body: "متن صفحهٔ فارسی" }], status: "published" });
      const pr = await pub(`/${enc(pg.json.slug)}`); check("صفحهٔ بلوکی با نامک فارسی عمومی است", pg.status === 201 && pr.status === 200 && pr.text.includes("متن صفحهٔ فارسی"), `${pg.status} ${pr.status}`);
    }

    });
    // ── مانیتور ۴۰۴ با بازدید واقعی مرورگر
    await section("مانیتور ۴۰۴ با بازدید واقعی مرورگر", async () => {
    await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && /\/api\/seo\/404$/.test(r.url()), { timeout: 15000 }), page.goto(BASE + "/missing-e2e-zzz", { waitUntil: "load" })]);
    await open("/admin/seo/404", "[data-live-admin]"); check("مسیر ۴۰۴ بازدیدشده در مانیتور دیده می‌شود", await until(async () => (await text()).includes("/missing-e2e-zzz")));
    await clickText("button[data-la=n404]", "نادیده"); check("نادیده‌گرفتن ۴۰۴ ماندگار است", await until(async () => (await db.pool.query<any>("SELECT status FROM seo_404 WHERE path='/missing-e2e-zzz'")).rows[0]?.status === "ignored"));

    });
    // ── رسانه
    await section("رسانه", async () => {
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"); const { writeFileSync } = await import("node:fs"); writeFileSync("/tmp/e2e-pixel.png", png);
    await open("/admin/media", "form[data-la-form=media]"); const inputEl = await page.$("form[data-la-form=media] input[type=file]"); await inputEl!.uploadFile("/tmp/e2e-pixel.png"); await setVal("form[data-la-form=media] [name=alt]", "پیکسل آزمون"); await formSubmit("form[data-la-form=media]");
    check("بارگذاری تصویر: در کتابخانه و دیتابیس", await until(async () => (await text()).length > 0 && Number(((await db.pool.query<any>("SELECT COUNT(*) AS n FROM media_files WHERE alt='پیکسل آزمون'")).rows[0]).n) === 1));
    const mid = (await db.pool.query<{ id: string }>("SELECT id FROM media_files LIMIT 1")).rows[0]!.id; const mf = await fetch(`${BASE}/api/files/media/${mid}`); check("فایل رسانه عمومی سرو می‌شود (image/png)", mf.status === 200 && (mf.headers.get("content-type") ?? "").includes("image/png"));
    await call("admin", "POST", "/api/admin/media", { contentBase64: Buffer.from("not an image at all").toString("base64"), alt: "x", name: "x.png" }).then((r) => check("فایل غیرتصویر رد می‌شود (۴۱۵)", r.status === 415, String(r.status)));

    });
    // ── منو
    await section("منو", async () => {
    await open("/admin/appearance/menus?loc=header", "form[data-la-form=menu]"); await page.click("button[data-la=madd]"); await setVal("[data-menu-row] [name=label]", "مجلهٔ آزمون"); await setVal("[data-menu-row] [name=href]", "/blog"); await formSubmit("form[data-la-form=menu]");
    check("منوی سرصفحه ذخیره و از API عمومی خوانده می‌شود", await until(async () => ((await call(null, "GET", "/api/content/menus/header")).json.items ?? []).some((i: any) => i.label === "مجلهٔ آزمون")));
    { const home = await pollPub("/", (r) => r.text.includes('href="/blog">مجلهٔ آزمون</a>'), "منوی سرصفحه در HTML"); check("منوی ذخیره‌شده در HTML اولیهٔ سرصفحهٔ عمومی اعمال شد", home.text.includes('href="/blog">مجلهٔ آزمون</a>'), String(home.status)); check("منوی پاورقی (seed) در HTML عمومی است و لینک «فروشنده شوید» به /sell می‌رود", home.text.includes('href="/faq">پرسش‌های پرتکرار</a>') && home.text.includes('href="/sell">فروشنده شوید')); }
    await setVal("[data-menu-row] [name=href]", "javascript:alert(1)"); await formSubmit("form[data-la-form=menu]"); check("نشانی خطرناک (javascript:) در منو رد می‌شود", await until(async () => !(await page.$eval("[data-form-error]", (e: any) => e.hidden))));

    });
    // ── تنظیمات سیاستی
    await section("تنظیمات سیاستی", async () => {
    await open("/admin/settings", "form[data-la-form=setting]"); await setVal("form[data-key=settlement_hold_days] [name=value]", "3"); await page.click("form[data-key=settlement_hold_days] button[data-confirm='0']");
    const sHold = async () => (await call("admin", "GET", "/api/admin/settings")).json.settings.find((s: any) => s.key === "settlement_hold_days");
    await until(async () => (await sHold()).proposed?.value === "3");
    check("ذخیرهٔ پیشنهادی: پیشنهاد ثبت شد ولی مقدار جاری تغییر نکرد (نسخه‌ها مستقل‌اند)", (await sHold()).proposed?.value === "3" && (await sHold()).value !== "3");
    await page.waitForSelector("form[data-key=settlement_hold_days]"); await page.click("form[data-key=settlement_hold_days] button[data-confirm='1']");
    check("تأیید و اعمال: وضعیت confirmed با نسخهٔ بالاتر", await until(async () => { const s = (await call("admin", "GET", "/api/admin/settings")).json.settings.find((x: any) => x.key === "settlement_hold_days"); return s.status === "confirmed" && s.version >= 2; }));

    });
    // ── کوپن
    await section("کوپن", async () => {
    await open("/admin/coupons", "[data-live-admin]"); await page.click("button[data-la=cnew]"); await page.waitForSelector("#app-dialog form[data-la-form=coupon]");
    await setVal("#app-dialog [name=code]", "E2E10"); await setVal("#app-dialog [name=title]", "کوپن آزمون"); await setVal("#app-dialog [name=value]", "10"); await page.click("#app-dialog form button[type=submit]");
    check("کوپن درصدی ۱۰٪ ساخته شد (۱۰۰۰ صدم‌درصد در سرور) و در لیست است", await until(async () => (await call("admin", "GET", "/api/panel/coupons")).json.coupons.some((c: any) => c.code === "E2E10" && c.value === "1000")) && await until(async () => (await text()).includes("E2E10")), (await page.evaluate(() => document.querySelector("#app-dialog [data-form-error]")?.textContent ?? "no-dialog-error")) + " | " + JSON.stringify((await call("admin", "GET", "/api/panel/coupons")).json).slice(0, 300));

    });
    // ── آمادگی انتشار و صفحه‌های وصل‌نشده
    await section("آمادگی انتشار و صفحه‌های وصل‌نشده", async () => {
    await open("/admin/readiness", "[data-live-admin] table"); { const tt = await text(); check("آمادگی انتشار از سرور: sandbox پرداخت/پیامک و هویت تجاری تنظیم‌نشده", tt.includes("sandbox") && tt.includes("تنظیم‌نشده") && (await page.$$("main input[type=checkbox]")).length === 0, tt.slice(0, 400)); }
    await page.goto(BASE + "/admin/modules", { waitUntil: "networkidle0" }); await page.waitForSelector("body[data-ready=true]"); await page.waitForSelector("[data-module=catalog]", { timeout: 10000 });
    check("صفحهٔ وصل‌شده (modules) دیگر برچسب «وصل‌نیست» ندارد", await page.evaluate(() => !document.querySelector("[data-unwired]")));
    // منطق برچسب هنوز کار می‌کند: همان اسکریپت با مسیر ناشناخته (که وصل نیست) دوباره اجرا می‌شود
    await page.evaluate(async () => { (window as any).PANEL_CONFIG.route = "admin/zz-unwired"; await new Promise<void>((res, rej) => { const s = document.createElement("script"); s.src = "/panels/live-admin.js?x=" + Date.now(); s.onload = () => res(); s.onerror = () => rej(new Error("load")); document.body.append(s); }); });
    check("صفحهٔ وصل‌نشده برچسب «به سرور وصل نیست» دارد", await page.waitForSelector("[data-unwired]", { timeout: 8000 }).then(() => true, () => false), await page.evaluate(() => (document.querySelector("main")?.innerText ?? "").slice(0, 300) + " route=" + (window as any).PANEL_CONFIG?.route));
    });
    // ── گزینه‌های خالی فرم‌ها (بدون نویسنده/تصویر/برند/فروشنده/رسانهٔ بلوک) از رابط واقعی
    await section("گزینه‌های خالی فرم‌ها", async () => {
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
    const up = await call("admin", "POST", "/api/admin/media", { contentBase64: png.toString("base64"), alt: "تصویر فرم", name: "form.png" }); const mediaId = up.json.id as string;
    const authors = (await call("admin", "GET", "/api/admin/content/authors")).json.authors ?? []; const authorId = authors[0]?.id as string | undefined;
    check("پیش‌نیاز: رسانه و نویسنده برای آزمون فرم موجود است", up.status === 201 && !!mediaId && !!authorId, `${up.status} ${authorId}`);
    const artBy = async (slug: string) => (await db.pool.query<any>("SELECT author_id, cover_media_id FROM content_articles WHERE slug=$1", [slug])).rows[0];
    // ۱) مقاله بدون نویسنده و بدون تصویر
    await open("/admin/posts/new", "form[data-la-form=article]");
    await setVal("form [name=title]", "مقاله بدون نویسنده"); await setVal("form [name=slug]", "e2e-no-author"); await setVal("form [name=body]", "متن"); await setVal("form [name=status]", "draft");
    check("گزینهٔ «بدون نویسنده/تصویر» مقدار خالی دارد (نه متن دسترس‌پذیری)", await page.$$eval("form[data-la-form=article] select[name=authorId] option, form[data-la-form=article] select[name=coverMediaId] option", (o) => (o as HTMLOptionElement[]).filter((x) => /بدون/.test(x.textContent!)).every((x) => x.value === "")));
    await formSubmit("form[data-la-form=article]"); check("مقاله بدون نویسنده و بدون تصویر ذخیره شد", await until(async () => page.url().includes("/admin/posts/edit?id=")), page.url());
    { const r = await artBy("e2e-no-author"); check("در پایگاه داده نویسنده و تصویر null است", !!r && r.author_id === null && r.cover_media_id === null, JSON.stringify(r)); }
    // ۲) مقاله با نویسنده و تصویر
    await open("/admin/posts/new", "form[data-la-form=article]");
    await setVal("form [name=title]", "مقاله با نویسنده"); await setVal("form [name=slug]", "e2e-with-author"); await setVal("form [name=body]", "متن"); await setVal("form [name=status]", "draft"); await setVal("form [name=authorId]", authorId!); await setVal("form [name=coverMediaId]", mediaId);
    await formSubmit("form[data-la-form=article]"); check("مقاله با نویسنده و تصویر ذخیره شد", await until(async () => page.url().includes("/admin/posts/edit?id=")), page.url());
    { const r = await artBy("e2e-with-author"); check("در پایگاه داده نویسنده و تصویر ثبت شد", !!r && r.author_id === authorId && r.cover_media_id === mediaId, JSON.stringify(r)); }
    // ۳) سرور مقدار خراب را همچنان رد می‌کند
    { const bad = await call("admin", "POST", "/api/admin/content/articles", { slug: "e2e-bad-author", title: "x", body: "y", authorId: '<span class="sr-only">عملیات</span>' }); check("سرور authorId خراب را رد می‌کند (۴۰۰)", bad.status === 400, String(bad.status)); }
    // ۴) محصول بدون برند
    { const slug = (await db.pool.query<{ slug: string }>("SELECT slug FROM catalog_products ORDER BY slug LIMIT 1")).rows[0]!.slug; await open(`/admin/products/edit?id=${encodeURIComponent(slug)}`, "form[data-la-form=ptax]");
      check("گزینهٔ «بدون برند» مقدار خالی دارد", await page.$$eval("form[data-la-form=ptax] select[name=brand] option", (o) => (o as HTMLOptionElement[]).some((x) => /بدون برند/.test(x.textContent!) && x.value === "")));
      await setVal("form[data-la-form=ptax] [name=brand]", ""); await formSubmit("form[data-la-form=ptax]");
      check("محصول بدون برند ذخیره شد و برند در سرور null است", await until(async () => (await call("admin", "GET", `/api/admin/catalog/products/${encodeURIComponent(slug)}/taxonomy`)).json.brand === null)); }
    // ۵) کوپن: دامنهٔ سکو بدون فروشنده، دامنهٔ فروشنده با فروشنده، و دامنهٔ فروشنده بدون فروشنده (رد)
    const cpn = async (code: string, scope: string, sellerId: string) => { await open("/admin/coupons", "[data-live-admin]"); await page.click("button[data-la=cnew]"); await page.waitForSelector("#app-dialog form[data-la-form=coupon]");
      await setVal("#app-dialog [name=code]", code); await setVal("#app-dialog [name=title]", "کوپن " + code); await setVal("#app-dialog [name=value]", "5"); await setVal("#app-dialog [name=scope]", scope); await setVal("#app-dialog [name=sellerId]", sellerId); await page.click("#app-dialog form button[type=submit]"); };
    const sid = (await db.pool.query<{ id: string }>("SELECT id FROM sellers_sellers ORDER BY slug LIMIT 1")).rows[0]!.id;
    await cpn("E2EPLAT", "platform", ""); check("کوپن با دامنهٔ سکو بدون فروشنده ساخته شد", await until(async () => (await call("admin", "GET", "/api/panel/coupons")).json.coupons.some((c: any) => c.code === "E2EPLAT")));
    await cpn("E2ESELL", "seller", sid); check("کوپن با دامنهٔ فروشنده و فروشندهٔ انتخاب‌شده ساخته شد", await until(async () => (await call("admin", "GET", "/api/panel/coupons")).json.coupons.some((c: any) => c.code === "E2ESELL")));
    await cpn("E2EBAD", "seller", ""); check("دامنهٔ فروشنده بدون انتخاب فروشنده با پیام رد شد و ساخته نشد", await until(async () => !!(await page.$eval("#app-dialog [data-form-error]", (e: any) => (e.hidden ? "" : e.textContent)).catch(() => ""))) && !(await call("admin", "GET", "/api/panel/coupons")).json.coupons.some((c: any) => c.code === "E2EBAD"));
    await page.keyboard.press("Escape");
    // ۶) بلوک: رسانهٔ اختیاری (hero) خالی، رسانهٔ الزامی (image) خالی → خطا، با رسانه → ذخیره
    await open("/admin/pages/new", "form[data-la-form=page]"); await setVal("form [name=title]", "صفحهٔ رسانه"); await setVal("form [name=slug]", "e2e-media-blocks"); await setVal("form [name=status]", "draft");
    await page.click("button[data-la=badd][data-t=hero]"); await page.waitForSelector("fieldset[data-block=hero]"); await setVal("fieldset[data-block=hero] [name=title]", "قهرمان");
    await page.click("button[data-la=badd][data-t=image]"); await page.waitForSelector("fieldset[data-block=image]");
    await formSubmit("form[data-la-form=page]"); check("بلوک تصویر بدون رسانه در رابط خطا می‌دهد", await until(async () => !!(await page.$eval("form[data-la-form=page] [data-form-error]", (e: any) => (e.hidden ? "" : e.textContent)).catch(() => ""))) && page.url().includes("/new"));
    await setVal("fieldset[data-block=image] [name=mediaId]", mediaId); await formSubmit("form[data-la-form=page]"); check("با رسانهٔ الزامی ذخیره شد و hero بدون رسانه null است", await until(async () => page.url().includes("/admin/pages/edit?id=")) && await (async () => { const r = (await db.pool.query<any>("SELECT blocks FROM content_pages WHERE slug='e2e-media-blocks'")).rows[0]; const b = typeof r?.blocks === "string" ? JSON.parse(r.blocks) : r?.blocks; return b?.[0]?.mediaId === null && b?.[1]?.mediaId === mediaId; })());
    });
    // ── صفحه‌های تازه‌وصل‌شده: ممیزی، کاربران، مشتریان، سلامت، تاریخچه و پیش‌نمایش
    await section("صفحه‌های تازه‌وصل‌شده: ممیزی، کاربران، مشتریان، سلامت، تاریخچه و پیش‌نمایش", async () => {
    await open("/admin/audit", "[data-live-admin] table"); check("لاگ ممیزی از سرور ردیف دارد و نشان «وصل‌نشده» ندارد", (await page.$$("[data-live-admin] tbody tr")).length > 0 && !(await page.$("[data-unwired]")));
    await open("/admin/users", "[data-live-admin] table"); { const tt = await text(); check("کاربران: موبایل ماسک‌شده است و شمارهٔ کامل دیده نمی‌شود", /09\d\d\*\*\*\d{4}/.test(tt) && !/09\d{9}/.test(tt)); }
    await open("/admin/customers", "[data-live-admin] table"); check("مشتریان از سرور و لینک جزئیات دارند", (await page.$$("[data-live-admin] tbody a")).length > 0);
    check("ستون‌های مالی مشتریان دقیق‌اند: ناخالص، بازپرداخت، خالص دریافتی", await page.$$eval("[data-live-admin] thead th", (h) => { const t = h.map((x) => x.textContent!.trim()); return t.includes("پرداخت‌شدهٔ ناخالص") && t.includes("بازپرداخت") && t.includes("خالص دریافتی") && !t.includes("جمع پرداخت‌شده"); }));
    await open("/admin/tools/health", "[data-live-admin] table"); check("سلامت: API و پایگاه‌داده «سالم» زنده از سرور", (await text()).split("سالم").length >= 3);
    { const arts = (await call("admin", "GET", "/api/admin/content/articles")).json.articles; const aid = arts.find((x: any) => x.slug === "e2e-post-renamed")?.id ?? arts[0].id;
      await open(`/admin/posts/edit?id=${aid}`, "form[data-la-form=article]"); await page.waitForSelector("[data-hist=articles] table");
      check("تاریخچهٔ نسخه‌ها در ویرایش مقاله از سرور می‌آید", (await page.$$("[data-hist=articles] tbody tr")).length >= 1);
      await diag!.op(new RegExp(`/api/admin/content/articles/${aid}/preview$`), "GET", () => page.click("button[data-la=prev]"));
      check("پیش‌نمایش پیش‌نویس در دیالوگ باز می‌شود و HTML خام تزریق نمی‌کند", await until(async () => await page.evaluate(() => !!document.querySelector("#app-dialog[open] [data-preview] h2") && !document.querySelector("#app-dialog [data-preview] script"))));
      await page.click("#app-dialog [data-close-dialog]"); }
    check("هیچ localStorage‌ای برای داده‌های مدیریتی ساخته نشد", await page.evaluate(() => Object.keys(localStorage).filter((k) => /post|page|coupon|redirect|menu/i.test(k)).length === 0));
    });
    check("خطای جاوااسکریپت صفحه نداشتیم", errs.length === 0, errs.join(" | "));
    // مشتری به API مدیریت دسترسی ندارد
    check("مشتری: ۴۰۳ روی API مدیریت محتوا", (await call("c1", "GET", "/api/admin/content/articles")).status === 403);
  } catch (e) { fail = true; console.log("✗ خطای اجرا", e); }
  finally { await browser.close(); api.kill(); srv.kill(); await db.drop().catch(() => {}); }
  const bad = results.filter((r) => !r.ok); console.log(`\nadmin-cms: ${results.length - bad.length}/${results.length} موفق`); process.exit(fail || bad.length ? 1 : 0);
})();

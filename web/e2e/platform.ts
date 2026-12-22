/* آزمون مرورگر واقعی پنل‌های مدیر/فروشنده برای عملیات سفارش و مالی (دکمه‌های واقعی → API → دیتابیس → بازخوانی).
   سفارش و پرداخت sandbox از طریق API ساخته می‌شود (مسیر مشتری قبلاً در e2e اصلی آزموده شده)؛ همهٔ اقدام‌های پنل از UI است. */
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Diag, assertPortFree, runId, spawnLogged } from "./diag.js";
import puppeteer, { type Page } from "puppeteer-core";
import { freshDb } from "../../tests/helpers.js";
import { up } from "../../src/db/migrate.js";
import { seedDev, seedCatalog, seedContent, SEED_MOBILES as M } from "../../src/dev/seed.js";

const PORT = 3197, API_PORT = 4000, BASE = `http://127.0.0.1:${PORT}`;
const results: { name: string; ok: boolean; detail?: string }[] = [];
let diag: Diag | null = null;
const check = (name: string, ok: boolean, detail = "") => { results.push({ name, ok, detail }); if (diag) { diag.step = "بعد از: " + name; if (!ok) diag.dump("بررسی ناموفق: " + name).catch(() => {}); } console.log(ok ? "✓" : "✗", name, ok ? "" : detail); };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const uid = () => randomUUID().replace(/-/g, "");

(async () => {
  const RUN = runId("platform"); console.log(`[run ${RUN}] شروع`); await assertPortFree(PORT, "next start"); await assertPortFree(API_PORT, "API");
  const db = await freshDb(RUN.replace(/-/g, "_")); await up(db.pool, join(process.cwd(), "../db/migrations")); await seedDev(db.pool); await seedCatalog(db.pool); await seedContent(db.pool);
  const apiEnv = { ...process.env, DATABASE_URL: db.url, API_PORT: String(API_PORT), APP_ENV: "test", OTP_FIXED_CODE: "12345", OTP_RESEND_SECONDS: "0", OTP_MAX_PER_MOBILE: "1000", OTP_MAX_PER_IP: "10000", ALLOWED_ORIGINS: BASE, AUTH_SECRET: "plt-".padEnd(40, "x") };
  const api = spawnLogged(RUN, "api", "node_modules/.bin/tsx", ["src/api/server.ts"], { cwd: join(process.cwd(), ".."), env: apiEnv });
  const srv = spawnLogged(RUN, "next", "node_modules/.bin/next", ["start", "-H", "127.0.0.1", "-p", String(PORT)], { env: { ...process.env, API_PORT: String(API_PORT) } });
  const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-gpu"] });
  let fail = false;
  try {
    for (let i = 0; i < 120; i++) { try { if ((await fetch(BASE + "/api/auth/me")).status === 200) break; } catch {} await wait(500); }
    const login = async (mobile: string) => { const h = { "content-type": "application/json", origin: BASE }; await fetch(BASE + "/api/auth/otp/request", { method: "POST", headers: h, body: JSON.stringify({ mobile }) }); const r = await fetch(BASE + "/api/auth/otp/verify", { method: "POST", headers: h, body: JSON.stringify({ mobile, code: "12345" }) }); if (r.status !== 200) throw new Error("login " + r.status); const [name, ...v] = (r.headers.get("set-cookie") ?? "").split(";")[0]!.split("="); return { name: name!, value: v.join("="), header: `${name}=${v.join("=")}` }; };
    const ck = { admin: await login(M.admin), arman: await login(M.armanOwner), choob: await login(M.choobOwner), c1: await login(M.customer1), c2: await login(M.customer2) };

    const call = async (who: keyof typeof ck | null, method: string, path: string, body?: unknown) => { const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", origin: BASE, ...(who ? { cookie: ck[who].header } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); const t = await r.text(); let json: any = {}; try { json = JSON.parse(t); } catch {} return { status: r.status, json }; };
    const mk = async (seller: string, n: number) => { const slug = `pg-${n}-${uid().slice(0, 4)}`; const r = await call("admin", "POST", "/api/panel/products", { title: "محصول گالری " + n, category: "sofa", status: "published", price: "100000000", sku: slug.toUpperCase(), onHand: 5, slug, seller, material: "چوب", width: 100, height: 50, depth: 40 }); if (r.status !== 201) throw new Error("mk " + r.status); return { slug, sku: slug.toUpperCase() }; };
    const pa = await mk("arman", 1);
    const page = await browser.newPage(); const errs: string[] = []; page.on("pageerror", (e) => errs.push(String(e).slice(0, 200))); diag = new Diag(page, RUN); page.on("dialog", (d) => d.accept());
    await page.setViewport({ width: 1280, height: 900 });
    const as = async (who: keyof typeof ck) => { await page.deleteCookie(...(await page.cookies(BASE))); await page.setCookie({ name: ck[who].name, value: ck[who].value, url: BASE }); };
    const open = async (path: string, sel: string) => { await page.goto(BASE + path, { waitUntil: "networkidle0" }); await page.waitForSelector("body[data-ready=true]", { timeout: 15000 }); await page.waitForSelector(sel, { timeout: 15000 }); };
    const until = (fn: () => Promise<boolean>, ms = 6000) => diag!.until(fn, diag!.step, ms);
    const text = () => page.evaluate(() => document.body.innerText);
    const png = (n: number) => Buffer.concat([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"), Buffer.from([n])]);
    const { writeFileSync } = await import("node:fs"); const { tmpdir } = await import("node:os");
    const f1 = join(tmpdir(), `g1-${RUN}.png`), f2 = join(tmpdir(), `g2-${RUN}.png`); writeFileSync(f1, png(1)); writeFileSync(f2, png(2));
    const setVal = (sel: string, v: string) => page.$eval(sel, (e: any, val: string) => { e.value = val; e.dispatchEvent(new Event("input", { bubbles: true })); }, v);
    const imgs = async () => (await call("arman", "GET", `/api/panel/products/${pa.slug}/images`)).json.images as any[];

    // ۱) گالری از UI
    await as("arman"); await open(`/panel/products/edit?id=${pa.slug}`, "[data-gallery] form[data-lp-form=gimg]");
    for (const [f, alt] of [[f1, "نمای یک"], [f2, "نمای دو"]] as const) { const inp = await page.$("[data-gallery] input[type=file]"); await inp!.uploadFile(f); await setVal("[data-gallery] [name=alt]", alt); await page.click("[data-gallery] form[data-lp-form=gimg] button[type=submit]"); await until(async () => (await text()).includes(alt) || (await page.$$("[data-gimg]")).length > 0); await page.waitForFunction((n) => document.querySelectorAll("[data-gimg]").length >= n, { timeout: 8000 }, alt === "نمای یک" ? 1 : 2); }
    check("گالری: دو تصویر از UI در دیتابیس ثبت شد", (await imgs()).map((x) => x.alt).join() === "نمای یک,نمای دو");
    await page.click("[data-gimg]:nth-child(2) [data-lp=gup]"); check("گالری: جابه‌جایی ترتیب ماندگار", await until(async () => (await imgs())[0]?.alt === "نمای دو"));
    await page.reload({ waitUntil: "networkidle0" }); await page.waitForSelector("[data-gimg]", { timeout: 15000 });
    check("گالری: پس از بازخوانی همان ترتیب", (await page.$$eval("[data-gimg] img", (l) => l.map((i) => (i as HTMLImageElement).alt))).join() === "نمای دو,نمای یک");
    const pub = await (await fetch(BASE + `/p/${pa.slug}`)).text();
    const mainImg = pub.match(/<img[^>]*id="gallery-main-image"[^>]*>/)?.[0] ?? ""; const thumbs = (pub.match(/class="gallery-thumb( [^"]*)?"/g) ?? []).length;
    check("گالری عمومی: تصویر اصلی آپلودی با alt اولین ردیف در HTML اولیه", /src="\/api\/files\/media\//.test(mainImg) && mainImg.includes('alt="نمای دو"'), mainImg);
    check("گالری عمومی: دو بندانگشتی به ترتیب", thumbs === 2 && pub.indexOf("نمای دو") < pub.indexOf("نمای یک"), String(thumbs));
    const mid = mainImg.match(/media\/([0-9a-f-]{36})/)?.[1]; check("گالری عمومی: فایل تصویر بدون ورود در دسترس است", !!mid && (await fetch(BASE + `/api/files/media/${mid}`)).status === 200);
    await page.click("[data-gimg]:nth-child(1) [data-lp=gdel]"); check("گالری: حذف از UI", await until(async () => (await imgs()).length === 1));
    await wait(500); const pub2 = await (await fetch(BASE + `/p/${pa.slug}`)).text(); check("گالری عمومی: پس از حذف فقط یک تصویر", (pub2.match(/class="gallery-thumb( [^"]*)?"/g) ?? []).length === 1);
    await as("choob"); const o = await call("choob", "GET", `/api/panel/products/${pa.slug}/images`); check("گالری: فروشندهٔ دیگر ۴۰۴", o.status === 404);

    // ۲) پیام‌ها
    await as("c1"); await page.goto(BASE + "/s/arman", { waitUntil: "networkidle0" }); await page.waitForSelector("[data-ask-open]", { timeout: 15000 });
    await page.click("[data-ask-open]"); await page.click("[data-ask-seller] form button[type=submit]"); check("پیام مشتری: خطای فرم و فوکوس روی فیلد", (await page.$("#ask-body[aria-invalid=true]")) !== null || (await page.$("#ask-subj[aria-invalid=true]")) !== null);
    await page.$eval("#ask-subj", (e: any) => (e.value = "")); await page.type("#ask-subj", "پرسش آزمون"); await page.type("#ask-body", "سلام، موجود است؟"); await page.click("[data-ask-seller] form button[type=submit]");
    await page.waitForSelector("[data-ask-done]", { timeout: 10000 });
    const cv = (await db.pool.query<any>("SELECT id FROM msg_conversations WHERE subject = 'پرسش آزمون'")).rows; check("پیام مشتری: از صفحهٔ فروشنده در دیتابیس ثبت شد (یک گفتگو)", cv.length === 1);
    const st = { status: 201, json: { id: cv[0].id as string } };
    await as("arman"); await open("/panel/messages", "[data-messages]"); check("پیام‌ها: ناخوانده نمایش داده می‌شود", (await page.$("[data-unread]")) !== null);
    await page.click(`[data-messages] a[href*="${st.json.id}"]`); await page.waitForSelector("form[data-lp-form=mreply]", { timeout: 10000 });
    await page.type("form[data-lp-form=mreply] [name=body]", "بله موجود است"); await page.click("form[data-lp-form=mreply] button[type=submit]");
    check("پیام‌ها: پاسخ فروشنده در دیتابیس و مشتری ناخوانده", await until(async () => (await call("c1", "GET", "/api/messages")).json.conversations[0]?.unread === 1));
    check("پیام‌ها: خواندن فروشنده در دیتابیس ثبت شد", (await call("arman", "GET", `/api/messages/unread?seller=${(await call("arman", "GET", "/api/auth/me")).json.user.sellerIds[0]}`)).json.seller === 0);
    await as("c1"); await page.goto(BASE + "/account/messages", { waitUntil: "networkidle0" }); await page.waitForSelector("[data-msg-list]", { timeout: 15000 });
    check("پیام مشتری: فهرست حساب مشتری با ناخوانده", (await page.$eval("[data-msg-list]", (e) => e.textContent ?? "")).includes("جدید"));
    await page.click(`[data-msg-open="${st.json.id}"]`); await page.waitForSelector("form[data-msg-reply]", { timeout: 10000 });
    check("پیام مشتری: پاسخ فروشنده در رشته دیده می‌شود", await until(async () => (await page.$eval("[data-msg-thread]", (e) => e.textContent ?? "")).includes("بله موجود است")));
    await page.type("#msg-body", "ممنون، ارسال کنید"); await page.setOfflineMode(true); await page.click("form[data-msg-reply] button[type=submit]");
    check("پیام مشتری: قطع اتصال ⇒ خطا و دکمهٔ تلاش دوباره", await until(async () => (await page.$("[data-msg-error]")) !== null));
    await page.setOfflineMode(false); await page.click("form[data-msg-reply] button[type=submit]");
    check("پیام مشتری: تلاش دوباره فقط یک پیام می‌سازد", await until(async () => Number((await db.pool.query<any>("SELECT COUNT(*) n FROM msg_messages WHERE conversation_id = $1 AND body = 'ممنون، ارسال کنید'", [st.json.id])).rows[0].n) === 1));
    await page.reload({ waitUntil: "networkidle0" }); await page.goto(BASE + `/account/messages?c=${st.json.id}`, { waitUntil: "networkidle0" }); await page.waitForSelector("[data-msg-thread]", { timeout: 10000 });
    check("پیام مشتری: پس از بازخوانی رشته کامل است", (await page.$eval("[data-msg-thread]", (e) => e.textContent ?? "")).includes("ممنون، ارسال کنید"));
    await as("c2"); await page.goto(BASE + `/account/messages?c=${st.json.id}`, { waitUntil: "networkidle0" }); await page.waitForSelector("[data-msg-error]", { timeout: 10000 }); check("پیام مشتری: مشتری دیگر گفتگو را نمی‌بیند", !(await page.$eval("body", (e) => e.textContent ?? "")).includes("ممنون، ارسال کنید"));

    // ۳) سئو و ظاهر
    await as("admin"); await open("/admin/seo/general", "form[data-lp-form=seo]");
    await page.$eval("form[data-lp-form=seo] [name=siteName]", (e: any) => (e.value = "")); await page.type("form[data-lp-form=seo] [name=siteName]", "خانه‌آرا آزمون"); await page.click("form[data-lp-form=seo] button[type=submit]");
    check("سئو: ذخیره از UI در دیتابیس", await until(async () => (await call("admin", "GET", "/api/admin/site-config/seo")).json.value.siteName === "خانه‌آرا آزمون"));
    await open("/admin/seo/appearance", "form[data-lp-form=seo]"); await setVal("form[data-lp-form=seo] [name=titleTemplate]", "بی‌جایگاه"); await page.click("form[data-lp-form=seo] button[type=submit]");
    check("سئو: قالب نامعتبر رد می‌شود", await until(async () => !!(await page.$eval("[data-form-error]", (e) => (e as HTMLElement).textContent))));
    await open("/admin/seo/bulk", "form[data-lp-form=bulk]"); await page.click("form[data-lp-form=bulk] button[data-apply='0']"); check("سئو گروهی: پیش‌نمایش", await until(async () => !!(await page.$("[data-bulk-result]"))));
    await open("/admin/appearance/customize", "form[data-lp-form=appearance]"); await setVal("form[data-lp-form=appearance] [name=accentColor]", "#8a5a2b"); await page.click("form[data-lp-form=appearance] button[type=submit]");
    check("ظاهر: ذخیره از UI و خواندن عمومی", await until(async () => (await call(null, "GET", "/api/site-config/appearance")).json.value.accentColor === "#8a5a2b"));
    // ۳-ب) اعمال روی HTML اولیهٔ سایت (SSR) و پس از بازخوانی
    const html = async (path: string) => (await fetch(BASE + path)).text();
    await open("/admin/seo/appearance", "form[data-lp-form=seo]"); await setVal("form[data-lp-form=seo] [name=titleTemplate]", "%title% · %site%"); await page.click("form[data-lp-form=seo] button[type=submit]");
    check("سئو: قالب عنوان معتبر از UI ذخیره شد", await until(async () => (await call("admin", "GET", "/api/admin/site-config/seo")).json.value.titleTemplate === "%title% · %site%"));
    await open("/admin/appearance/customize", "form[data-lp-form=appearance]"); await setVal("form[data-lp-form=appearance] [name=footerNote]", "یادداشت پاورقی آزمون"); await setVal("form[data-lp-form=appearance] [name=annText]", "اعلان آزمون ظاهر"); await setVal("form[data-lp-form=appearance] [name=annHref]", "/blog");
    await page.$eval("form[data-lp-form=appearance] [name=annOn]", (e: any) => { if (!e.checked) e.click(); }); await page.$eval("form[data-lp-form=appearance] [name=hsBlog]", (e: any) => { if (e.checked) e.click(); }); await page.click("form[data-lp-form=appearance] button[type=submit]");
    check("ظاهر: اعلان/یادداشت/بخش‌ها در دیتابیس", await until(async () => { const v = (await call(null, "GET", "/api/site-config/appearance")).json.value; return v.announcement.enabled && v.footerNote === "یادداشت پاورقی آزمون" && v.homeSections.blog === false; }));
    await wait(3500); // کش کوتاه رندر سرور
    const home = await html("/"); const cat = await html("/category");
    check("HTML اولیه: عنوان با قالب و نام سایت ذخیره‌شده", /<title>[^<]*· خانه‌آرا آزمون<\/title>/.test(cat), (cat.match(/<title>[^<]*<\/title>/) ?? [""])[0]);
    check("HTML اولیه: رنگ تأکید، اعلان و یادداشت پاورقی", home.includes("--brand:#8a5a2b") && home.includes("اعلان آزمون ظاهر") && home.includes('href="/blog"') && home.includes("یادداشت پاورقی آزمون"));
    check("HTML اولیه: بخش خاموش‌شدهٔ صفحهٔ اصلی حذف و بخش روشن مانده", !home.includes('id="guides"') && home.includes('id="categories"'));
    check("HTML اولیه: noindex محیط آزمایشی با تنظیمات دورزده نمی‌شود", /name="robots"[^>]*content="noindex/.test(home) || /content="noindex[^"]*"[^>]*name="robots"/.test(home));
    await open("/admin/seo/general", "form[data-lp-form=seo]"); await page.$eval("form[data-lp-form=seo] [name=siteName]", (e: any) => (e.value = "")); await page.type("form[data-lp-form=seo] [name=siteName]", "نام دوم آزمون"); await page.click("form[data-lp-form=seo] button[type=submit]");
    await wait(3500); check("HTML اولیه: تغییر تنظیم پس از بازخوانی دیده می‌شود", /<title>[^<]*· نام دوم آزمون<\/title>/.test(await html("/category")));
    await as("admin");

    // ۴) ایمپورت/اکسپورت
    await as("arman"); await open("/panel/import-export", "form[data-lp-form=ipreview]");
    const csvf = join(tmpdir(), `imp-${RUN}.csv`); writeFileSync(csvf, `sku,price_rial,on_hand\n${pa.sku},150000000,8\nNOPE,1,1\n`);
    await (await page.$("form[data-lp-form=ipreview] input[type=file]"))!.uploadFile(csvf); await page.click("form[data-lp-form=ipreview] button[type=submit]");
    await page.waitForSelector("[data-import-summary]", { timeout: 10000 }); check("ایمپورت: پیش‌نمایش اثر و گزارش خطا", (await page.$("[data-import-errors]")) !== null);
    await page.click("[data-lp=iapply]"); await page.waitForSelector("[data-import-applied]", { timeout: 10000 });
    const row = (await db.pool.query<any>("SELECT i.on_hand, v.price_rial FROM catalog_variants v JOIN inventory_stock i ON i.variant_id = v.id WHERE v.sku = $1", [pa.sku])).rows[0];
    check("ایمپورت: اعمال در دیتابیس", row.on_hand === 8 && String(row.price_rial) === "150000000");

    // ۵) اشتراک sandbox
    await as("admin"); await open("/admin/subscriptions", "form[data-lp-form=plan]");
    await setVal("form[data-lp-form=plan] [name=code]", "e2e-plan"); await setVal("form[data-lp-form=plan] [name=title]", "طرح آزمون"); await setVal("form[data-lp-form=plan] [name=priceToman]", "500000"); await page.click("form[data-lp-form=plan] button[type=submit]");
    await page.waitForSelector("[data-plans] [data-lp=pact]", { timeout: 10000 }); await page.click("[data-plans] [data-lp=pact]");
    check("اشتراک: طرح پس از تأیید فعال شد", await until(async () => (await call("admin", "GET", "/api/admin/subscription/plans")).json.plans[0].status === "active"));
    const aid = (await db.pool.query<any>("SELECT id FROM sellers_sellers WHERE slug = 'arman'")).rows[0].id;
    await open("/admin/subscriptions", "form[data-lp-form=substart]"); await setVal("form[data-lp-form=substart] [name=sellerId]", aid); await setVal("form[data-lp-form=substart] [name=planCode]", "e2e-plan"); await page.click("form[data-lp-form=substart] button[type=submit]");
    await page.waitForSelector("[data-sub-started]", { timeout: 10000 });
    await as("arman"); await open("/panel/subscription", "[data-subscription-plan]"); check("اشتراک: فروشنده طرح و صورتحساب sandbox را می‌بیند", (await text()).includes("طرح آزمون") && !!(await page.$("[data-invoices]")));
    await page.click("[data-lp=scancel]"); check("اشتراک: لغو از UI", await until(async () => (await call("arman", "GET", `/api/seller/${aid}/subscription`)).json.subscription.autoRenew === false));
    check("اشتراک: فروش واقعی هنوز خاموش", (await call("arman", "GET", `/api/seller/${aid}/subscription`)).json.salesEnabled === false);
    // ۸) تنظیمات همگانی/رسانه/گفت‌وگو، پیوندها، ماژول‌ها و نمای سئو
    await as("admin");
    await open("/admin/settings/general", "form[data-lp-form=cfgset]"); await setVal("form[data-lp-form=cfgset] [name=tagline]", "شعار آزمون"); await page.click("form[data-lp-form=cfgset] button[type=submit]");
    check("تنظیمات همگانی: ذخیرهٔ سروری از UI", await until(async () => (await call("admin", "GET", "/api/site/public-config")).json.general.tagline === "شعار آزمون"));
    await open("/admin/settings/media", "form[data-lp-form=cfgset]"); await setVal("form[data-lp-form=cfgset] [name=maxUploadKb]", "10"); await page.click("form[data-lp-form=cfgset] button[type=submit]");
    check("رسانه: مقدار نامعتبر در کلاینت رد شد و ذخیره نشد", (await call("admin", "GET", "/api/admin/site-config/media")).json.value.maxUploadKb === 2048 && await page.$eval("form[data-lp-form=cfgset] [data-form-error]", (e: any) => !e.hidden && e.textContent.length > 5));
    await setVal("form[data-lp-form=cfgset] [name=maxUploadKb]", "100"); await page.click("form[data-lp-form=cfgset] button[type=submit]");
    check("رسانه: ذخیره از UI", await until(async () => (await call("admin", "GET", "/api/admin/site-config/media")).json.value.maxUploadKb === 100));
    await open("/admin/settings/discussion", "form[data-lp-form=cfgset]"); await page.click("form[data-lp-form=cfgset] [name=commentsEnabled]"); await page.click("form[data-lp-form=cfgset] button[type=submit]");
    check("گفت‌وگو: بستن دیدگاه از UI", await until(async () => (await call("admin", "GET", "/api/admin/site-config/discussion")).json.value.commentsEnabled === false));
    await open("/admin/settings/permalinks", "[data-permalink-locked]"); check("پیوندها: قرارداد فقط‌خواندنی با /p/ دیده می‌شود", (await text()).includes("/p/{slug}"));
    await open("/admin/settings/reading", "[data-unbuilt]"); await open("/admin/settings/writing", "[data-unbuilt]"); check("خواندن/نوشتن: صادقانه «ساخته نشده»", (await text()).includes("ساخته نشده"));
    await open("/admin/modules", "[data-module=catalog]"); check("ماژول‌ها: وضعیت واقعی نمایش داده شد", (await text()).includes("اشتراک") && (await text()).includes("sandbox"));
    await open("/admin/seo", "[data-seo-overview]"); check("سئو: نمای کلی ایندکس بسته در محیط آزمون", (await text()).includes("بسته"));
    await as("arman"); const stx = await call("arman", "GET", "/api/admin/site-config/media"); check("تنظیمات: فروشنده مجاز به خواندن/نوشتن نیست", stx.status === 403);
    check("خطای جاوااسکریپت صفحه نداشتیم", errs.length === 0, errs.join(" | "));
  } catch (e) { fail = true; console.log("✗ خطای اجرا", e); }
  finally { await browser.close(); api.kill(); srv.kill(); await db.drop().catch(() => {}); }
  const bad = results.filter((r) => !r.ok); console.log(`\nplatform: ${results.length - bad.length}/${results.length} موفق`); process.exit(fail || bad.length ? 1 : 0);
})();

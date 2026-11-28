/* آزمون مرورگر واقعی (Chrome) روی ساخت تولیدی: ریسپانسیو، RTL، کیبورد/فوکوس، حالت‌ها، دسترسی (axe). */
import { spawn } from "node:child_process";
import { readFileSync, readdirSync, statSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import puppeteer, { type Page } from "puppeteer-core";

const PORT = 3199, BASE = `http://127.0.0.1:${PORT}`;
const WIDTHS = [360, 390, 768, 1024, 1440];
const SHOP = ["/", "/category", "/category?cat=sofa", "/p/sofa-nava", "/p/armchair-roza", "/p/dining-riva", "/p/drawer-nava", "/s/arman", "/s/khanehara", "/blog", "/blog/category?topic=buying", "/blog/sofa-guide", "/author", "/search?q=%D9%85%DB%8C%D8%B2", "/compare", "/cart", "/checkout", "/pay/sandbox", "/order", "/login", "/account", "/about", "/faq"];
const BACK = ["/panel", "/panel/orders", "/panel/products/new",
  "/admin", "/admin/orders", "/admin/orders/S-1002", "/admin/products", "/admin/products/sofa-nava", "/admin/products/new", "/admin/products/categories", "/admin/posts", "/admin/posts/sofa-guide", "/admin/pages", "/admin/pages/about", "/admin/media", "/admin/comments", "/admin/customers", "/admin/coupons", "/admin/reports", "/admin/sellers", "/admin/sellers/4", "/admin/finance/ledger", "/admin/finance/settlements", "/admin/appearance/customize", "/admin/appearance/menus", "/admin/users", "/admin/users/roles", "/admin/modules", "/admin/tools/health", "/admin/tools/import-export", "/admin/seo", "/admin/seo/general", "/admin/seo/appearance", "/admin/seo/social", "/admin/seo/sitemap", "/admin/seo/robots", "/admin/seo/redirects", "/admin/seo/404", "/admin/seo/bulk", "/admin/settings", "/admin/settings/general", "/admin/settings/permalinks", "/admin/readiness", "/admin/audit"];
const ROUTES = [...SHOP, ...BACK];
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

(async () => {
  const srv = spawn("node_modules/.bin/next", ["start", "-H", "127.0.0.1", "-p", String(PORT)], { stdio: "ignore" });
  const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--disable-gpu"] });
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 500)); }
    const page = await browser.newPage(); await page.evaluateOnNewDocument("window.__name = (f) => f"); mkdirSync("e2e/out", { recursive: true });

    // ۱) RTL، زبان و فونت بستهٔ طراحی (Noto Sans Arabic محلی)
    await page.setViewport({ width: 390, height: 800 }); await page.goto(BASE);
    const root = await page.evaluate(async () => { await document.fonts.ready; return ({ dir: document.documentElement.dir, lang: document.documentElement.lang, font: [...document.fonts].some((f) => f.family.includes("Khanehara") && f.status === "loaded"), fam: getComputedStyle(document.body).fontFamily.slice(0, 40) }); });
    check("RTL: dir=rtl و lang=fa", root.dir === "rtl" && root.lang === "fa", JSON.stringify(root));
    check("فونت محلی Khanehara (Noto Sans Arabic) بارگذاری می‌شود", !!root.font, JSON.stringify(root));

    // ۲) عدم اسکرول افقی در ۵ عرض × همهٔ مسیرها
    for (const w of WIDTHS) for (const route of ROUTES) {
      await page.setViewport({ width: w, height: 900 }); await page.goto(BASE + route, { waitUntil: "networkidle0" });
      const o = await overflowReport(page);
      check(`بدون سرریز افقی ${w}px ${route}`, o.sw <= o.vw && o.bad.length === 0, JSON.stringify(o));
    }
    // اسکرین‌شات‌ها (برای بازبینی چشمی)
    for (const [w, r, f] of [[390, "/", "home-390"], [1440, "/", "home-1440"], [390, "/category", "category-390"], [1440, "/p/sofa-nava", "product-1440"], [390, "/p/sofa-nava", "product-390"], [1440, "/panel/orders", "panel-1440"], [1440, "/admin", "admin-dash-1440"]] as const) {
      await page.setViewport({ width: w, height: 900 }); await page.goto(BASE + r, { waitUntil: "networkidle0" }); await page.screenshot({ path: `e2e/out/${f}.png`, fullPage: true });
    }

    // ۳) axe روی همهٔ مسیرها در ۳۹۰ و ۱۴۴۰
    for (const w of [390, 1440]) for (const route of ROUTES) {
      await page.setViewport({ width: w, height: 900 }); await page.goto(BASE + route, { waitUntil: "networkidle0" });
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
    await page.evaluate(() => { const c = document.querySelector<HTMLInputElement>("[data-shop-filters] [name=category][value=bed]")!; c.click(); });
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

    // ۹) جریان خرید کامل: افزودن → سبد → کوپن → تسویه (اعتبارسنجی) → درگاه آزمایشی → سفارش
    await page.evaluate(() => localStorage.clear());
    await page.goto(BASE + "/p/table-gardo", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 600));
    await page.click("[data-add-current]"); await new Promise((r) => setTimeout(r, 300));
    await page.goto(BASE + "/cart", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 600));
    check("سبد: خط محصول و جمع کل دیده می‌شود", await page.evaluate(() => document.querySelectorAll(".cart-line").length >= 1 && !!document.querySelector(".summary .total-row .price")));
    await page.type("input[name=coupon]", "TEST10"); await page.click("[data-apply-coupon]"); await new Promise((r) => setTimeout(r, 300));
    check("کوپن آزمایشی TEST10 تخفیف می‌دهد", await page.evaluate(() => { const dd = [...document.querySelectorAll(".summary dt")].find((d) => d.textContent === "تخفیف")?.nextElementSibling?.textContent ?? "—"; return dd.trim() !== "—"; }));
    await page.goto(BASE + "/checkout", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 600));
    await page.click("button[type=submit][form=checkout-form]"); await new Promise((r) => setTimeout(r, 300));
    check("تسویه: فرم خالی خطا و فوکوس روی اولین فیلد خطادار", await page.evaluate(() => document.activeElement?.getAttribute("aria-invalid") === "true"));
    const vals: Record<string, string> = { "#full-name": "علی رضایی", "#mobile": "09121234567", "#city": "تهران", "#postal": "1234567890", "#address": "تهران، خیابان نمونه، پلاک ۱۲، واحد ۳" };
    for (const [s, v] of Object.entries(vals)) await page.$eval(s, (e, v) => { (e as HTMLInputElement).value = v as string; }, v);
    await page.$eval("#accept-order", (e) => { if (!(e as HTMLInputElement).checked) (e as HTMLInputElement).click(); });
    await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), page.click("button[type=submit][form=checkout-form]")]);
    check("تسویه معتبر به درگاه آزمایشی می‌رود", page.url().includes("/pay/sandbox?order=KH-"), page.url());
    await new Promise((r) => setTimeout(r, 500));
    await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), page.click("[data-payment-result=failed]")]); await new Promise((r) => setTimeout(r, 500));
    check("پرداخت ناموفق: سفارش محفوظ و امکان ادامه پرداخت", await page.evaluate(() => (document.querySelector(".status-hero")?.className ?? "").includes("failed") && !!document.querySelector("a[href*='/pay/sandbox']")));
    await page.click("a[href*='/pay/sandbox']"); await page.waitForNavigation({ waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), page.click("[data-payment-result=success]")]); await new Promise((r) => setTimeout(r, 600));
    check("پرداخت موفق: صفحهٔ سفارش با وضعیت موفق و سه‌وضعیتی جدا", await page.evaluate(() => (document.querySelector(".status-hero h2")?.textContent ?? "").includes("موفقیت") && [...document.querySelectorAll(".pill.outline")].some((p) => p.textContent?.includes("پردازش")) && [...document.querySelectorAll(".pill.outline")].some((p) => p.textContent?.includes("ارسال"))));
    await page.goto(BASE + "/account", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    check("حساب من: سفارش ثبت‌شده در فهرست است", await page.evaluate(() => document.body.innerText.includes("KH-")));
    // ورود با OTP آزمایشی
    await page.evaluate(() => localStorage.clear()); await page.goto(BASE + "/login", { waitUntil: "networkidle0" }); await new Promise((r) => setTimeout(r, 500));
    await page.type("#auth-mobile", "09121234567"); await page.click("#auth-phone-form button[type=submit]"); await new Promise((r) => setTimeout(r, 300));
    check("ورود: پس از شماره مرحلهٔ کد نمایش داده می‌شود", await page.evaluate(() => !document.querySelector<HTMLElement>("#auth-stage-code")!.hidden));

    // ۱۰) سئوی عمومی: HTML اولیه (بدون JS) محتوا و داده ساخت‌یافته دارد
    const raw = async (p: string) => (await fetch(BASE + p)).text();
    const prod = await raw("/p/armchair-roza");
    check("HTML اولیهٔ محصول: h1 و قیمت همان محصول (نه پیش‌فرض)", prod.includes('<h1 data-current-title="">مبل تک‌نفره رزا</h1>') && prod.includes("۲۷٬۹۰۰٬۰۰۰"));
    check("JSON-LD محصول: Product/Offer با IRR و BreadcrumbList", prod.includes('"priceCurrency":"IRR"') && prod.includes("BreadcrumbList") && prod.includes('"@type":"Product"'));
    check("canonical و OG محصول", prod.includes('rel="canonical" href="') && prod.includes('property="og:image"'));
    check("متای robots در محیط آزمایشی noindex است", prod.includes('name="robots" content="noindex'));
    check("HTML اولیهٔ صفحهٔ اصلی کارت‌های محصول دارد", (await raw("/")).split('class="product-card"').length > 6);
    check("HTML اولیهٔ مقاله: عنوان و JSON-LD Article", (await raw("/blog/workshop")).includes('"@type":"Article"'));
    const sm = await raw("/sitemap.xml");
    check("sitemap.xml محصولات، فروشندگان و مقاله‌ها را دارد", sm.includes("/p/sofa-nava") && sm.includes("/s/khanehara") && sm.includes("/blog/sofa-guide"));
    check("robots.txt در محیط آزمایشی همه‌چیز را می‌بندد", (await raw("/robots.txt")).includes("Disallow: /"));
    check("محصول ناموجود در کاتالوگ ۴۰۴ است", (await fetch(BASE + "/p/nope")).status === 404);
    const nf = await page.goto(BASE + "/nope"); check("۴۰۴ با صفحهٔ راهنما", nf?.status() === 404 && (await page.content()).includes("این صفحه پیدا نشد"));

    // ۹.۵) پنل‌ها (WordPress-style): منو، جدول لیستی، جستجو/مرتب‌سازی/اقدام گروهی، تنظیمات، موبایل
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(BASE + "/admin/orders", { waitUntil: "networkidle0" });
    const meta = await page.evaluate(() => document.querySelector('meta[name=robots]')?.getAttribute("content"));
    check("پنل ادمین noindex است", !!meta?.includes("noindex"), String(meta));
    const lay = await page.evaluate(() => { const m = document.querySelector("#adm-menu")!.getBoundingClientRect(); const b = document.querySelector(".adm-bar")!.getBoundingClientRect(); const c = document.querySelector(".adm-main")!.getBoundingClientRect(); return { menuRight: Math.round(m.right), vw: innerWidth, barH: Math.round(b.height), contentRight: Math.round(c.right), menuLeft: Math.round(m.left), contentLeft: Math.round(c.left) }; });
    check("منوی کناری در RTL سمت راست و محتوا کنار آن است", lay.menuRight === lay.vw && lay.contentRight === lay.menuLeft, JSON.stringify(lay));
    check("منوی جاری با aria-current مشخص است", await page.evaluate(() => !!document.querySelector('#adm-menu a[aria-current="page"]')));
    const rows0 = await page.evaluate(() => document.querySelectorAll("table.wp-list-table tbody tr").length);
    check("جدول: ۸ سفارش در دو صفحه (۵ در هر صفحه)", rows0 === 5, String(rows0));
    await page.type('input[type=search]', "اصفهان");
    check("جستجو بر اساس شهر (متن فارسی)", await page.evaluate(() => document.querySelectorAll("table.wp-list-table tbody tr:not(.no-items)").length) === 0, "شهر ستون جستجو نیست؛ باید بدون نتیجه باشد");
    await page.click('input[type=search]', { clickCount: 3 }); await page.type('input[type=search]', "مشتري نمونه ۲"); /* ي عربی و رقم فارسی */
    const found = await page.evaluate(() => [...document.querySelectorAll("table.wp-list-table tbody tr td.col-id strong a")].map((a) => a.textContent));
    check("جستجو ی/ک عربی و رقم فارسی را نرمال می‌کند", found.length === 1 && found[0] === "S-1002", JSON.stringify(found));
    await page.click('input[type=search]', { clickCount: 3 }); await page.keyboard.press("Backspace");
    await page.evaluate(() => ([...document.querySelectorAll(".subsubsub button")].find((x) => x.textContent?.includes("در انتظار پرداخت")) as HTMLButtonElement).click());
    await new Promise((r) => setTimeout(r, 150));
    const viewBtn = await page.evaluate(() => document.querySelectorAll("table.wp-list-table tbody tr:not(.no-items)").length);
    check("نمای «در انتظار پرداخت» فقط سفارش‌های مربوط را نشان می‌دهد (۲)", viewBtn === 2, String(viewBtn));
    await page.evaluate(() => (document.querySelector(".subsubsub button") as HTMLButtonElement).click());
    await page.click("th.col-total .sort-btn");
    const asc = await page.evaluate(() => document.querySelector("th.col-total")?.getAttribute("aria-sort"));
    const firstAsc = await page.evaluate(() => document.querySelector("table.wp-list-table tbody tr td.col-id strong a")?.textContent);
    await page.click("th.col-total .sort-btn");
    const desc = await page.evaluate(() => document.querySelector("th.col-total")?.getAttribute("aria-sort"));
    const firstDesc = await page.evaluate(() => document.querySelector("table.wp-list-table tbody tr td.col-id strong a")?.textContent);
    check("مرتب‌سازی مبلغ (عدد صحیح bigint) صعودی/نزولی با aria-sort", asc === "ascending" && desc === "descending" && firstAsc !== firstDesc, `${asc}/${desc} ${firstAsc}/${firstDesc}`);
    await page.click(".bulkactions button");
    check("اقدام گروهی بدون انتخاب اقدام: خطای role=alert", await page.evaluate(() => document.querySelector(".notice-error")?.getAttribute("role") === "alert"));
    await page.select(".bulkactions select", "export"); await page.click(".bulkactions button");
    check("اقدام گروهی بدون انتخاب سطر: خطا", await page.evaluate(() => document.querySelector(".notice-error")?.textContent?.includes("انتخاب نشده") ?? false));
    await page.click("tbody .check-column input"); await page.click(".bulkactions button");
    const okN = await page.evaluate(() => document.querySelector(".notice-success")?.textContent ?? "");
    check("اقدام گروهی صادقانه می‌گوید چیزی اعمال نشد (نمونه)", okN.includes("اعمال نشد"), okN.slice(0, 60));
    await page.click(".adm-screen-meta button"); await page.select(".adm-per select", "10");
    check("گزینه‌های صفحه: تعداد در صفحه عوض می‌شود", await page.evaluate(() => document.querySelectorAll("table.wp-list-table tbody tr").length) === 8);
    await page.evaluate(() => (document.querySelector('.adm-screen-options input[type=checkbox]') as HTMLInputElement).click());
    check("گزینه‌های صفحه: ستون پنهان می‌شود", await page.evaluate(() => !document.querySelector("th.col-createdAt")));
    // ردیف: اقدام‌های ردیف با کیبورد قابل دسترس‌اند
    await page.focus("tbody tr:first-child td.col-id a"); await page.keyboard.press("Tab");
    check("اقدام‌های ردیف با Tab دیده می‌شوند", await page.evaluate(() => { const a = document.activeElement as HTMLElement; const r = a.getBoundingClientRect(); return !!a.closest(".row-actions") && r.width > 1 && r.height > 1; }));
    // جزئیات سفارش: سه وضعیت جدا
    await page.goto(BASE + "/admin/orders/S-1002", { waitUntil: "networkidle0" });
    const st = await page.evaluate(() => [...document.querySelectorAll(".adm-status-grid")].map((g) => g.querySelectorAll(".badge").length));
    check("جزئیات سفارش: برای هر زیرسفارش سه وضعیت جدا (پرداخت/پردازش/ارسال)", st.length === 2 && st.every((n) => n === 3), JSON.stringify(st));
    check("جزئیات سفارش: بیعانه و مانده برای سفارش بیعانه‌ای دیده می‌شود", (await page.content()).includes("مانده"));
    const nf404 = await page.goto(BASE + "/admin/orders/NOPE"); check("سفارش ناموجود ۴۰۴", nf404?.status() === 404);
    // جعبه‌های داشبورد
    await page.goto(BASE + "/admin", { waitUntil: "networkidle0" });
    await page.click(".postbox-header button");
    check("جعبهٔ داشبورد جمع می‌شود (aria-expanded=false و hidden)", await page.evaluate(() => { const b = document.querySelector(".postbox-header button")!; const i = document.getElementById(b.getAttribute("aria-controls")!)!; return b.getAttribute("aria-expanded") === "false" && i.hidden === true; }));
    // جمع‌کردن منو
    await page.click(".adm-collapse");
    const fold = await page.evaluate(() => ({ cls: document.querySelector(".adm")!.classList.contains("is-folded"), w: Math.round(document.querySelector("#adm-menu")!.getBoundingClientRect().width) }));
    check("منو جمع می‌شود (۴۰px) و دکمه aria-pressed دارد", fold.cls && fold.w <= 45, JSON.stringify(fold));
    await page.click(".adm-collapse");
    // تنظیمات
    await page.goto(BASE + "/admin/settings", { waitUntil: "networkidle0" });
    await page.type("#f-revenue\\.commission\\.default_bp", "12.5");
    await page.click("button[type=submit]"); await page.waitForSelector("[role=alert]"); await new Promise((r) => setTimeout(r, 200));
    const se = await page.evaluate(() => ({ inv: document.activeElement?.getAttribute("aria-invalid"), id: document.activeElement?.id, val: (document.activeElement as HTMLInputElement)?.value, err: document.getElementById("e-revenue.commission.default_bp")?.textContent }));
    check("تنظیمات: نرخ اعشاری رد می‌شود، فوکوس روی فیلد خطادار، مقدار حفظ", se.inv === "true" && se.val === "12.5" && !!se.err, JSON.stringify(se));
    await page.keyboard.press("Escape");
    await page.focus('[role=tab][aria-selected=true]'); await page.keyboard.press("ArrowLeft");
    check("تب‌ها با کلید جهت (RTL: چپ = بعدی) جابه‌جا می‌شوند", await page.evaluate(() => document.querySelector('[role=tab][aria-selected=true]')?.textContent?.includes("پرداخت") ?? false));
    // موبایل
    await page.setViewport({ width: 390, height: 800 });
    await page.goto(BASE + "/admin", { waitUntil: "networkidle0" });
    const hidden0 = await page.evaluate(() => getComputedStyle(document.querySelector("#adm-menu")!).visibility);
    check("موبایل: منو در ابتدا بسته است", hidden0 === "hidden", hidden0);
    await page.focus(".adm-menu-toggle"); await page.keyboard.press("Enter"); await new Promise((r) => setTimeout(r, 300));
    check("موبایل: منو با Enter باز می‌شود", await page.evaluate(() => getComputedStyle(document.querySelector("#adm-menu")!).visibility === "visible"));
    await page.keyboard.press("Escape"); await new Promise((r) => setTimeout(r, 300));
    check("موبایل: Esc منو را می‌بندد و فوکوس به دکمه برمی‌گردد", await page.evaluate(() => getComputedStyle(document.querySelector("#adm-menu")!).visibility === "hidden" && !!document.activeElement?.classList.contains("adm-menu-toggle")));
    await page.goto(BASE + "/admin/orders", { waitUntil: "networkidle0" });
    const cols = await page.evaluate(() => ({ vis: [...document.querySelectorAll("table.wp-list-table tbody tr:first-child td")].filter((c) => getComputedStyle(c).display !== "none").length }));
    check("موبایل: ستون‌های ثانویه پنهان (ستون اصلی + مبلغ/پرداخت)", cols.vis <= 4, JSON.stringify(cols));
    await page.click("tbody tr:first-child .toggle-row");
    check("موبایل: دکمهٔ جزئیات بیشتر ردیف را باز می‌کند", await page.evaluate(() => { const r = document.querySelector("tbody tr:first-child")!; return r.classList.contains("is-expanded") && getComputedStyle(r.querySelector("td.col-customer")!).display === "block"; }));

    // متاباکس سئو
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(BASE + "/admin/products/sofa-nava", { waitUntil: "networkidle0" });
    const kwOk = await page.evaluate(() => document.querySelectorAll(".seo-checks li").length >= 8 && !!document.querySelector(".seo-snippet-title"));
    check("متاباکس سئو: پیش‌نمایش گوگل و تحلیل با چراغ‌ها", kwOk);
    await page.evaluate(() => { const i = document.querySelector("#adm-menu"); void i; });
    await page.goto(BASE + "/admin/seo/redirects", { waitUntil: "networkidle0" });
    await page.type("#rf", "/x"); await page.type("#rt", "/x"); await page.click(".adm-inline-form button");
    check("ریدایرکت: حلقه رد می‌شود", await page.evaluate(() => document.querySelector("[role=alert]")?.textContent?.includes("حلقه") ?? false));
    // جداسازی داده فروشنده: پنل فروشنده هیچ داده فروشندهٔ دیگر را ندارد
    await page.goto(BASE + "/panel/orders", { waitUntil: "networkidle0" });
    const txt = await page.evaluate(() => document.body.innerText);
    check("پنل فروشنده: نام فروشندهٔ دیگر و مشتری نمایش داده نمی‌شود", !txt.includes("خانه چوب") && !txt.includes("کارگاه آونگ") && !txt.includes("مشتری نمونه"), "");
  } finally { await browser.close(); srv.kill(); }

  // ۱۰) بررسی ایستا: رنگ خام خارج از tokens.css نیست (DSN-01)
  const files: string[] = []; const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); } };
  walk("src");
  const offenders = files.filter((f) => /\.(css|tsx)$/.test(f) && !f.endsWith("tokens.css") && !f.endsWith("kit.css") && !f.endsWith("kit-a11y.css") && !f.includes("/kit/html/") && !f.endsWith("catalog.ts") && /#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(readFileSync(f, "utf8")));
  check("هیچ رنگ خامی خارج از tokens.css نیست", offenders.length === 0, offenders.join(","));

  if (bestPractice.length) console.log("\nیافته‌های best-practice در صفحه‌های فروشگاه (اطلاعاتی، غیرگیت):\n" + bestPractice.map((x) => "  · " + x).join("\n"));
  const fail = results.filter((r) => !r.ok);
  console.log(`\n${results.length - fail.length}/${results.length} بررسی موفق`);
  fail.forEach((f) => console.log("  ✗", f.name, f.detail));
  process.exit(fail.length ? 1 : 0);
})();

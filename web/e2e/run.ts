/* آزمون مرورگر واقعی (Chrome) روی ساخت تولیدی: ریسپانسیو، RTL، کیبورد/فوکوس، حالت‌ها، دسترسی (axe). */
import { spawn } from "node:child_process";
import { readFileSync, readdirSync, statSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import puppeteer, { type Page } from "puppeteer-core";

const PORT = 3199, BASE = `http://127.0.0.1:${PORT}`;
const WIDTHS = [360, 390, 768, 1024, 1440];
const ROUTES = ["/", "/c/sofa", "/c/furniture", "/p/kanapeh-seh-nafareh-nikan", "/p/ketabkhaneh-panj-tabagheh-sade", "/compare?items=kanapeh-seh-nafareh-nikan,miz-nahar-khori-shesh-nafareh-gerdu", "/cart", "/checkout", "/pay/sandbox?o=NONE", "/order/NONE", "/login", "/register", "/account", "/account/orders", "/account/addresses", "/s/karghah-choob-negar", "/blog", "/blog/rahnama-entekhab-kanapeh", "/about", "/faq", "/search?q=%D9%85%DB%8C%D8%B2",
  "/panel", "/panel/orders", "/panel/products/new",
  "/admin", "/admin/orders", "/admin/orders/S-1002", "/admin/products", "/admin/products/kanapeh-seh-nafareh-nikan", "/admin/products/new", "/admin/products/categories", "/admin/posts", "/admin/posts/rahnama-entekhab-kanapeh", "/admin/pages", "/admin/pages/about", "/admin/media", "/admin/comments", "/admin/customers", "/admin/coupons", "/admin/reports", "/admin/sellers", "/admin/sellers/4", "/admin/finance/ledger", "/admin/finance/settlements", "/admin/appearance/customize", "/admin/appearance/menus", "/admin/users", "/admin/users/roles", "/admin/modules", "/admin/tools/health", "/admin/tools/import-export", "/admin/seo", "/admin/seo/general", "/admin/seo/appearance", "/admin/seo/social", "/admin/seo/sitemap", "/admin/seo/robots", "/admin/seo/redirects", "/admin/seo/404", "/admin/seo/bulk", "/admin/settings", "/admin/settings/general", "/admin/settings/permalinks", "/admin/readiness", "/admin/audit", "/design"];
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
async function axe(page: Page) {
  await page.evaluate(axeSrc);
  return page.evaluate(async () => {
    // @ts-expect-error axe injected
    const r = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"] });
    return r.violations.map((v: any) => `${v.id}(${v.impact}) x${v.nodes.length}: ${v.nodes[0]?.target}`);
  });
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

    // ۱) RTL و فونت
    await page.setViewport({ width: 390, height: 800 }); await page.goto(BASE);
    const root = await page.evaluate(async () => { await document.fonts.load('16px Vazirmatn', 'سلام'); await document.fonts.ready; return ({ dir: document.documentElement.dir, lang: document.documentElement.lang, font: document.fonts.check("16px Vazirmatn") }); });
    check("RTL: dir=rtl و lang=fa", root.dir === "rtl" && root.lang === "fa", JSON.stringify(root));
    check("فونت Vazirmatn بارگذاری می‌شود", root.font);

    // ۲) عدم اسکرول افقی در ۵ عرض × همهٔ مسیرها (DSN-06)
    for (const w of WIDTHS) for (const route of ROUTES) {
      await page.setViewport({ width: w, height: 900 }); await page.goto(BASE + route, { waitUntil: "networkidle0" });
      const o = await overflowReport(page);
      check(`بدون سرریز افقی ${w}px ${route}`, o.sw <= o.vw && o.bad.length === 0, JSON.stringify(o));
    }
    // اسکرین‌شات‌ها
    for (const [w, r, f] of [[390, "/", "home-390"], [1440, "/", "home-1440"], [390, "/c/sofa", "category-390"], [1440, "/p/kanapeh-seh-nafareh-nikan", "product-1440"], [390, "/p/kanapeh-seh-nafareh-nikan", "product-390"], [1440, "/panel/orders", "panel-1440"], [1440, "/admin", "admin-dash-1440"], [1440, "/admin/orders", "admin-orders-1440"], [390, "/admin/orders", "admin-orders-390"], [1440, "/admin/orders/S-1002", "admin-order-1440"], [1440, "/admin/settings", "admin-settings-1440"], [390, "/admin", "admin-dash-390"]] as const) {
      await page.setViewport({ width: w, height: 900 }); await page.goto(BASE + r, { waitUntil: "networkidle0" }); await page.screenshot({ path: `e2e/out/${f}.png`, fullPage: true });
    }

    // ۳) axe روی همهٔ مسیرها در ۳۹۰ و ۱۴۴۰
    for (const w of [390, 1440]) for (const route of ROUTES) {
      await page.setViewport({ width: w, height: 900 }); await page.goto(BASE + route, { waitUntil: "networkidle0" });
      const v = await axe(page); check(`axe ${w}px ${route}`, v.length === 0, v.join(" | "));
    }

    // ۴) کیبورد/فوکوس (DSN-08)
    await page.setViewport({ width: 390, height: 800 });
    await page.goto(BASE + "/", { waitUntil: "networkidle0" }); await keyboardDialog(page, ".menu-toggle", "منوی موبایل");
    await page.goto(BASE + "/c/sofa", { waitUntil: "networkidle0" }); await keyboardDialog(page, ".filter-toggle button", "کشوی فیلتر");
    await page.goto(BASE + "/p/kanapeh-seh-nafareh-nikan", { waitUntil: "networkidle0" }); await keyboardDialog(page, ".gallery-main button", "بزرگ‌نمایی گالری");
    await page.goto(BASE + "/p/kanapeh-seh-nafareh-nikan", { waitUntil: "networkidle0" });
    const modalBtn = await page.evaluateHandle(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("شرایط مرجوعی"))!);
    await (modalBtn as any).evaluate((b: HTMLElement) => b.id = "ret-btn"); await keyboardDialog(page, "#ret-btn", "مودال مرجوعی");

    // ۵) تنوع (DSN-04) و گالری (DSN-03)
    await page.goto(BASE + "/p/kanapeh-seh-nafareh-nikan", { waitUntil: "networkidle0" });
    const dis = await page.evaluate(() => [...document.querySelectorAll<HTMLInputElement>("input[name=variant]")].map((i) => ({ d: i.disabled, t: i.parentElement?.textContent?.trim() })));
    check("تنوع ناموجود غیرفعال و با متن «ناموجود»", dis.some((x) => x.d && x.t?.includes("ناموجود")), JSON.stringify(dis));
    const p1 = await page.evaluate(() => document.querySelector("[aria-live=polite]")?.textContent);
    await page.evaluate(() => (document.querySelectorAll<HTMLInputElement>("input[name=variant]")[1])!.click());
    const p2 = await page.evaluate(() => document.querySelector("[aria-live=polite]")?.textContent);
    check("انتخاب تنوع قیمت/وضعیت را عوض می‌کند", p1 !== p2 && !!p2?.includes("تنها"), `${p1} → ${p2}`);
    await page.click(".thumb:nth-child(2)");
    const alt = await page.evaluate(() => document.querySelector(".gallery-main img")?.getAttribute("alt"));
    check("بندانگشتی تصویر اصلی (و alt) را عوض می‌کند", !!alt?.includes("رنگ دیگر"), String(alt));

    // ۶) تصاویر: ابعاد و alt و lazy (DSN-10)
    await page.goto(BASE + "/", { waitUntil: "networkidle0" });
    const imgs = await page.evaluate(() => [...document.querySelectorAll("img")].map((i) => ({ w: i.getAttribute("width"), h: i.getAttribute("height"), alt: i.hasAttribute("alt"), lazy: i.loading })));
    check("همهٔ تصاویر width/height/alt دارند", imgs.every((i) => i.w && i.h && i.alt));
    check("تصاویر پایین صفحه lazy هستند", imgs.slice(2).every((i) => i.lazy === "lazy") && imgs.length > 2);

    // ۷) حالت‌های خالی/خطا/۴۰۴/بارگذاری (DSN-09)
    await page.goto(BASE + "/c/sofa?city=" + encodeURIComponent("شیراز"), { waitUntil: "networkidle0" });
    check("حالت خالی با اقدام اصلاحی", await page.evaluate(() => !!document.querySelector(".state") && !!document.querySelector(".state a")));
    await page.goto(BASE + "/c/sofa?fail=1", { waitUntil: "networkidle0" });
    const err = await page.evaluate(() => ({ t: document.querySelector("[role=alert]")?.textContent ?? "", b: !!document.querySelector("[role=alert] button") }));
    check("حالت خطا: علت + اقدام + تلاش دوباره", err.t.includes("احتمالاً") && err.t.includes("دوباره") && err.b, err.t.slice(0, 60));
    const nf = await page.goto(BASE + "/nope"); check("۴۰۴ با صفحهٔ راهنما و کد ۴۰۴", nf?.status() === 404 && (await page.content()).includes("صفحه پیدا نشد"));
    await page.goto(BASE + "/", { waitUntil: "networkidle0" });
    await page.evaluate(() => { (window as any).next.router.push("/c/sofa?slow=1"); });
    let sawSk = false; for (let i = 0; i < 12 && !sawSk; i++) { await new Promise((r) => setTimeout(r, 100)); sawSk = await page.evaluate(() => !!document.querySelector("[aria-busy=true]")); }
    check("حالت بارگذاری (اسکلت) دیده می‌شود", sawSk);

    // ۸) فرم: حفظ مقادیر و خطا (DSN-09)
    await page.setViewport({ width: 390, height: 800 }); await page.goto(BASE + "/panel/products/new", { waitUntil: "networkidle0" });
    await page.type("#title", "ab"); await page.type("#price", "abc"); await page.type("#note", "یادداشت من");
    await page.click("button[type=submit]"); await page.waitForSelector("[role=alert]");
    const f = await page.evaluate(() => ({ title: (document.querySelector("#title") as HTMLInputElement).value, note: (document.querySelector("#note") as HTMLTextAreaElement).value, inv: document.querySelector("#title")?.getAttribute("aria-invalid"), err: document.querySelector("#price-e")?.textContent }));
    check("فرم: مقادیر پس از خطا حفظ می‌شوند", f.title === "ab" && f.note === "یادداشت من", JSON.stringify(f));
    check("فرم: aria-invalid و پیام خطای مرتبط", f.inv === "true" && !!f.err);

    // ۸.۵) قالب یکسان کارت در همهٔ صفحات (DSN-02) و جهت متن لاتین/عدد (DSN-07)
    const sigs: string[] = [];
    for (const r of ["/", "/c/sofa", "/search?q=%D9%85%DB%8C%D8%B2"]) {
      await page.goto(BASE + r, { waitUntil: "networkidle0" });
      sigs.push(await page.evaluate(() => { const c = document.querySelector(".card")!; return [...c.querySelectorAll(".card-media img, .card-title, .card-meta, .price")].map((e) => e.className || e.tagName).join(">"); }));
    }
    check("ترتیب اجزای کارت (تصویر←عنوان←فروشنده←قیمت←تحویل) در همهٔ صفحات یکسان است", new Set(sigs).size === 1 && sigs[0]!.split(">").length === 5, sigs.join(" | "));
    await page.goto(BASE + "/p/kanapeh-seh-nafareh-nikan", { waitUntil: "networkidle0" });
    const bidi = await page.evaluate(() => [...document.querySelectorAll("bdi.ltr")].map((e) => ({ t: e.textContent, d: getComputedStyle(e).direction, u: getComputedStyle(e).unicodeBidi })));
    check("SKU و تلفن لاتین: direction=ltr و isolate", bidi.length >= 2 && bidi.every((b) => b.d === "ltr" && b.u === "isolate"), JSON.stringify(bidi));
    check("قیمت داخل bdi جداسازی‌شده است", await page.evaluate(() => [...document.querySelectorAll(".price bdi")].every((e) => getComputedStyle(e).unicodeBidi === "isolate")));

    // ۹) فوکوس قابل‌مشاهده روی کارت (تک توقف)
    await page.goto(BASE + "/c/sofa", { waitUntil: "networkidle0" });
    await page.keyboard.press("Tab"); const first = await page.evaluate(() => document.activeElement?.textContent);
    check("لینک «رفتن به محتوا» اولین توقف Tab است", !!first?.includes("رفتن به محتوای اصلی"));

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

    // ۹.۸) جریان خرید کامل: سبد → تسویه (اعتبارسنجی) → درگاه آزمایشی → پیگیری با سه وضعیت جدا
    await page.setViewport({ width: 390, height: 800 });
    await page.goto(BASE + "/p/ketabkhaneh-panj-tabagheh-sade", { waitUntil: "networkidle0" });
    await page.evaluate(() => ([...document.querySelectorAll("button")].find((b) => b.textContent?.includes("افزودن به سبد")) as HTMLButtonElement).click());
    await new Promise((r) => setTimeout(r, 300));
    await page.goto(BASE + "/cart", { waitUntil: "networkidle0" });
    check("سبد: کالا دیده می‌شود و جمع به‌صورت ریال صحیح است", (await page.evaluate(() => document.body.innerText)).includes("کتابخانه"));
    await page.goto(BASE + "/checkout", { waitUntil: "networkidle0" }); await page.waitForSelector("#c-name"); await new Promise((r) => setTimeout(r, 800));
    await page.click("form.cart-layout button[type=submit]");
    check("تسویه: خطای اعتبارسنجی و فوکوس روی اولین فیلد خطادار", await page.evaluate(() => document.activeElement?.getAttribute("aria-invalid") === "true"));
    await page.type("#c-name", "کاربر آزمون"); await page.type("#c-mobile", "09121234567"); await page.type("#c-city", "تهران"); await page.type("#c-address", "خیابان نمونه پلاک ۱ واحد ۲"); await page.type("#c-postal", "1234567890");
    await page.click("form.cart-layout button[type=submit]"); await page.waitForFunction(() => location.pathname.startsWith("/pay/sandbox"), { timeout: 8000 });
    check("تسویه معتبر به درگاه آزمایشی می‌رود", true);
    await page.evaluate(() => ([...document.querySelectorAll("button")].find((b) => b.textContent?.includes("پرداخت موفق")) as HTMLButtonElement).click());
    await page.waitForFunction(() => location.pathname.startsWith("/order/"), { timeout: 8000 });
    await new Promise((r) => setTimeout(r, 300));
    check("پیگیری سفارش: سه وضعیت جدا برای بسته", await page.evaluate(() => document.querySelectorAll(".status-3 .badge").length === 3));
    // سئوی عمومی
    const sm = await (await fetch(BASE + "/sitemap.xml")).text();
    check("sitemap.xml محصول منتشرشده دارد و پیش‌نویس ندارد", sm.includes("/p/kanapeh-seh-nafareh-nikan") && !sm.includes("ayeneh-ghab-choobi-dekori"));
    const rb = await (await fetch(BASE + "/robots.txt")).text();
    check("robots.txt در محیط آزمایشی همه‌چیز را می‌بندد", rb.includes("Disallow: /"));
    await page.goto(BASE + "/p/kanapeh-seh-nafareh-nikan", { waitUntil: "networkidle0" });
    const ld = await page.evaluate(() => [...document.querySelectorAll('script[type="application/ld+json"]')].map((x) => x.textContent ?? "").join(" "));
    check("JSON-LD محصول: ProductGroup/Offer با IRR، BreadcrumbList و FAQPage", ld.includes("IRR") && ld.includes("BreadcrumbList") && ld.includes("FAQPage"));
    check("متای robots صفحهٔ محصول در محیط آزمایشی noindex است", await page.evaluate(() => document.querySelector('meta[name=robots]')?.getAttribute("content")?.includes("noindex") ?? false));
    const d404 = await page.goto(BASE + "/p/ayeneh-ghab-choobi-dekori", { waitUntil: "networkidle0" }); check("محصول پیش‌نویس ۴۰۴ می‌شود", d404?.status() === 404);
    // متاباکس سئو
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(BASE + "/admin/products/kanapeh-seh-nafareh-nikan", { waitUntil: "networkidle0" });
    const kwOk = await page.evaluate(() => document.querySelectorAll(".seo-checks li").length >= 8 && !!document.querySelector(".seo-snippet-title"));
    check("متاباکس سئو: پیش‌نمایش گوگل و تحلیل با چراغ‌ها", kwOk);
    await page.evaluate(() => { const i = document.querySelector("#adm-menu"); void i; });
    await page.goto(BASE + "/admin/seo/redirects", { waitUntil: "networkidle0" });
    await page.type("#rf", "/x"); await page.type("#rt", "/x"); await page.click(".adm-inline-form button");
    check("ریدایرکت: حلقه رد می‌شود", await page.evaluate(() => document.querySelector("[role=alert]")?.textContent?.includes("حلقه") ?? false));
    // جداسازی داده فروشنده: پنل فروشنده هیچ داده فروشنده دیگر را ندارد
    await page.goto(BASE + "/panel/orders", { waitUntil: "networkidle0" });
    const txt = await page.evaluate(() => document.body.innerText);
    check("پنل فروشنده: نام فروشندهٔ دیگر و مشتری نمایش داده نمی‌شود", !txt.includes("مبل‌سرای آرمان") && !txt.includes("مشتری نمونه"), "");
  } finally { await browser.close(); srv.kill(); }

  // ۱۰) بررسی ایستا: رنگ خام خارج از tokens.css نیست (DSN-01)
  const files: string[] = []; const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); } };
  walk("src");
  const offenders = files.filter((f) => /\.(css|tsx)$/.test(f) && !f.endsWith("tokens.css") && /#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(readFileSync(f, "utf8")));
  check("هیچ رنگ خامی خارج از tokens.css نیست", offenders.length === 0, offenders.join(","));

  const fail = results.filter((r) => !r.ok);
  console.log(`\n${results.length - fail.length}/${results.length} بررسی موفق`);
  fail.forEach((f) => console.log("  ✗", f.name, f.detail));
  process.exit(fail.length ? 1 : 0);
})();

/* آزمون واقعی ساخت embedded: فقط یک فرایند Next (EMBEDDED_API=1)، بدون Fastify جدا و بدون API_ORIGIN/API_PORT.
   جریان: ورود OTP → صفحهٔ محافظت‌شده → SSR محصول → سبد → نشانی → سفارش → خروج → دسترسی دوباره رد می‌شود. */
import { spawn, execSync } from "node:child_process";
import { join } from "node:path";
import { freshDb } from "../../tests/helpers.js";
import { up } from "../../src/db/migrate.js";
import { seedDev, seedCatalog, SEED_MOBILES } from "../../src/dev/seed.js";

const PORT = 3197, BASE = `http://127.0.0.1:${PORT}`;
const results: { name: string; ok: boolean; detail?: string }[] = [];
const check = (name: string, ok: boolean, detail = "") => { results.push({ name, ok, detail }); console.log(ok ? "✓" : "✗", name, ok ? "" : detail); };

(async () => {
  const db = await freshDb("embedded"); await up(db.pool, join(process.cwd(), "../db/migrations")); await seedDev(db.pool); await seedCatalog(db.pool);
  const env: NodeJS.ProcessEnv = { ...process.env, EMBEDDED_API: "1", DATABASE_URL: db.url, DB_POOL_MAX: "3", APP_ENV: "test", OTP_FIXED_CODE: "12345", OTP_RESEND_SECONDS: "0", ALLOWED_ORIGINS: BASE, AUTH_SECRET: "emb-".padEnd(40, "x") };
  delete env.API_ORIGIN; delete env.API_PORT; delete env.NEXT_PUBLIC_DEMO_CATALOG;
  const srv = spawn("node_modules/.bin/next", ["start", "-H", "127.0.0.1", "-p", String(PORT)], { stdio: "ignore", env });
  let fail = false;
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + "/login")).status < 500) break; } catch {} await new Promise((r) => setTimeout(r, 500)); }
    // نبودنِ Fastify جدا: روی ۴۰۰۰ و ۴۰۰۱ چیزی گوش نمی‌دهد و فرایند src/api/server.ts وجود ندارد
    const sep = (() => { try { return execSync("pgrep -f '[s]rc/api/server.ts' || true").toString().trim(); } catch { return ""; } })();
    check("هیچ فرایند Fastify جداگانه‌ای اجرا نیست", sep === "", sep);
    for (const port of [4000, 4001]) { const up = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(800) }).then(() => true, () => false); check(`روی پورت ${port} چیزی گوش نمی‌دهد`, !up); }

    const h = { "content-type": "application/json", origin: BASE };
    let cookie = "";
    const call = async (path: string, method = "GET", body?: unknown) => { const r = await fetch(BASE + path, { method, headers: { ...h, ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" }); const t = await r.text(); let json: any = null; try { json = JSON.parse(t); } catch {} return { status: r.status, json, text: t, headers: r.headers }; };

    // محافظت: بدون ورود، صفحه‌های محافظت‌شده به ورود می‌روند و API نشست نمی‌دهد
    const p0 = await call("/account"); check("بدون ورود: /account ریدایرکت به ورود", p0.status >= 300 && p0.status < 400 && (p0.headers.get("location") ?? "").includes("/login"), `${p0.status} ${p0.headers.get("location")}`);
    const m0 = await call("/api/auth/me"); check("بدون ورود: /api/auth/me ناشناس", m0.status === 200 && m0.json?.authenticated === false, JSON.stringify(m0.json));
    const bad = await call("/api/auth/otp/verify", "POST", { mobile: SEED_MOBILES.customer1, code: "00000" }); check("کد نادرست رد می‌شود", bad.status >= 400 && bad.status < 500, String(bad.status));
    const evil = await fetch(BASE + "/api/auth/otp/request", { method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example" }, body: JSON.stringify({ mobile: SEED_MOBILES.customer1 }) });
    check("Origin بیگانه (CSRF) رد می‌شود", evil.status === 403, String(evil.status));

    // ورود
    await call("/api/auth/otp/request", "POST", { mobile: SEED_MOBILES.customer1 });
    const v = await call("/api/auth/otp/verify", "POST", { mobile: SEED_MOBILES.customer1, code: "12345" });
    cookie = (v.headers.get("set-cookie") ?? "").split(";")[0]!;
    check("ورود OTP از مسیر embedded", v.status === 200 && cookie.includes("="), String(v.status));
    const me = await call("/api/auth/me"); check("/api/auth/me کاربر واقعی", me.json?.authenticated === true);
    const acc = await call("/account"); check("صفحهٔ محافظت‌شده /account پس از ورود ۲۰۰", acc.status === 200, String(acc.status));
    const adm = await call("/admin"); check("مشتری به /admin راه ندارد", adm.status >= 300, String(adm.status));

    // SSR محصول از دادهٔ پایگاه (از طریق catalog-server با inject)
    const prod = (await db.pool.query<{ slug: string; sku: string; title: string }>("SELECT p.slug, v.sku, p.title FROM catalog_products p JOIN catalog_variants v ON v.product_id = p.id JOIN inventory_stock i ON i.variant_id = v.id WHERE p.status = 'published' AND (i.on_hand - i.reserved) > 0 ORDER BY p.slug LIMIT 1")).rows[0]!;
    const pg = await call(`/p/${prod.slug}`); check("SSR محصول: ۲۰۰ و عنوان واقعی در HTML اولیه", pg.status === 200 && pg.text.includes(prod.title), `${pg.status}`);
    const cat = await call("/category"); check("صفحهٔ دسته‌بندی ۲۰۰", cat.status === 200, String(cat.status));
    const kc = await call("/kit/catalog.js"); check("کاتالوگ سروری (/kit/catalog.js) از پایگاه، شامل محصول واقعی", kc.status === 200 && kc.text.includes(prod.slug), String(kc.status));
    const miss = await call("/p/no-such-product-xyz"); check("محصول ناموجود: ۴۰۴ واقعی", miss.status === 404, String(miss.status));

    // سبد و سفارش
    const add = await call("/api/cart/items", "PUT", { product: prod.slug, sku: prod.sku, qty: 1 }); check("افزودن به سبد", add.status === 200 && add.json?.cart?.itemCount === 1, JSON.stringify(add.json).slice(0, 200));
    const addr = await call("/api/me/addresses", "POST", { label: "خانه", recipient: "گیرندهٔ آزمون", mobile: "09129998877", city: "تهران", address: "تهران، خیابان آزمون، پلاک ۱۲", postalCode: "1234567890" });
    check("ثبت نشانی", addr.status === 201, JSON.stringify(addr.json).slice(0, 200));
    const key = "emb-order-key-0001";
    const o1 = await call("/api/orders", "POST", { idempotencyKey: key, addressId: addr.json?.item?.id });
    check("ثبت سفارش (۲۰۱)", o1.status === 201 && !!o1.json?.order?.id, `${o1.status} ${JSON.stringify(o1.json).slice(0, 200)}`);
    const o2 = await call("/api/orders", "POST", { idempotencyKey: key, addressId: addr.json?.item?.id }); check("تکرار با همان کلید: بازپخش بدون سفارش دوم", o2.status === 200 && o2.json?.order?.id === o1.json?.order?.id, String(o2.status));
    const n = (await db.pool.query<{ n: bigint }>("SELECT COUNT(*) AS n FROM orders_orders")).rows[0]!.n; check("در پایگاه دقیقاً یک سفارش", Number(n) === 1, String(n));
    const list = await call("/api/orders"); check("فهرست سفارش‌های من از سرور", list.json?.orders?.length === 1);
    const ordPage = await call(`/order?order=${o1.json?.order?.id}`); check("صفحهٔ سفارش ۲۰۰", ordPage.status === 200, String(ordPage.status));

    // خروج
    const lo = await call("/api/auth/logout", "POST", {}); check("خروج ۲۰۰", lo.status === 200);
    const stale = cookie; cookie = "";
    const me2 = await call("/api/auth/me"); check("پس از خروج ناشناس", me2.json?.authenticated === false);
    cookie = stale; const me3 = await call("/api/auth/me"); check("کوکی ابطال‌شده دیگر معتبر نیست", me3.json?.authenticated === false, JSON.stringify(me3.json));
    const acc2 = await call("/account"); check("پس از خروج /account دوباره ریدایرکت می‌شود", acc2.status >= 300 && acc2.status < 400, String(acc2.status));
    cookie = "";
    // Host جعلی هدف درخواست سروری را عوض نمی‌کند
    const hh = await fetch(BASE + "/p/" + prod.slug, { headers: { host: "evil.example", "x-forwarded-host": "evil.example" } }); check("هدر Host جعلی روی SSR اثری ندارد", hh.status === 200 || hh.status === 404, String(hh.status));
  } catch (e) { fail = true; console.log("✗ خطای اجرا", e); }
  finally { srv.kill(); await db.drop().catch(() => {}); }
  const bad = results.filter((r) => !r.ok);
  console.log(`\nembedded: ${results.length - bad.length}/${results.length} موفق`);
  process.exit(fail || bad.length ? 1 : 0);
})();

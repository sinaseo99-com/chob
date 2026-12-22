/* تنظیمات ذخیره‌شدهٔ سئو روی robots.txt و sitemap.xml واقعیِ ساخت allowIndex=1: مسیر مسدود افزوده، فقط /p/ معتبر، و حالت indexing=closed.
   فایل جدا از robots-html.ts است تا آن آزمون بدون تغییر بماند. */
import { spawnSync, spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { freshDb } from "../../tests/helpers.js";
import { up } from "../../src/db/migrate.js";
import { seedDev, seedCatalog } from "../../src/dev/seed.js";

let fail = 0;
const check = (n: string, ok: boolean, d = "") => { console.log(ok ? "✓" : "✗", n, ok ? "" : d); if (!ok) fail++; };
const metaRobots = (h: string) => (h.match(/<meta[^>]+name="robots"[^>]*>/i)?.[0] ?? "").match(/content="([^"]*)"/)?.[1] ?? "";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const API_PORT = 4002, PORT = 3195, dist = ".next-robots-settings";
const db = await freshDb("robotsset"); await up(db.pool, join(process.cwd(), "../db/migrations")); await seedDev(db.pool); await seedCatalog(db.pool);
const api = spawn("node_modules/.bin/tsx", ["src/api/server.ts"], { cwd: join(process.cwd(), ".."), stdio: ["ignore", "inherit", "inherit"], env: { ...process.env, DATABASE_URL: db.url, API_PORT: String(API_PORT), APP_ENV: "test", AUTH_SECRET: "robots-".padEnd(40, "x"), NEXT_PUBLIC_ALLOW_INDEX: "1" } });
let apiOk = false;
for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${API_PORT}/api/catalog`)).ok) { apiOk = true; break; } } catch {} await wait(500); }
check("API آزمایشی بالا آمد", apiOk);
const env = { ...process.env, NEXT_PUBLIC_ALLOW_INDEX: "1", NEXT_DIST_DIR: dist, API_PORT: String(API_PORT) };
const b = spawnSync("npx", ["next", "build"], { env, stdio: "ignore" });
if (b.status !== 0) check("ساخت allowIndex=1", false, "build failed");
else {
  const srv = spawn("npx", ["next", "start", "-H", "127.0.0.1", "-p", String(PORT)], { env, stdio: "ignore", detached: true });
  try {
    const base = `http://127.0.0.1:${PORT}`;
    for (let i = 0; i < 60; i++) { try { if ((await fetch(base + "/robots.txt")).ok) break; } catch {} await wait(500); }
    // محصولات seed «نمونه»اند و عمداً وارد sitemap نمی‌شوند؛ برای سنجش قاعدهٔ /p/ یک محصول منتشرشده را واقعی علامت می‌زنیم
    await db.pool.query("UPDATE catalog_products SET is_sample = 0 WHERE slug = (SELECT slug FROM (SELECT p.slug FROM catalog_products p JOIN sellers_sellers s ON s.id = p.seller_id WHERE p.status = 'published' AND s.status = 'active' AND EXISTS (SELECT 1 FROM catalog_variants v WHERE v.product_id = p.id AND v.status = 'active') ORDER BY p.slug LIMIT 1) t)");
    const put = (v: object) => db.pool.query("INSERT INTO site_config(ckey, cvalue, version) VALUES ('seo', $1, 1) ON DUPLICATE KEY UPDATE cvalue = VALUES(cvalue), version = version + 1", [JSON.stringify(v)]);
    await put({ disallowPaths: ["/tmp-private"], sitemap: { products: true, articles: true, pages: true } }); await wait(3500);
    const r2 = await (await fetch(base + "/robots.txt")).text(); check("مسیر مسدود افزوده‌شده در robots.txt و Sitemap دارد", /Disallow: \/tmp-private/.test(r2) && /Sitemap:/i.test(r2), r2);
    const sm = await (await fetch(base + "/sitemap.xml")).text(); check("sitemap: مسیر /p/ دارد و /product/ ندارد", /\/p\/[^<]+<\/loc>/.test(sm) && !/\/product\//.test(sm), sm.slice(0, 300));
    await put({ sitemap: { products: false, articles: true, pages: true } }); await wait(3500);
    const smNoProd = await (await fetch(base + "/sitemap.xml")).text(); check("sitemap: خاموش‌کردن محصولات اعمال می‌شود", !/\/p\//.test(smNoProd), smNoProd.slice(0, 200));
    await put({ indexing: "closed" }); await wait(3500);
    const r3 = await (await fetch(base + "/robots.txt")).text(); const sm3 = await (await fetch(base + "/sitemap.xml")).text();
    check("indexing=closed: robots همه را می‌بندد و sitemap خالی است", /Disallow: \/\s*$/m.test(r3) && !/Allow: \//.test(r3) && !/<loc>/.test(sm3), r3 + sm3.slice(0, 200));
    const pg = await (await fetch(base + "/category")).text(); check("indexing=closed: HTML اولیه noindex", /noindex/.test(metaRobots(pg)), metaRobots(pg));
    await db.pool.query("DELETE FROM site_config WHERE ckey = 'seo'"); await wait(3500);
    const pg2 = await (await fetch(base + "/category")).text(); check("بدون تنظیم ذخیره‌شده و allowIndex=1: صفحه ایندکس‌پذیر", metaRobots(pg2) === "index, follow", metaRobots(pg2));
  } finally { try { process.kill(-srv.pid!); } catch {} rmSync(`web/${dist}`, { recursive: true, force: true }); rmSync(dist, { recursive: true, force: true }); }
}
api.kill(); await db.drop(); console.log(fail ? `FAILED ${fail}` : "ALL OK"); process.exit(fail ? 1 : 0);

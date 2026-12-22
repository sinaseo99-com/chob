/* دو ساخت واقعی (allowIndex خاموش/روشن) و سنجش robots.txt و متای robots در HTML اولیهٔ سرور (بدون اجرای جاوااسکریپت). */
import { assertPortFree, runId, runLogged, spawnLogged } from "./diag.js";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { freshDb } from "../../tests/helpers.js";
import { up } from "../../src/db/migrate.js";
import { seedDev, seedCatalog } from "../../src/dev/seed.js";

const PAGES = ["/", "/p/sofa-nava", "/category", "/blog", "/author"];
let fail = 0;
const check = (n: string, ok: boolean, d = "") => { console.log(ok ? "✓" : "✗", n, ok ? "" : d); if (!ok) fail++; };
const metaRobots = (h: string) => (h.match(/<meta[^>]+name="robots"[^>]*>/i)?.[0] ?? "").match(/content="([^"]*)"/)?.[1] ?? "";

const API_PORT = 4001;
const RUN = runId("robots"); console.log(`[run ${RUN}] شروع`);
for (const [p, w] of [[API_PORT, "API"], [3191, "next 0"], [3192, "next 1"], [3193, "demo"], [3194, "real-api-down"]] as const) await assertPortFree(p, w);
const db = await freshDb("robots"); await up(db.pool, join(process.cwd(), "../db/migrations")); await seedDev(db.pool); await seedCatalog(db.pool);
const api = spawnLogged(RUN, "api", "node_modules/.bin/tsx", ["src/api/server.ts"], { cwd: join(process.cwd(), ".."), env: { ...process.env, DATABASE_URL: db.url, API_PORT: String(API_PORT), APP_ENV: "test", AUTH_SECRET: "robots-".padEnd(40, "x") } });
let apiOk = false;
{ const t0 = Date.now(); while (Date.now() - t0 < 60000 && api.exitCode == null) { try { if ((await fetch(`http://127.0.0.1:${API_PORT}/api/catalog`)).ok) { apiOk = true; break; } } catch {} await new Promise((r) => setTimeout(r, 250)); } }
check("API آزمایشی بالا آمد و /api/catalog پاسخ می‌دهد", apiOk);
for (const [flag, port] of [["0", 3191], ["1", 3192]] as const) {
  const dist = `.next-robots-${flag}`;
  const env = { ...process.env, NEXT_PUBLIC_ALLOW_INDEX: flag, NEXT_DIST_DIR: dist, API_PORT: String(API_PORT) };
  const b = runLogged(RUN, `build-allow${flag}`, "npx", ["next", "build"], env);
  if (b.status !== 0) { check(`ساخت با allowIndex=${flag}`, false, "build failed"); continue; }
  const srv = spawnLogged(RUN, `next-allow${flag}`, "npx", ["next", "start", "-H", "127.0.0.1", "-p", String(port)], { env, detached: true });
  try {
    const base = `http://127.0.0.1:${port}`;
    { const t0 = Date.now(); let ready = false; while (Date.now() - t0 < 60000 && srv.exitCode == null) { try { if ((await fetch(base + "/robots.txt")).ok) { ready = true; break; } } catch {} await new Promise((r) => setTimeout(r, 250)); } if (!ready) throw new Error(`Next بالا نیامد؛ لاگ: e2e/out/${RUN}/`); }
    const txt = await (await fetch(base + "/robots.txt")).text();
    if (flag === "0") check("allowIndex=0: robots.txt همه را می‌بندد و sitemap ندارد", /Disallow: \/\s*$/m.test(txt) && !/Allow: \//.test(txt) && !/Sitemap:/i.test(txt), txt);
    else check("allowIndex=1: robots.txt باز است، /admin و /cart بسته، sitemap دارد", /Allow: \//.test(txt) && /Disallow: \/admin/.test(txt) && /Disallow: \/cart/.test(txt) && /Sitemap:/i.test(txt), txt);
    for (const p of PAGES) {
      const resp = await fetch(base + p); const html = await resp.text(); const m = metaRobots(html);
      check(`allowIndex=${flag} ${p}: وضعیت ۲۰۰ و فقط یک تگ robots`, resp.status === 200 && (html.match(/<meta[^>]+name="robots"/g) ?? []).length === 1, `${resp.status} x${(html.match(/<meta[^>]+name="robots"/g) ?? []).length}`);
      if (flag === "0") check(`allowIndex=0 ${p}: HTML اولیه noindex,nofollow دارد`, /noindex/.test(m) && /nofollow/.test(m), m);
      else check(`allowIndex=1 ${p}: HTML اولیه noindex ندارد`, m === "index, follow", m);
      check(`allowIndex=${flag} ${p}: canonical در HTML اولیه هست`, /<link[^>]+rel="canonical"/.test(html));
    }
    if (flag === "1") {
      // تنظیم ذخیره‌شده روی خروجی واقعی: مسیر مسدود اضافه، sitemap فقط /p/ معتبر؛ سپس بسته‌شدن کامل
      const put = (v: object) => db.pool.query("INSERT INTO site_config(ckey, cvalue, version) VALUES ('seo', $1, 1) ON DUPLICATE KEY UPDATE cvalue = VALUES(cvalue), version = version + 1", [JSON.stringify(v)]);
      await put({ disallowPaths: ["/tmp-private"], sitemap: { products: true, articles: true, pages: true } }); await new Promise((r) => setTimeout(r, 3500));
      const r2 = await (await fetch(base + "/robots.txt")).text(); check("allowIndex=1 + تنظیم: مسیر مسدود اضافه‌شده در robots.txt", /Disallow: \/tmp-private/.test(r2) && /Sitemap:/i.test(r2), r2);
      const sm = await (await fetch(base + "/sitemap.xml")).text(); check("allowIndex=1: sitemap مسیر /p/ دارد و /product/ و پیش‌نویس ندارد", /\/p\/[^<]+<\/loc>/.test(sm) && !/\/product\//.test(sm) && !/sample|draft/i.test(sm), sm.slice(0, 300));
      await put({ indexing: "closed" }); await new Promise((r) => setTimeout(r, 3500));
      const r3 = await (await fetch(base + "/robots.txt")).text(); const sm3 = await (await fetch(base + "/sitemap.xml")).text();
      check("allowIndex=1 + indexing=closed: robots همه را می‌بندد و sitemap خالی است", /Disallow: \/\s*$/m.test(r3) && !/Allow: \//.test(r3) && !/<loc>/.test(sm3), r3 + sm3.slice(0, 200));
      const pg = await (await fetch(base + "/category")).text(); check("indexing=closed: HTML اولیه noindex", /noindex/.test(metaRobots(pg)), metaRobots(pg));
      await db.pool.query("DELETE FROM site_config WHERE ckey = 'seo'");
    }
    const adm = await (await fetch(base + "/admin")).text();
    check(`allowIndex=${flag} /admin: همیشه noindex,nofollow`, /noindex/.test(metaRobots(adm)) && /nofollow/.test(metaRobots(adm)), metaRobots(adm));
  } finally { try { process.kill(-srv.pid!); } catch {} rmSync(`web/${dist}`, { recursive: true, force: true }); rmSync(dist, { recursive: true, force: true }); }
}

/* حالت دمو و قطع API: دمو صریح و همیشه noindex؛ در حالت واقعی با API قطع هرگز کاتالوگ نمونه نمایش داده نمی‌شود. */
const DEAD_API = 4999;
for (const sc of [{ name: "demo", demo: "1", port: 3193 }, { name: "real-api-down", demo: "0", port: 3194 }]) {
  const dist = `.next-robots-${sc.name}`;
  const env = { ...process.env, NEXT_PUBLIC_ALLOW_INDEX: "1", NEXT_PUBLIC_DEMO_CATALOG: sc.demo, NEXT_DIST_DIR: dist, API_PORT: String(DEAD_API), VERCEL: sc.demo === "0" ? "1" : "" };
  const b = runLogged(RUN, `build-${sc.name}`, "npx", ["next", "build"], env);
  if (b.status !== 0) { check(`ساخت سناریوی ${sc.name}`, false, "build failed"); continue; }
  const srv = spawnLogged(RUN, `next-${sc.name}`, "npx", ["next", "start", "-H", "127.0.0.1", "-p", String(sc.port)], { env, detached: true });
  try {
    const base = `http://127.0.0.1:${sc.port}`;
    { const t0 = Date.now(); let ready = false; while (Date.now() - t0 < 60000 && srv.exitCode == null) { try { if ((await fetch(base + "/robots.txt")).ok) { ready = true; break; } } catch {} await new Promise((r) => setTimeout(r, 250)); } if (!ready) throw new Error(`Next بالا نیامد؛ لاگ: e2e/out/${RUN}/`); }
    const txt = await (await fetch(base + "/robots.txt")).text();
    const r = await fetch(base + "/p/sofa-nava"); const html = await r.text();
    if (sc.demo === "1") {
      check("دمو (حتی با ALLOW_INDEX=1): robots.txt همه را می‌بندد", /Disallow: \/\s*$/m.test(txt) && !/Allow: \//.test(txt) && !/Sitemap:/i.test(txt), txt);
      check("دمو: صفحهٔ محصول ۲۰۰، noindex و اعلان دادهٔ نمونه", r.status === 200 && /noindex/.test(metaRobots(html)) && html.includes("data-demo-notice"), `${r.status} ${metaRobots(html)}`);
    } else {
      check("API قطع (حتی با VERCEL=1، بدون پرچم دمو): هیچ کاتالوگ نمونه‌ای نشان داده نمی‌شود", r.status !== 200 && !html.includes("مبل سه‌نفره نوا") && !html.includes("data-demo-notice"), `${r.status}`);
      const home = await fetch(base + "/"); check("API قطع: صفحهٔ اصلی ۲۰۰ با داده نمونه نیست", home.status !== 200 || !(await home.text()).includes("product-card"), `${home.status}`);
      const cj = await fetch(base + "/kit/catalog.js"); check("API قطع: catalog.js ۵۰۳", cj.status === 503, String(cj.status));
    }
  } finally { try { process.kill(-srv.pid!); } catch {} rmSync(`web/${dist}`, { recursive: true, force: true }); rmSync(dist, { recursive: true, force: true }); }
}
api.kill(); await db.drop(); console.log(fail ? `FAILED ${fail}` : "ALL OK"); process.exit(fail ? 1 : 0);

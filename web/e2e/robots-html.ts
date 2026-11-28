/* دو ساخت واقعی (allowIndex خاموش/روشن) و سنجش robots.txt و متای robots در HTML اولیهٔ سرور (بدون اجرای جاوااسکریپت). */
import { spawnSync, spawn } from "node:child_process";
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
const db = await freshDb("robots"); await up(db.pool, join(process.cwd(), "../db/migrations")); await seedDev(db.pool); await seedCatalog(db.pool);
const api = spawn("node_modules/.bin/tsx", ["src/api/server.ts"], { cwd: join(process.cwd(), ".."), stdio: ["ignore", "inherit", "inherit"], env: { ...process.env, DATABASE_URL: db.url, API_PORT: String(API_PORT), APP_ENV: "test", AUTH_SECRET: "robots-".padEnd(40, "x") } });
let apiOk = false;
for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${API_PORT}/api/catalog`)).ok) { apiOk = true; break; } } catch {} await new Promise((r) => setTimeout(r, 500)); }
check("API آزمایشی بالا آمد و /api/catalog پاسخ می‌دهد", apiOk);
for (const [flag, port] of [["0", 3191], ["1", 3192]] as const) {
  const dist = `.next-robots-${flag}`;
  const env = { ...process.env, NEXT_PUBLIC_ALLOW_INDEX: flag, NEXT_DIST_DIR: dist, API_PORT: String(API_PORT) };
  const b = spawnSync("npx", ["next", "build"], { env, stdio: "ignore" });
  if (b.status !== 0) { check(`ساخت با allowIndex=${flag}`, false, "build failed"); continue; }
  const srv = spawn("npx", ["next", "start", "-H", "127.0.0.1", "-p", String(port)], { env, stdio: "ignore", detached: true });
  try {
    const base = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 60; i++) { try { if ((await fetch(base + "/robots.txt")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 500)); }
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
    const adm = await (await fetch(base + "/admin")).text();
    check(`allowIndex=${flag} /admin: همیشه noindex,nofollow`, /noindex/.test(metaRobots(adm)) && /nofollow/.test(metaRobots(adm)), metaRobots(adm));
  } finally { try { process.kill(-srv.pid!); } catch {} rmSync(`web/${dist}`, { recursive: true, force: true }); rmSync(dist, { recursive: true, force: true }); }
}
api.kill(); await db.drop(); console.log(fail ? `FAILED ${fail}` : "ALL OK"); process.exit(fail ? 1 : 0);

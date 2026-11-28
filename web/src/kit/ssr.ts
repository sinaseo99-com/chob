import "server-only";
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";

/**
 * رندر سمت سرور با اجرای همان app.js بستهٔ طراحی روی بدنهٔ صفحه (بدون بازنویسی منطق).
 * نتیجه: محتوای پویا (کارت محصول، عنوان و قیمت، مقاله…) در HTML اولیه برای موتور جست‌وجو و کاربر بدون JS موجود است.
 * فقط برای صفحه‌های عمومی؛ سبد/تسویه/سفارش در مرورگر ساخته می‌شوند.
 */
const dir = path.join(process.cwd(), "public", "kit");
let cache: { catalog: string; app: string } | null = null;
const files = () => (cache ??= { catalog: fs.readFileSync(path.join(dir, "catalog.js"), "utf8"), app: fs.readFileSync(path.join(dir, "app.js"), "utf8") });

export function renderKit(page: string, body: string, urlPath: string): string {
  const { catalog, app } = files();
  const dom = new JSDOM(`<!doctype html><html lang="fa" dir="rtl"><body data-page="${page}">${body}</body></html>`, { url: `http://localhost${urlPath}`, runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window as unknown as { eval: (s: string) => void; document: Document; matchMedia?: unknown };
  w.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  try { w.eval(catalog); w.eval(app); } catch { return body; }
  w.document.querySelectorAll(".toast").forEach((e) => e.remove());
  const out = w.document.body.innerHTML;
  dom.window.close();
  return out;
}

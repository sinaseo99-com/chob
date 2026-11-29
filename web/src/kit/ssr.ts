import "server-only";
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import { catalogJs, fetchCatalog } from "@/lib/catalog-server";
import { fetchArticles, toKitArticle } from "@/lib/content-server";

/**
 * رندر سمت سرور با اجرای همان app.js بستهٔ طراحی روی بدنهٔ صفحه (بدون بازنویسی منطق).
 * نتیجه: محتوای پویا (کارت محصول، عنوان و قیمت، مقاله…) در HTML اولیه برای موتور جست‌وجو و کاربر بدون JS موجود است.
 * فقط برای صفحه‌های عمومی؛ سبد/تسویه/سفارش در مرورگر ساخته می‌شوند.
 */
const dir = path.join(process.cwd(), "public", "kit");
let appJs: string | null = null;
const app = () => (appJs ??= fs.readFileSync(path.join(dir, "app.js"), "utf8"));

export async function renderKit(page: string, body: string, urlPath: string): Promise<string> {
  const needsArticles = /^(blog-home|article-category|article|search|home|author)$/.test(page);
  const articles = needsArticles ? await fetchArticles() : []; // خطا → ContentUnavailable → صفحهٔ «در دسترس نیست»، نه مقالهٔ نمونه
  const catalog = catalogJs(await fetchCatalog(), articles.map(toKitArticle));
  const dom = new JSDOM(`<!doctype html><html lang="fa" dir="rtl"><body data-page="${page}">${body}</body></html>`, { url: `http://localhost${urlPath}`, runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window as unknown as { eval: (s: string) => void; document: Document; matchMedia?: unknown };
  w.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  try { w.eval(catalog); w.eval(app()); } catch { return body; }
  w.document.querySelectorAll(".toast").forEach((e) => e.remove());
  const out = w.document.body.innerHTML;
  dom.window.close();
  return out;
}

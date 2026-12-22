import "server-only";
import { brand } from "@/lib/brand";
import { apiFetch } from "@/lib/api-server";
import { siteConfig } from "@/lib/site-config";

/** منوهای ذخیره‌شده (سرصفحه/موبایل/پاورقی) روی HTML بستهٔ طراحی اعمال می‌شود؛ منوی خالی یا API در دسترس نیست ⇒ همان منوی پیش‌فرض طراحی (منو داده‌ٔ محتوایی نیست و چیزی ساختگی نشان داده نمی‌شود). */
type Item = { label: string; href: string; children?: Item[] };
type Menus = Partial<Record<"header" | "mobile" | "footer" | "mega", Item[]>>;
let cache: { at: number; v: Menus } | null = null;
async function load(): Promise<Menus> {
  if (brand.demoCatalog) return {};
  if (cache && Date.now() - cache.at < 5_000) return cache.v;
  const v: Menus = {};
  await Promise.all((["header", "mega", "mobile", "footer"] as const).map(async (loc) => {
    try { const r = await apiFetch(`/api/content/menus/${loc}`, { timeoutMs: 1500 }); if (r.status === 200) { const j = await r.json<{ items: Item[] }>(); if (j.items?.length) v[loc] = j.items; } } catch { /* پیش‌فرض طراحی */ }
  }));
  cache = { at: Date.now(), v }; return v;
}
const e = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const flat = (items: Item[]): Item[] => items.flatMap((i) => [i, ...flat(i.children ?? [])]);
export async function applyMenus(html: string): Promise<string> { return applyAppearance(await applyMenusOnly(html)); }
async function applyMenusOnly(html: string): Promise<string> {
  const m = await load(); if (!m.header && !m.mega && !m.mobile && !m.footer) return html;
  if (m.header) html = html.replace(/(<nav class="container header-nav"[^>]*>)([\s\S]*?)(<\/nav>)/, (_a, o: string, inner: string, c: string) => {
    let n = 0; const links = m.header!.map((i) => `<a href="${e(i.href)}">${e(i.label)}</a>`).join("");
    return o + inner.replace(/<a href="[^"]*">[^<]*<\/a>/g, () => (n++ === 0 ? "\u0000" : "")).replace("\u0000", links) + c;
  });
  // مگامنوی ذخیره‌شده: <details> بدون وابستگی به JS (قابل‌دسترس با صفحه‌کلید)؛ ستون‌ها = آیتم‌های سطح اول، لینک‌ها = زیرمنو
  if (m.mega) {
    const cols = m.mega.map((c) => `<div class="mega-col"><a class="mega-head" href="${e(c.href)}">${e(c.label)}</a>${(c.children ?? []).length ? `<ul>${flat(c.children!).map((k) => `<li><a href="${e(k.href)}">${e(k.label)}</a></li>`).join("")}</ul>` : ""}</div>`).join("");
    const box = `<details class="mega-menu" data-mega-menu><summary>دسته‌ها</summary><div class="mega-panel">${cols}</div></details>`;
    html = html.replace(/(<nav class="container header-nav"[^>]*>)/, (_a, o: string) => o + box);
  }
  if (m.mobile) html = html.replace(/(<aside class="mobile-drawer"[\s\S]*?<\/div>)((?:<a class="mobile-link"[^>]*>[^<]*<\/a>)+)/, (_a, head: string) => head + flat(m.mobile!).map((i) => `<a class="mobile-link" href="${e(i.href)}">${e(i.label)}</a>`).join(""));
  if (m.footer) html = html.replace(/(<div class="footer-main">[\s\S]*?<\/div><\/div>)<div><h3>[^<]*<\/h3><ul>[\s\S]*?<\/ul><\/div>/, (_a, head: string) => head + `<div><h3>پیوندها</h3><ul>${flat(m.footer!).map((i) => `<li><a href="${e(i.href)}">${e(i.label)}</a></li>`).join("")}</ul></div>`);
  return html;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const dropSection = (html: string, id: string) => html.replace(new RegExp(`<section[^>]*\\bid="${id}"[^>]*>[\\s\\S]*?</section>`), "");
/** ظاهر ذخیره‌شده (لوگو، رنگ، تراکم، اعلان، یادداشت پاورقی، بخش‌های صفحهٔ اصلی) روی HTML اولیه؛ بدون تنظیم ذخیره‌شده ⇒ بدون تغییر. */
export async function applyAppearance(html: string): Promise<string> {
  const c = await siteConfig(); if (!c || !c.stored.appearance) return html; const a = c.appearance, site = c.seo.siteName;
  if (html.includes('class="site-header"')) {
    const css = [a.accentColor && HEX.test(a.accentColor) ? `:root{--brand:${a.accentColor}}` : "", a.density === "compact" ? ".section{padding-block:22px}.section-head{margin-bottom:12px}" : ""].filter(Boolean).join("");
    if (css) html = html.replace('<div class="top-strip"', `<style data-site-appearance>${css}</style><div class="top-strip"`);
    if (c.logoUrl) html = html.replace(/(<header class="site-header">[\s\S]*?)<a class="wordmark" href="\/">[\s\S]*?<\/a>/, (_m, h: string) => `${h}<a class="wordmark" href="/" data-site-logo><img src="${e(c.logoUrl!)}" alt="${e(site || "خانه")}" style="max-height:48px;width:auto"></a>`);
    if (a.announcement.enabled && a.announcement.text) {
      const t = a.announcement.href ? `<a href="${e(a.announcement.href)}" style="color:inherit">${e(a.announcement.text)}</a>` : e(a.announcement.text);
      html = html.replace(/(<div class="top-strip"[^>]*>)[\s\S]*?(<\/div>)/, (_m, o: string, cl: string) => `${o}${t}${cl}`);
    }
  }
  if (a.footerNote && html.includes('class="footer-bottom"')) html = html.replace(/(<div class="footer-bottom">)/, `<p class="footer-note" data-site-footer-note>${e(a.footerNote)}</p>$1`);
  if (!a.homeSections.featured) { html = dropSection(html, "selected"); html = dropSection(html, "new"); }
  if (!a.homeSections.categories) html = dropSection(html, "categories");
  if (!a.homeSections.blog) html = dropSection(html, "guides");
  return html;
}

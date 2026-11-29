import "server-only";
import { brand } from "@/lib/brand";
import { apiFetch } from "@/lib/api-server";

/** منوهای ذخیره‌شده (سرصفحه/موبایل/پاورقی) روی HTML بستهٔ طراحی اعمال می‌شود؛ منوی خالی یا API در دسترس نیست ⇒ همان منوی پیش‌فرض طراحی (منو داده‌ٔ محتوایی نیست و چیزی ساختگی نشان داده نمی‌شود). */
type Item = { label: string; href: string; children?: Item[] };
type Menus = Partial<Record<"header" | "mobile" | "footer", Item[]>>;
let cache: { at: number; v: Menus } | null = null;
async function load(): Promise<Menus> {
  if (brand.demoCatalog) return {};
  if (cache && Date.now() - cache.at < 5_000) return cache.v;
  const v: Menus = {};
  await Promise.all((["header", "mobile", "footer"] as const).map(async (loc) => {
    try { const r = await apiFetch(`/api/content/menus/${loc}`, { timeoutMs: 1500 }); if (r.status === 200) { const j = await r.json<{ items: Item[] }>(); if (j.items?.length) v[loc] = j.items; } } catch { /* پیش‌فرض طراحی */ }
  }));
  cache = { at: Date.now(), v }; return v;
}
const e = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const flat = (items: Item[]): Item[] => items.flatMap((i) => [i, ...flat(i.children ?? [])]);
export async function applyMenus(html: string): Promise<string> {
  const m = await load(); if (!m.header && !m.mobile && !m.footer) return html;
  if (m.header) html = html.replace(/(<nav class="container header-nav"[^>]*>)([\s\S]*?)(<\/nav>)/, (_a, o: string, inner: string, c: string) => {
    let n = 0; const links = m.header!.map((i) => `<a href="${e(i.href)}">${e(i.label)}</a>`).join("");
    return o + inner.replace(/<a href="[^"]*">[^<]*<\/a>/g, () => (n++ === 0 ? "\u0000" : "")).replace("\u0000", links) + c;
  });
  if (m.mobile) html = html.replace(/(<aside class="mobile-drawer"[\s\S]*?<\/div>)((?:<a class="mobile-link"[^>]*>[^<]*<\/a>)+)/, (_a, head: string) => head + flat(m.mobile!).map((i) => `<a class="mobile-link" href="${e(i.href)}">${e(i.label)}</a>`).join(""));
  if (m.footer) html = html.replace(/(<div class="footer-main">[\s\S]*?<\/div><\/div>)<div><h3>[^<]*<\/h3><ul>[\s\S]*?<\/ul><\/div>/, (_a, head: string) => head + `<div><h3>پیوندها</h3><ul>${flat(m.footer!).map((i) => `<li><a href="${e(i.href)}">${e(i.label)}</a></li>`).join("")}</ul></div>`);
  return html;
}

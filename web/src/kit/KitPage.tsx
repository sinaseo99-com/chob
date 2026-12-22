import { kitSeo } from "./seo";
import type { Metadata } from "next";
import { KitRuntime } from "./KitRuntime";
import * as pages from "./pages-index";
import { renderKit } from "./ssr";
import { applyMenus } from "./menus";

/** بدنهٔ صفحهٔ بستهٔ طراحی را عیناً رندر می‌کند و رفتار kit را (app.js) بعد از بارگذاری وصل می‌کند. */
export type KitName = keyof typeof pages;
/** ssr: مسیر عمومی صفحه؛ اگر داده شود محتوای پویا هنگام ساخت سمت سرور رندر می‌شود. */
export async function KitPage({ name, ssr, askSlot }: { name: KitName; ssr?: string; askSlot?: boolean }) {
  const p = pages[name];
  let html = await applyMenus(ssr ? await renderKit(p.page.page, p.body, ssr) : p.body);
  if (askSlot) html = html.replace("</main>", "<div data-ask-slot></div></main>"); // محل پرتال «سؤال از فروشنده»
  return (
    <>
      <div data-kit-root={p.page.page} dangerouslySetInnerHTML={{ __html: html }} suppressHydrationWarning />
      <KitRuntime page={p.page.page} />
    </>
  );
}
export function kitMeta(name: KitName, over: Partial<Metadata> = {}): Metadata {
  const p = pages[name].page;
  return { title: p.title.replace(/ \| خانه‌آرا$/, ""), description: p.description, ...over };
}

/** صفحهٔ عمومی کیت که فقط عنوان/توضیح بسته را دارد: متای کامل (canonical/OG/robots) از kitSeo می‌آید، پس با allowIndex هم‌رفتار است. */
export function kitPublicMeta(name: KitName, path: string): Metadata {
  const m = kitMeta(name); return { ...m, ...kitSeo({ title: String(m.title), description: String(m.description ?? ""), path }) };
}

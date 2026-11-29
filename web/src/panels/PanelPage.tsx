import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PanelRuntime } from "./PanelRuntime";
import { panelLoaders as baseLoaders, panelRoutes as baseRoutes } from "./pages";
import { extraLoaders, extraRoutes } from "./extra";

const panelLoaders = { ...baseLoaders, ...extraLoaders };
const panelRoutes: string[] = [...baseRoutes, ...extraRoutes];

/** بدنهٔ صفحهٔ پنل را عیناً از بستهٔ طراحی رندر می‌کند و رفتار kit (app.js) را بعد از بارگذاری وصل می‌کند. */
export function panelParams(area: "admin" | "panel") {
  return panelRoutes.filter((r) => r === area || r.startsWith(area + "/")).map((r) => ({ slug: r.split("/").slice(1) }));
}
const key = (area: string, slug?: string[]) => [area, ...(slug ?? [])].join("/");

export async function panelMeta(area: "admin" | "panel", slug?: string[]): Promise<Metadata> {
  const load = panelLoaders[key(area, slug)];
  if (!load) return {};
  const { page } = await load();
  return { title: page.title.replace(/ \| خانه‌آرا$/, ""), description: page.description, robots: { index: false, follow: false } };
}
export async function PanelPage({ area, slug }: { area: "admin" | "panel"; slug?: string[] }) {
  const load = panelLoaders[key(area, slug)];
  if (!load) notFound();
  const { page } = await load();
  return (
    <>
      <div data-panel-root={page.route} dangerouslySetInnerHTML={{ __html: page.body }} suppressHydrationWarning />
      <PanelRuntime route={page.route} scope={page.scope} seller={page.seller} />
    </>
  );
}

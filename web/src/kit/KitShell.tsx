import { KitRuntime } from "./KitRuntime";
import { body as blogBody } from "./html/blog-home";
import { applyMenus } from "./menus";

const i = blogBody.indexOf("<main"), j = blogBody.indexOf("</main>");
const top = blogBody.slice(0, i), bottom = blogBody.slice(j + "</main>".length);

/** هدر، مگامنو، فوتر و پنجره‌های بستهٔ طراحی دور محتوای دلخواه (برای صفحه‌هایی که طرح اختصاصی ندارند). */
export async function KitShell({ children, page = "static" }: { children: React.ReactNode; page?: string }) {
  const [t, b] = await Promise.all([applyMenus(top), applyMenus(bottom)]);
  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: t }} suppressHydrationWarning />
      <main className="container" id="main">{children}</main>
      <div dangerouslySetInnerHTML={{ __html: b }} suppressHydrationWarning />
      <KitRuntime page={page} />
    </>
  );
}

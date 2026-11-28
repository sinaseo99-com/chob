import { KitRuntime } from "./KitRuntime";
import { body as blogBody } from "./html/blog-home";

const i = blogBody.indexOf("<main"), j = blogBody.indexOf("</main>");
const top = blogBody.slice(0, i), bottom = blogBody.slice(j + "</main>".length);

/** هدر، مگامنو، فوتر و پنجره‌های بستهٔ طراحی دور محتوای دلخواه (برای صفحه‌هایی که طرح اختصاصی ندارند). */
export function KitShell({ children, page = "static" }: { children: React.ReactNode; page?: string }) {
  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: top }} suppressHydrationWarning />
      <main className="container" id="main">{children}</main>
      <div dangerouslySetInnerHTML={{ __html: bottom }} suppressHydrationWarning />
      <KitRuntime page={page} />
    </>
  );
}

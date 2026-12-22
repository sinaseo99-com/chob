/* robots.txt و متای robots برای هر دو حالت NEXT_PUBLIC_ALLOW_INDEX (ADR-018).
   خروجی HTML اولیهٔ صفحه با web/e2e/robots-html.ts روی دو ساخت واقعی سنجیده می‌شود. */
import { describe, it, expect, vi, afterEach } from "vitest";

const load = async (flag: string | undefined) => {
  vi.resetModules();
  // API پیکربندی: تنظیمی ذخیره نشده (stored=false) ⇒ رفتار پیش‌فرض باز؛ قطع API رفتار جدا دارد (tests/site-outage.test.ts)
  vi.doMock("@/lib/api-server", () => ({ apiFetch: async () => ({ status: 200, json: async () => ({ seo: { siteName: "", titleTemplate: "%title%", defaultDescription: "", twitterCard: "summary_large_image", indexing: "inherit", disallowPaths: [], sitemap: { products: true, articles: true, pages: true } }, appearance: {}, stored: { seo: false, appearance: false }, ogImageUrl: null, logoUrl: null }) }) }));
  if (flag === undefined) vi.stubEnv("NEXT_PUBLIC_ALLOW_INDEX", ""); else vi.stubEnv("NEXT_PUBLIC_ALLOW_INDEX", flag);
  const robots = (await import("@/app/robots")).default;
  const { kitSeo } = await import("@/kit/seo");
  return { robots, kitSeo };
};
afterEach(() => { vi.unstubAllEnvs(); vi.doUnmock("@/lib/api-server"); });

describe("robots.txt", () => {
  it("allowIndex خاموش (پیش‌فرض): همه چیز بسته و بدون sitemap", async () => {
    for (const f of [undefined, "0", "true", "yes"]) {
      const { robots } = await load(f); const r = (await robots()) as any;
      expect(r.rules).toEqual([{ userAgent: "*", disallow: "/" }]);
      expect(r.sitemap).toBeUndefined();
    }
  });
  it("allowIndex=1: صفحات عمومی باز، بخش‌های خصوصی بسته، sitemap اعلام می‌شود", async () => {
    const { robots } = await load("1"); const r = (await robots()) as any;
    expect(r.rules[0].allow).toBe("/");
    expect(r.rules[0].disallow).toEqual(expect.arrayContaining(["/admin", "/panel", "/cart", "/checkout", "/account", "/pay", "/order", "/search"]));
    expect(r.sitemap).toMatch(/\/sitemap\.xml$/);
  });
});

describe("متای robots صفحه", () => {
  const o = { title: "ت", description: "د", path: "/p/x" };
  it("allowIndex خاموش: noindex,nofollow حتی بدون تنظیم صفحه", async () => {
    const { kitSeo } = await load(undefined);
    expect(kitSeo(o).robots).toEqual({ index: false, follow: false });
  });
  it("allowIndex=1: index,follow؛ تنظیم صفحه فقط می‌تواند سخت‌گیرانه‌تر کند", async () => {
    const { kitSeo } = await load("1");
    expect(kitSeo(o).robots).toEqual({ index: true, follow: true });
    expect(kitSeo({ ...o, noindex: true }).robots).toEqual({ index: false, follow: true });
    expect(kitSeo({ ...o, nofollow: true }).robots).toEqual({ index: true, follow: false });
  });
  it("allowIndex خاموش: تنظیم صفحه نمی‌تواند بازتر کند", async () => {
    const { kitSeo } = await load(undefined);
    expect(kitSeo({ ...o, noindex: false, nofollow: false }).robots).toEqual({ index: false, follow: false });
  });
});

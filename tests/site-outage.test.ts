/* رفتار ایندکس در قطع/کندی/تغییر تنظیمات: robots.txt، sitemap و متای robots صفحه از یک وضعیت پیکربندی می‌آیند.
   «دریافت نشد» با «تنظیمی ذخیره نشده» یکی نیست: بسته‌بودن از پنل با خطا/timeout دوباره باز نمی‌شود. */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";

type Mode = "open" | "closed" | "unstored" | "fail" | "timeout" | "http500";
const cfgBody = (indexing: "inherit" | "closed", stored: boolean) => ({
  seo: { siteName: "", titleTemplate: "%title%", defaultDescription: "", twitterCard: "summary_large_image", indexing, disallowPaths: [], sitemap: { products: true, articles: true, pages: true } },
  appearance: { accentColor: null, density: "comfortable", footerNote: "", announcement: { enabled: false, text: "", href: null }, homeSections: { featured: true, categories: true, blog: true } },
  stored: { seo: stored, appearance: false }, ogImageUrl: null, logoUrl: null,
});
const ENTRIES = { open: true, entries: [{ path: "/", kind: "home", lastmod: null }, { path: "/p/sofa-nava", kind: "product", lastmod: "2026-03-04T05:06:07.000Z" }] };
let mode: Mode = "open"; let calls = 0;
const fakeApi = async (path: string) => {
  if (path === "/api/site/public-config") {
    calls++;
    if (mode === "fail") throw new Error("ECONNREFUSED");
    if (mode === "timeout") throw new DOMException("timed out", "TimeoutError");
    if (mode === "http500") return { status: 500, json: async () => ({}) };
    return { status: 200, json: async () => cfgBody(mode === "closed" ? "closed" : "inherit", mode !== "unstored") };
  }
  if (path === "/api/site/sitemap-entries") return { status: 200, json: async () => ENTRIES }; // کاتالوگ/فهرست در دسترس است
  throw new Error("unexpected " + path);
};
const load = async (env: { allow?: string; demo?: string }) => {
  vi.resetModules(); calls = 0;
  vi.stubEnv("NEXT_PUBLIC_ALLOW_INDEX", env.allow ?? ""); vi.stubEnv("NEXT_PUBLIC_DEMO_CATALOG", env.demo ?? "");
  vi.doMock("@/lib/api-server", () => ({ apiFetch: fakeApi }));
  const robots = (await import("@/app/robots")).default, sitemap = (await import("@/app/sitemap")).default;
  const { withSite, kitSeo } = await import("@/kit/seo"); const sc = await import("@/lib/site-config");
  const meta = async () => (await withSite(kitSeo({ title: "ت", description: "د", path: "/p/x" }))).robots as { index: boolean; follow: boolean };
  return { robots: async () => (await robots()) as any, sitemap, meta, sc };
};
const CLOSED_ROBOTS = [{ userAgent: "*", disallow: "/" }];
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-22T10:00:00Z")); mode = "open"; });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.doUnmock("@/lib/api-server"); });
const tick = (ms: number) => vi.setSystemTime(new Date(Date.now() + ms));

describe("شعار سایت (تنظیمات همگانی) در عنوان صفحهٔ اصلی", () => {
  it("فقط در صفحهٔ اصلی و فقط وقتی تنظیم شده؛ تکراری اضافه نمی‌شود", async () => {
    const { withSite, kitSeo } = await import("@/kit/seo");
    vi.resetModules(); vi.stubEnv("NEXT_PUBLIC_ALLOW_INDEX", "1");
    vi.doMock("@/lib/api-server", () => ({ apiFetch: async () => ({ status: 200, json: async () => ({ ...cfgBody("inherit", false), general: { tagline: "همه‌چیز برای خانه" } }) }) }));
    const m2 = await import("@/kit/seo");
    const home = await m2.withSite(m2.kitSeo({ title: "خانه", description: "د", path: "/" }), { home: true }); expect(JSON.stringify(home.title)).toContain("همه‌چیز برای خانه");
    const other = await m2.withSite(m2.kitSeo({ title: "ت", description: "د", path: "/p/x" })); expect(JSON.stringify(other.title)).not.toContain("همه‌چیز برای خانه");
    expect(JSON.stringify((await m2.withSite(home, { home: true })).title).split("همه‌چیز برای خانه").length).toBe(2);
    void withSite; void kitSeo;
  });
});

describe("محیط آزمایشی/دمو: همیشه بسته", () => {
  it("دمو و allowIndex خاموش: robots/sitemap/متا بسته، حتی اگر تنظیم ذخیره‌شده باز باشد", async () => {
    for (const env of [{ demo: "1", allow: "1" }, { allow: "" }, { allow: "0" }]) {
      const x = await load(env); mode = "open";
      expect((await x.robots()).rules).toEqual(CLOSED_ROBOTS); expect(await x.sitemap()).toEqual([]); expect(await x.meta()).toEqual({ index: false, follow: false });
    }
  });
});
describe("محیط اجازه‌دهنده", () => {
  it("تنظیم باز یا «ذخیره‌نشده»: صفحات عمومی باز، sitemap از فهرست API", async () => {
    for (const m of ["open", "unstored"] as Mode[]) {
      const x = await load({ allow: "1" }); mode = m; const r = await x.robots();
      expect(r.rules[0].allow).toBe("/"); expect(r.sitemap).toMatch(/sitemap\.xml$/);
      const sm = await x.sitemap(); expect(sm.map((u: any) => u.url.replace(/^https?:\/\/[^/]+/, ""))).toEqual(["/", "/p/sofa-nava"]); expect(sm[1]!.lastModified).toEqual(new Date("2026-03-04T05:06:07.000Z"));
      expect(await x.meta()).toEqual({ index: true, follow: true });
    }
  });
  it("تنظیم ذخیره‌شدهٔ closed: همه‌چیز بسته", async () => {
    const x = await load({ allow: "1" }); mode = "closed";
    expect((await x.robots()).rules).toEqual(CLOSED_ROBOTS); expect(await x.sitemap()).toEqual([]); expect(await x.meta()).toEqual({ index: false, follow: false });
  });
});
describe("قطع یا کندی endpoint تنظیمات درحالی‌که کاتالوگ/فهرست در دسترس است", () => {
  for (const m of ["fail", "timeout", "http500"] as Mode[]) it(`${m} بدون تنظیم معتبر قبلی: پاسخ محدودکننده، نه ایندکس‌پذیر`, async () => {
    const x = await load({ allow: "1" }); mode = m;
    expect((await x.robots()).rules).toEqual(CLOSED_ROBOTS); expect((await x.robots()).sitemap).toBeUndefined(); expect(await x.sitemap()).toEqual([]); expect(await x.meta()).toEqual({ index: false, follow: false });
    expect((await x.sc.siteSnapshot()).status).toBe("unavailable");
  });
  it("پنل بسته کرده؛ سپس قطع/timeout: همچنان بسته (بدون بازشدن مجدد)، حتی پس از ساعت‌ها", async () => {
    const x = await load({ allow: "1" }); mode = "closed"; expect((await x.robots()).rules).toEqual(CLOSED_ROBOTS);
    mode = "timeout"; tick(5_000); expect((await x.sc.siteSnapshot()).status).toBe("stale");
    expect((await x.robots()).rules).toEqual(CLOSED_ROBOTS); expect(await x.sitemap()).toEqual([]); expect(await x.meta()).toEqual({ index: false, follow: false });
    tick(6 * 3600_000); expect((await x.robots()).rules).toEqual(CLOSED_ROBOTS); expect(await x.meta()).toEqual({ index: false, follow: false });
  });
  it("تنظیم باز معتبر قبلی: در بازهٔ مجاز ادامه می‌دهد، پس از آن محدودکننده می‌شود", async () => {
    const x = await load({ allow: "1" }); mode = "open"; expect((await x.meta()).index).toBe(true);
    mode = "fail"; tick(4_000); expect((await x.sc.siteSnapshot()).status).toBe("stale"); expect((await x.meta()).index).toBe(true);
    tick(x.sc.STALE_OPEN_MS + 5_000); expect((await x.sc.siteSnapshot()).status).toBe("unavailable");
    expect((await x.robots()).rules).toEqual(CLOSED_ROBOTS); expect(await x.sitemap()).toEqual([]); expect(await x.meta()).toEqual({ index: false, follow: false });
  });
  it("بازگشت endpoint: بدون بازماندن در حالت خطا، تنظیم واقعی اعمال می‌شود", async () => {
    const x = await load({ allow: "1" }); mode = "fail"; expect((await x.robots()).rules).toEqual(CLOSED_ROBOTS);
    mode = "open"; tick(4_000); expect((await x.robots()).rules[0].allow).toBe("/"); expect((await x.meta()).index).toBe(true);
  });
});
describe("تغییر تنظیمات و کش", () => {
  it("در بازهٔ کش یک بار دریافت؛ بعد از آن تغییر پنل (باز→بسته) دیده می‌شود", async () => {
    const x = await load({ allow: "1" }); mode = "open"; await x.robots(); await x.sitemap(); await x.meta(); expect(calls).toBe(1);
    mode = "closed"; expect((await x.robots()).rules[0].allow).toBe("/"); // هنوز کش
    tick(3_500); expect((await x.robots()).rules).toEqual(CLOSED_ROBOTS); expect(await x.sitemap()).toEqual([]); expect(calls).toBe(2);
  });
});

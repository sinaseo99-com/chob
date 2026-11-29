import type { PanelMeta } from "./pages";

/** صفحه‌های پنل که در بستهٔ طراحی نبودند؛ از قالب یک صفحهٔ فروشنده ساخته می‌شوند و محتوا را live-admin.js پر می‌کند. */
export const extraRoutes = ["panel/coupons"] as const;

export const extraLoaders: Record<string, () => Promise<{ page: PanelMeta }>> = {
  "panel/coupons": async () => {
    const { page: base } = (await import("./html/panel__finance")) as unknown as { page: PanelMeta };
    const i = base.body.indexOf('<main class="content reveal" id="main">');
    const j = base.body.indexOf("</main>");
    const main =
      '<main class="content reveal" id="main"><nav class="breadcrumb" aria-label="مسیر صفحه"><a class="" href="/panel">پیشخوان</a><svg class="icon" aria-hidden="true"><use href="#i-chevron"></use></svg><span aria-current="page">کوپن‌های من</span></nav>' +
      '<div class="page-heading"><div><h1>کوپن‌های من</h1><p>کوپن‌های فقط برای فروشگاه خودت؛ تخفیف از سهم خودت کسر می‌شود و ارزیابی در سرور انجام می‌شود.</p></div><div class="actions"></div></div></main>';
    return {
      page: {
        ...base,
        route: "panel/coupons",
        title: "کوپن‌های من | خانه‌آرا",
        description: "کوپن‌های همین فروشگاه.",
        body: (i >= 0 && j > i ? base.body.slice(0, i) + main + base.body.slice(j + "</main>".length) : base.body).replace("<b>حساب مالی من</b>", "<b>کوپن‌های من</b>"),
      },
    };
  },
};

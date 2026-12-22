import type { PanelMeta } from "./pages";

/** صفحه‌های پنل که در بستهٔ طراحی نبودند؛ از قالب یک صفحهٔ فروشنده ساخته می‌شوند و محتوا را live-admin.js پر می‌کند. */
export const extraRoutes = ["panel/coupons", "panel/import-export", "admin/subscriptions"] as const;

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
  "panel/import-export": async () => {
    const { page: base } = (await import("./html/panel__finance")) as unknown as { page: PanelMeta };
    return { page: shell(base, "panel/import-export", "درون‌ریزی و برون‌بری | خانه‌آرا", "قیمت و موجودی فروشگاه خودت با CSV؛ پیش‌نمایش اثر پیش از اعمال.", "درون‌ریزی و برون‌بری", "برون‌بری و درون‌ریزی قیمت و موجودی با پیش‌نمایش اثر و گزارش خطا.", "پیشخوان", "/panel", "<b>حساب مالی من</b>") };
  },
  "admin/subscriptions": async () => {
    const { page: base } = (await import("./html/admin__coupons")) as unknown as { page: PanelMeta };
    return { page: shell(base, "admin/subscriptions", "اشتراک فروشندگان | خانه‌آرا", "طرح‌ها و اشتراک‌های sandbox فروشندگان.", "اشتراک فروشندگان (sandbox)", "طرح، دوره، صورتحساب و تمدید؛ فقط sandbox و فروش واقعی خاموش.", "پیشخوان", "/admin", "") };
  },
};
function shell(base: PanelMeta, route: string, title: string, description: string, h1: string, lead: string, crumb: string, crumbHref: string, label: string): PanelMeta {
  const i = base.body.indexOf('<main class="content reveal" id="main">');
  const j = base.body.indexOf("</main>");
  const main = `<main class="content reveal" id="main"><nav class="breadcrumb" aria-label="مسیر صفحه"><a class="" href="${crumbHref}">${crumb}</a><svg class="icon" aria-hidden="true"><use href="#i-chevron"></use></svg><span aria-current="page">${h1}</span></nav><div class="page-heading"><div><h1>${h1}</h1><p>${lead}</p></div><div class="actions"></div></div></main>`;
  const body = i >= 0 && j > i ? base.body.slice(0, i) + main + base.body.slice(j + "</main>".length) : base.body;
  return { ...base, route, title, description, body: label ? body.replace(label, `<b>${h1}</b>`) : body };
}

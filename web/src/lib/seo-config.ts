/* تنظیم سئو (الگوهای عنوان/توضیح مثل یوست). صفحه‌های سایت و صفحهٔ «سئو» در پنل از همین‌جا می‌خوانند. نمونه است و ذخیره نمی‌شود. */
import { brand } from "./brand";
export const seoSettings = {
  separator: "|",
  templates: {
    product: { title: "%%title%% %%sep%% %%category%% %%sep%% %%sitename%%", description: "%%excerpt%% خرید آنلاین با ارسال به سراسر کشور از %%sitename%%." },
    category: { title: "%%title%% %%sep%% %%sitename%%", description: "%%excerpt%%" },
    post: { title: "%%title%% %%sep%% %%sitename%%", description: "%%excerpt%%" },
    page: { title: "%%title%% %%sep%% %%sitename%%", description: "%%excerpt%%" },
    seller: { title: "فروشگاه %%title%% %%sep%% %%sitename%%", description: "محصولات %%title%% در %%sitename%%." },
    home: { title: "%%sitename%% %%sep%% %%tagline%%", description: "خرید مبلمان، میز، کتابخانه و لوازم چوبی از %%sitename%%؛ نمونهٔ آزمایشی." },
  },
  social: { ogImage: "/sample/hero.svg", twitterCard: "summary_large_image", facebook: "", instagram: "", twitter: "" },
  sitemap: { enabled: true, includeProducts: true, includeCategories: true, includePosts: true, includePages: true, includeSellers: false },
  robotsTxt: "User-agent: *\nDisallow: /admin\nDisallow: /panel\nDisallow: /cart\nDisallow: /checkout\nDisallow: /account\nDisallow: /pay\nDisallow: /order\nDisallow: /search",
  organization: { name: "", type: "Organization", logo: "" },
};
export type TemplateKey = keyof typeof seoSettings.templates;
/** جایگزینی متغیرهای %%...%% (مثل یوست). متغیر ناشناخته بدون تغییر می‌ماند تا در پنل دیده شود. */
export function resolveTemplate(tpl: string, vars: Record<string, string>): string {
  const all: Record<string, string> = { sitename: brand.name, sep: seoSettings.separator, tagline: brand.tagline, ...vars };
  return tpl.replace(/%%(\w+)%%/g, (m, k) => (k in all ? all[k]! : m)).replace(/\s+/g, " ").trim();
}
export const SEO_VARIABLES: [string, string][] = [["%%title%%", "عنوان محتوا"], ["%%sitename%%", "نام سایت"], ["%%sep%%", "جداکننده"], ["%%tagline%%", "شعار سایت"], ["%%category%%", "دستهٔ اصلی"], ["%%excerpt%%", "خلاصه"], ["%%price%%", "قیمت"], ["%%seller%%", "فروشنده"]];

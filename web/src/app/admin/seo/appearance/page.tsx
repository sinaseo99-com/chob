import { SettingsPanel } from "@/components/admin/SettingsPanel";
import { seoTabs } from "@/lib/admin-config";
import { SEO_VARIABLES, seoSettings, resolveTemplate } from "@/lib/seo-config";
import { products, categoryBySlug } from "@/lib/sample-data";
export const metadata = { title: "ظاهر در جستجو" };
export default function Appearance() {
  const c = seoTabs.appearance!; const p = products[0]!; const cat = categoryBySlug(p.categorySlug)?.title ?? "";
  const vars = { title: p.title, excerpt: p.shortDescription, category: cat, price: "۱۸٫۵۰۰٫۰۰۰ تومان", seller: p.sellerName };
  return (<><h1>{c.title}</h1><p className="adm-lead">{c.lead}</p>
    <section aria-labelledby="pv"><h2 id="pv">پیش‌نمایش با «{p.title}»</h2>
      <div className="seo-snippet is-desktop"><div className="seo-snippet-title">{resolveTemplate(seoSettings.templates.product.title, vars)}</div><div className="seo-snippet-desc">{resolveTemplate(seoSettings.templates.product.description, vars)}</div></div>
      <details><summary>فهرست متغیرها</summary><div className="adm-table-wrap" role="region" aria-label="جدول" tabIndex={0}><table className="widefat striped"><caption className="sr-only">متغیرهای قالب</caption><thead><tr><th scope="col">متغیر</th><th scope="col">معنی</th></tr></thead><tbody>{SEO_VARIABLES.map(([k, d]) => <tr key={k}><td><bdi className="ltr">{k}</bdi></td><td>{d}</td></tr>)}</tbody></table></div></details></section>
    <SettingsPanel tabs={c.tabs} /></>);
}

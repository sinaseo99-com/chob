import { BulkEditor } from "@/components/admin/SeoTools";
import { products, posts, pages } from "@/lib/sample-data";
import { resolveTemplate, seoSettings } from "@/lib/seo-config";
export const metadata = { title: "ویرایش انبوه" };
export default function Bulk() {
  const rows = [
    ...products.map((p) => ({ id: p.slug, title: p.title, seoTitle: p.seo.title ?? resolveTemplate(seoSettings.templates.product.title, { title: p.title }), desc: p.seo.metaDescription ?? "" })),
    ...posts.map((p) => ({ id: p.slug, title: p.title, seoTitle: p.seo.title ?? resolveTemplate(seoSettings.templates.post.title, { title: p.title }), desc: p.seo.metaDescription ?? "" })),
    ...pages.map((p) => ({ id: `pg-${p.slug}`, title: p.title, seoTitle: p.seo.title ?? resolveTemplate(seoSettings.templates.page.title, { title: p.title }), desc: p.seo.metaDescription ?? "" })),
  ];
  return (<><h1>ویرایش انبوه سئو</h1><p className="adm-lead">عنوان و توضیح متای همهٔ محتوا را یک‌جا ببینید و اصلاح کنید؛ چراغ هر خانه طول را می‌سنجد.</p><BulkEditor rows={rows} /></>);
}

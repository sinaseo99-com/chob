import Link from "next/link";
import { Postbox } from "@/components/admin/Postbox";
import { Light } from "@/components/admin/SeoMetabox";
import { adminProducts } from "@/lib/admin-data";
import { postRows, pageRows, redirects, notFoundLog } from "@/lib/admin-data2";
import { brand } from "@/lib/brand";
export const metadata = { title: "سئو" };
const cnt = (a: { seoScore?: string; seo?: string }[], k: string) => a.filter((x) => (x.seoScore ?? x.seo) === k).length;
export default function Seo() {
  const rows: [string, { seoScore?: string; seo?: string }[]][] = [["محصولات", adminProducts], ["نوشته‌ها", postRows], ["برگه‌ها", pageRows]];
  return (
    <>
      <h1>سئو <span className="badge badge-sample">نمونه</span></h1>
      <p className="adm-lead">همهٔ کارهای افزونهٔ Yoast SEO اینجا هم‌ارز دارد: قالب عنوان و توضیح، تحلیل سئو و خوانایی هر محتوا، پیش‌نمایش گوگل، Open Graph، JSON-LD، breadcrumb، نقشهٔ سایت، robots.txt، ریدایرکت، پایش ۴۰۴ و ویرایش انبوه.</p>
      {!brand.allowIndex && <div className="notice notice-warning" role="status"><p>ایندکس‌کردن بسته است (noindex و robots «Disallow: /»)؛ سایت آزمایشی است. با تنظیم NEXT_PUBLIC_ALLOW_INDEX=1 در انتشار واقعی باز می‌شود.</p></div>}
      <div className="adm-cols two">
        <Postbox title="وضعیت سئوی محتوا">
          <div className="adm-table-wrap" role="region" aria-label="جدول" tabIndex={0}><table className="widefat striped"><caption className="sr-only">امتیاز سئو</caption><thead><tr><th scope="col">نوع</th><th scope="col"><Light s="good" /> خوب</th><th scope="col"><Light s="ok" /> قابل‌بهبود</th><th scope="col"><Light s="bad" /> نیازمند کار</th></tr></thead>
            <tbody>{rows.map(([n, a]) => <tr key={n}><th scope="row">{n}</th><td>{cnt(a, "good")}</td><td>{cnt(a, "ok")}</td><td>{cnt(a, "bad")}</td></tr>)}</tbody></table></div>
        </Postbox>
        <Postbox title="مشکلات و اقدام‌ها">
          <ul className="plain"><li>{notFoundLog.length} مسیر ۴۰۴ ثبت‌شده — <Link href="/admin/seo/404">بررسی</Link></li><li>{redirects.filter((r) => r.status === "active").length} ریدایرکت فعال — <Link href="/admin/seo/redirects">مدیریت</Link></li><li>محصولات بدون کلیدواژهٔ کانونی: {adminProducts.filter((p) => p.seoScore === "bad").length} — <Link href="/admin/seo/bulk">ویرایش انبوه</Link></li></ul>
        </Postbox>
      </div>
      <Postbox title="میانبرها"><ul className="plain"><li><Link href="/admin/seo/general">تنظیمات عمومی</Link></li><li><Link href="/admin/seo/appearance">ظاهر در جستجو (قالب‌ها)</Link></li><li><Link href="/admin/seo/social">شبکه‌های اجتماعی</Link></li><li><Link href="/admin/seo/sitemap">نقشهٔ سایت</Link></li><li><Link href="/admin/seo/robots">robots.txt</Link></li></ul></Postbox>
    </>
  );
}

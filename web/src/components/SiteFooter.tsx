import Link from "next/link";
import { brand } from "@/lib/brand";
import { topCategories } from "@/lib/sample-data";

export function SiteFooter() {
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div><h2 className="footer-h">{brand.name}</h2><p>{brand.tagline}. همهٔ اطلاعات این سایت نمونه و آزمایشی است.</p><p className="trust-slot">جای نماد اعتماد الکترونیکی (پس از دریافت)</p></div>
        <div><h2 className="footer-h">دسته‌ها</h2><ul>{topCategories.map((c) => <li key={c.slug}><Link href={`/c/${c.slug}`}>{c.title}</Link></li>)}</ul></div>
        <div><h2 className="footer-h">خدمات مشتریان</h2><ul><li><Link href="/faq">پرسش‌های پرتکرار</Link></li><li><Link href="/shipping">شیوهٔ ارسال</Link></li><li><Link href="/returns">شرایط مرجوعی</Link></li><li><Link href="/contact">تماس با ما</Link></li><li><Link href="/account">پیگیری سفارش</Link></li></ul></div>
        <div><h2 className="footer-h">فروشگاه</h2><ul><li><Link href="/about">دربارهٔ ما</Link></li><li><Link href="/blog">مجله</Link></li><li><Link href="/privacy">حریم خصوصی</Link></li><li><Link href="/terms">قوانین</Link></li><li><Link href="/panel">ورود فروشندگان (نمونه)</Link></li><li><Link href="/admin">مدیریت (نمونه)</Link></li><li><Link href="/design">راهنمای طراحی</Link></li></ul></div>
      </div>
      <div className="container footer-bottom">محیط آزمایشی محلی · تمام حقوق نمونه است.</div>
    </footer>
  );
}

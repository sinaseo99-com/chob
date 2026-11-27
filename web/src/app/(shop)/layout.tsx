import Link from "next/link";
import { brand, DEMO_DATA_NOTICE } from "@/lib/brand";
import { SiteHeader } from "@/components/SiteHeader";

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#main">رفتن به محتوای اصلی</a>
      <aside className="sample-banner" aria-label="اطلاعیه داده نمونه">{DEMO_DATA_NOTICE}{brand.isPlaceholder && " نام برند موقت است."}</aside>
      <SiteHeader />
      <main id="main" className="container section">{children}</main>
      <footer className="footer"><div className="container">محیط آزمایشی محلی · <Link href="/design">راهنمای طراحی</Link> · <Link href="/panel">ورود فروشندگان (نمونه)</Link> · <Link href="/admin">مدیریت (نمونه)</Link></div></footer>
    </>
  );
}

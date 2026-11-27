import type { Metadata } from "next";
import "@fontsource/vazirmatn/arabic-400.css";
import "@fontsource/vazirmatn/arabic-700.css";
import "@fontsource/vazirmatn/latin-400.css";
import "@fontsource/vazirmatn/latin-700.css";
import "@/styles/tokens.css";
import "@/styles/base.css";
import "@/styles/components.css";
import Link from "next/link";
import { brand, DEMO_DATA_NOTICE } from "@/lib/brand";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = {
  title: { default: brand.name, template: `%s | ${brand.name}` },
  description: "نمونهٔ آزمایشی فروشگاه لوازم خانه — محیط محلی، نه انتشار عمومی.",
  robots: { index: false, follow: false }, // پروژه محلی/آزمایشی است
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body>
        <a className="skip-link" href="#main">رفتن به محتوای اصلی</a>
        <aside className="sample-banner" aria-label="اطلاعیه داده نمونه">{DEMO_DATA_NOTICE}{brand.isPlaceholder && " نام برند موقت است."}</aside>
        <SiteHeader />
        <main id="main" className="container section">{children}</main>
        <footer className="footer"><div className="container">محیط آزمایشی محلی · <Link href="/design">راهنمای طراحی</Link> · <Link href="/panel">ورود فروشندگان (نمونه)</Link></div></footer>
      </body>
    </html>
  );
}

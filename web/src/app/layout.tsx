import type { Metadata } from "next";
import "@fontsource/vazirmatn/arabic-400.css";
import "@fontsource/vazirmatn/arabic-700.css";
import "@fontsource/vazirmatn/latin-400.css";
import "@fontsource/vazirmatn/latin-700.css";
import "@/styles/tokens.css";
import "@/styles/base.css";
import "@/styles/components.css";
import "@/styles/shop.css";
import "@/styles/admin.css";
import { brand } from "@/lib/brand";

export const metadata: Metadata = {
  title: { default: brand.name, template: `%s | ${brand.name}` },
  description: "نمونهٔ آزمایشی فروشگاه لوازم خانه — محیط محلی، نه انتشار عمومی.",
  robots: { index: false, follow: false }, // پروژه محلی/آزمایشی است؛ پنل‌ها هم هرگز نباید ایندکس شوند (SEC/SEO)
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body>{children}</body>
    </html>
  );
}

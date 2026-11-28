import type { Metadata } from "next";
import { brand } from "@/lib/brand";

export const metadata: Metadata = {
  title: { default: brand.name, template: `%s | ${brand.name}` },
  description: "نمونهٔ آزمایشی فروشگاه لوازم خانه — محیط محلی، نه انتشار عمومی.",
  robots: { index: false, follow: false }, // پروژه محلی/آزمایشی است؛ پنل‌ها هم هرگز نباید ایندکس شوند (SEC/SEO)
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl" className="no-js" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: 'document.documentElement.classList.remove("no-js")' }} /></head>
      <body>{children}</body>
    </html>
  );
}

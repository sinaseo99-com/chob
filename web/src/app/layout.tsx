import type { Metadata } from "next";
import { brand } from "@/lib/brand";
import { siteConfig } from "@/lib/site-config";

/** پیش‌فرض: noindex (پنل‌ها هرگز ایندکس نمی‌شوند). نام سایت و توضیح پیش‌فرض ذخیره‌شده فقط عنوان/توضیح را عوض می‌کند، نه ایندکس را. */
export async function generateMetadata(): Promise<Metadata> {
  const c = await siteConfig(); const name = (c?.stored.seo && c.seo.siteName) || brand.name;
  return { title: { default: name, template: `%s | ${name}` }, description: (c?.stored.seo && c.seo.defaultDescription) || "نمونهٔ آزمایشی فروشگاه لوازم خانه — محیط محلی، نه انتشار عمومی.", robots: { index: false, follow: false } };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl" className="no-js" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: 'document.documentElement.classList.remove("no-js")' }} /></head>
      <body>{children}</body>
    </html>
  );
}

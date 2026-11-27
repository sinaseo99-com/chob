import { brand, DEMO_DATA_NOTICE } from "@/lib/brand";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { CartProvider } from "@/components/Cart";
import { JsonLd } from "@/components/Bits";
import { orgLd, websiteLd } from "@/lib/seo";

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <CartProvider>
      <a className="skip-link" href="#main">رفتن به محتوای اصلی</a>
      <aside className="sample-banner" aria-label="اطلاعیه داده نمونه">{DEMO_DATA_NOTICE}{brand.isPlaceholder && " نام فروشگاه آزمایشی است."}</aside>
      <SiteHeader />
      <main id="main" className="container section">{children}</main>
      <SiteFooter />
      <JsonLd data={[orgLd(), websiteLd()]} />
    </CartProvider>
  );
}

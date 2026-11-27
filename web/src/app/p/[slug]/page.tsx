import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { bySlug, categories } from "@/lib/sample-data";
import { Gallery } from "@/components/Gallery";
import { VariantPicker } from "@/components/VariantPicker";
import { SampleBadge } from "@/components/SampleBadge";
import { Modal } from "@/components/Dialogs";
import { formatNumber } from "@/lib/format";

type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = bySlug((await params).slug);
  return { title: p?.title ?? "کالا", description: p ? `${p.title} — نمونهٔ آزمایشی` : undefined };
}
export default async function Product({ params }: Props) {
  const p = bySlug((await params).slug); if (!p) notFound();
  const cat = categories.find((c) => c.slug === p.categorySlug);
  return (
    <>
      <nav className="crumbs" aria-label="مسیر"><ol><li><a href="/">خانه</a></li><li><a href={`/c/${p.categorySlug}`}>{cat?.title}</a></li><li aria-current="page">{p.title}</li></ol></nav>
      <div className="pdp">
        <Gallery images={p.images} />
        <div>
          <h1>{p.title} <SampleBadge /></h1>
          <p>فروشنده: {p.sellerName} ({p.sellerCity}) · {p.delivery}</p>
          <VariantPicker variants={p.variants} />
          <h2>مشخصات</h2>
          <dl>
            <dt>جنس</dt><dd>{p.material}</dd>
            <dt>ابعاد (سانتی‌متر)</dt><dd><bdi className="num">{formatNumber(p.dimensions.w)} × {formatNumber(p.dimensions.d)} × {formatNumber(p.dimensions.h)}</bdi></dd>
            <dt>ضمانت</dt><dd><bdi className="num">{formatNumber(p.warrantyMonths)}</bdi> ماه</dd>
            <dt>کد کالا (SKU)</dt><dd><bdi className="ltr">SMP-{p.slug.toUpperCase()}</bdi></dd>
            <dt>تلفن پشتیبانی نمونه</dt><dd><bdi className="ltr">+98 21 0000 0000</bdi></dd>
          </dl>
          <Modal title="سیاست مرجوعی (نمونه)" buttonLabel="شرایط مرجوعی"><p>متن سیاست هنوز تعیین نشده است و در تنظیمات به‌صورت مانع انتشار ثبت شده.</p></Modal>
          <p style={{ marginBlockStart: "var(--space-4)" }}><a href={`/compare?items=${p.slug},sample-table-1`}>مقایسه با میز نمونه</a></p>
        </div>
      </div>
      <section className="section"><h2>توضیحات</h2><p>{p.description}</p></section>
    </>
  );
}

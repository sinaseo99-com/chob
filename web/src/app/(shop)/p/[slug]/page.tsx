import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { bySlug, categoryBySlug, sellerById, ratingOf, related, products } from "@/lib/sample-data";
import { Gallery } from "@/components/Gallery";
import { VariantPicker } from "@/components/VariantPicker";
import { Modal } from "@/components/Dialogs";
import { Tabs } from "@/components/Tabs";
import { ProductCard } from "@/components/ProductCard";
import { Crumbs, JsonLd, Stars } from "@/components/Bits";
import { buildMeta, productLd, breadcrumbLd, faqLd, productCrumbs } from "@/lib/seo";
import { formatNumber, formatMoney } from "@/lib/format";
import { formatDate } from "@/lib/fa";

type Props = { params: Promise<{ slug: string }> };
export function generateStaticParams() { return products.map((p) => ({ slug: p.slug })); }
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = bySlug((await params).slug); if (!p) return { title: "کالا" };
  const m = buildMeta("product", { title: p.title, excerpt: p.shortDescription, path: `/p/${p.slug}`, seo: p.seo, image: p.image, extra: { category: categoryBySlug(p.categorySlug)?.title ?? "", seller: p.sellerName, price: formatMoney(p.priceRial).text } });
  return p.status === "published" ? m : { ...m, robots: { index: false, follow: false } };
}
export default async function Product({ params }: Props) {
  const p = bySlug((await params).slug); if (!p || p.status === "draft") notFound();
  const s = sellerById(p.sellerId); const r = ratingOf(p); const crumbs = productCrumbs(p); const own = s.kind === "platform";
  const approved = p.reviews.filter((x) => x.status === "approved");
  const tabs = [
    { id: "desc", label: "توضیحات", content: <>{p.description.map((t, i) => <p key={i}>{t}</p>)}<ul className="feat">{p.features.map((f) => <li key={f}>{f}</li>)}</ul></> },
    { id: "spec", label: "مشخصات", content: <div className="table-wrap" role="region" aria-label="جدول مشخصات" tabIndex={0}><table><caption className="sr-only">مشخصات فنی</caption><tbody>{p.specs.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>)}<tr><th scope="row">کد کالا (SKU)</th><td><bdi className="ltr">{p.sku}</bdi></td></tr></tbody></table></div> },
    { id: "rev", label: `دیدگاه‌ها (${formatNumber(approved.length)})`, content: approved.length === 0 ? <p>هنوز دیدگاهی ثبت نشده است. فقط خریداران کالا می‌توانند دیدگاه واقعی بگذارند.</p> : <ul className="reviews">{approved.map((x) => <li key={x.id}><div><strong>{x.author}</strong> {x.verified && <span className="badge badge-success">خریدار</span>} <time dateTime={x.date}>{formatDate(x.date)}</time></div><Stars value={x.rating} /><p>{x.text}</p></li>)}</ul> },
    { id: "faq", label: "پرسش و پاسخ", content: p.faq.length ? <dl className="faq">{p.faq.map((f) => <div key={f.q}><dt>{f.q}</dt><dd>{f.a}</dd></div>)}</dl> : <p>پرسشی ثبت نشده است.</p> },
  ];
  return (
    <>
      <Crumbs items={crumbs} />
      <div className="pdp">
        <Gallery images={p.images} />
        <div>
          <h1>{p.title}</h1>
          <p className="meta-line">{r.count > 0 && <Stars value={r.avg} count={r.count} />} <span className="card-meta">کد: <bdi className="ltr">{p.sku}</bdi></span> <span className="badge badge-sample">نمونه</span></p>
          <p>{p.shortDescription}</p>
          <VariantPicker p={p} />
          <ul className="buy-facts">
            <li><strong>فروشنده:</strong> {own ? <>خود فروشگاه</> : <Link href={`/s/${s.slug}`}>{s.name}</Link>} ({s.city})</li>
            <li><strong>تحویل:</strong> {p.delivery}{p.madeToOrder && " — ساخت پس از سفارش"}</li>
            <li><strong>هزینهٔ ارسال:</strong> {p.shippingRial === "0" ? "رایگان" : <>{formatMoney(p.shippingRial).text} {formatMoney(p.shippingRial).unit}</>}</li>
            <li><strong>ضمانت:</strong> {p.warrantyMonths ? `${formatNumber(p.warrantyMonths)} ماه` : "ندارد"}</li>
            <li><strong>نصب:</strong> {p.installation}</li>
            {s.depositEnabled && <li><strong>پرداخت:</strong> امکان بیعانهٔ آنلاین برای این فروشنده فعال است.</li>}
          </ul>
          <Modal title="سیاست مرجوعی (نمونه)" buttonLabel="شرایط مرجوعی"><p>متن حقوقی هنوز تعیین نشده و پیش از انتشار باید تأیید شود. مرجوعی پیش از ارسال ممکن نیست.</p></Modal>
        </div>
      </div>
      <section className="section"><Tabs tabs={tabs} /></section>
      <section className="section" aria-labelledby="rel"><h2 id="rel">کالاهای مرتبط</h2><div className="grid-cards">{related(p).map((x) => <ProductCard key={x.slug} p={x} />)}</div></section>
      <JsonLd data={[productLd(p), breadcrumbLd(crumbs), ...(p.faq.length ? [faqLd(p.faq)] : [])]} />
    </>
  );
}

import Link from "next/link";
import type { Metadata } from "next";
import { topCategories, published, posts, sellerById, products } from "@/lib/sample-data";
import { ProductCard } from "@/components/ProductCard";
import { Price } from "@/components/Bits";
import { buildMeta } from "@/lib/seo";
import { brand } from "@/lib/brand";

export const metadata: Metadata = buildMeta("home", { title: brand.name, excerpt: "", path: "/", extra: { tagline: brand.tagline } });
export default function Home() {
  const pub = published(); const onSale = pub.filter((p) => p.compareAtRial); const own = pub.find((p) => sellerById(p.sellerId).kind === "platform");
  const newest = [...pub].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4);
  return (
    <>
      <section className="hero" aria-labelledby="h">
        <div className="hero-text">
          <h1 id="h">{brand.tagline}</h1>
          <p>کاناپه، میز، کتابخانه و تخت‌خواب از چوب طبیعی؛ با ارسال به سراسر کشور و ضمانت اصالت.</p>
          <p><Link className="btn btn-accent" href="/c/furniture">مشاهدهٔ مبلمان</Link> <Link className="btn btn-secondary" href="/c/table">میزها</Link></p>
        </div>
        <img className="hero-img" src="/sample/hero.svg" alt="" width={1200} height={520} fetchPriority="high" />
      </section>
      <ul className="trust" aria-label="مزیت‌های خرید">
        <li><strong>ارسال سراسری</strong><span>حمل با باربری و هماهنگی</span></li><li><strong>ضمانت اصالت</strong><span>گارانتی هر کالا روی صفحه‌اش</span></li>
        <li><strong>پرداخت آنلاین</strong><span>کامل یا بیعانه (آزمایشی)</span></li><li><strong>پشتیبانی</strong><span>همهٔ روزهای کاری</span></li>
      </ul>
      <section className="section" aria-labelledby="cats"><h2 id="cats">دسته‌بندی کالاها</h2>
        <ul className="cat-tiles">{topCategories.map((c) => <li key={c.slug}><Link href={`/c/${c.slug}`}><img src={c.image} alt="" width={800} height={600} loading="lazy" /><span>{c.title}</span></Link></li>)}</ul>
      </section>
      <section className="section" aria-labelledby="new"><div className="section-head"><h2 id="new">تازه‌ها</h2><Link href="/search?q=">همهٔ کالاها</Link></div>
        <div className="grid-cards">{newest.map((p) => <ProductCard key={p.slug} p={p} eager={false} />)}</div></section>
      {own && (
        <section className="section spotlight" aria-labelledby="own"><img src={own.image} alt="" width={800} height={600} loading="lazy" />
          <div><span className="badge badge-sample">کالای خودِ فروشگاه</span><h2 id="own">{own.title}</h2><p>{own.shortDescription}</p><p><Price rial={own.priceRial} /></p><p><Link className="btn btn-primary" href={`/p/${own.slug}`}>مشاهدهٔ کالا</Link></p></div></section>
      )}
      <section className="section" aria-labelledby="sale"><h2 id="sale">پیشنهاد ویژه</h2><div className="grid-cards">{onSale.map((p) => <ProductCard key={p.slug} p={p} />)}</div></section>
      <section className="section" aria-labelledby="blog"><div className="section-head"><h2 id="blog">از مجله</h2><Link href="/blog">همهٔ مطالب</Link></div>
        <div className="grid-cards">{posts.filter((x) => x.status === "published").map((x) => <article className="card" key={x.slug}><div className="card-media"><img src={x.image} alt="" width={800} height={600} loading="lazy" /></div><div className="card-body"><h3 className="card-title"><Link href={`/blog/${x.slug}`}>{x.title}</Link></h3><span className="card-meta">{x.excerpt}</span></div></article>)}</div></section>
      <p className="field-hint">{products.length} کالا، {new Set(products.map((p) => p.sellerId)).size} عرضه‌کننده؛ همه نمونه.</p>
    </>
  );
}

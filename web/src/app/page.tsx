import Link from "next/link";
import { categories, products } from "@/lib/sample-data";
import { ProductCard } from "@/components/ProductCard";
import { brand } from "@/lib/brand";

export default function Home() {
  return (
    <>
      <section aria-labelledby="h">
        <h1 id="h">خانهٔ خود را از میان فروشندگان مختلف بسازید</h1>
        <p>صفحهٔ نمونه برای {brand.name}. داده‌ها آزمایشی‌اند.</p>
      </section>
      <section className="section" aria-labelledby="cats">
        <h2 id="cats">دسته‌ها</h2>
        <ul className="grid-cards" style={{ listStyle: "none", padding: 0 }}>
          {categories.map((c) => <li key={c.slug}><Link className="btn btn-secondary" style={{ inlineSize: "100%" }} href={`/c/${c.slug}`}>{c.title}</Link></li>)}
        </ul>
      </section>
      <section className="section" aria-labelledby="feat">
        <h2 id="feat">کالاهای نمونه</h2>
        <div className="grid-cards">{products.map((p, i) => <ProductCard key={p.slug} p={p} eager={i < 2} />)}</div>
      </section>
    </>
  );
}

import Link from "next/link";
import type { Product } from "@/lib/sample-data";
import { Money } from "./Money";
import { SampleBadge } from "./SampleBadge";

/** قالب کارت یکسان: تصویر ← عنوان ← فروشنده ← قیمت ← تحویل (DSN-02). */
export function ProductCard({ p, eager = false, level = 3 }: { p: Product; eager?: boolean; level?: 2 | 3 }) {
  const H = `h${level}` as "h2" | "h3";
  return (
    <article className="card">
      <div className="card-media">
        <img src={p.image} alt="" width={800} height={600} loading={eager ? "eager" : "lazy"} decoding="async" />
        <SampleBadge />
      </div>
      <div className="card-body">
        <H className="card-title"><Link href={`/p/${p.slug}`}>{p.title}</Link></H>
        <span className="card-meta">{p.sellerName} · {p.sellerCity}</span>
        <Money rial={p.priceRial} />
        <span className="card-meta">{p.delivery}</span>
      </div>
    </article>
  );
}

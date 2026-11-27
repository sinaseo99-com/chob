import Link from "next/link";
import { ratingOf, sellerById, inStock, minPrice, type Product } from "@/lib/sample-data";
import { Price, Stars } from "./Bits";

/** قالب کارت یکسان: تصویر ← عنوان ← فروشنده ← قیمت ← تحویل (DSN-02). */
export function ProductCard({ p, eager = false, level = 3 }: { p: Product; eager?: boolean; level?: 2 | 3 }) {
  const H = `h${level}` as "h2" | "h3"; const r = ratingOf(p); const s = sellerById(p.sellerId); const out = !inStock(p);
  return (
    <article className="card">
      <div className="card-media">
        <img src={p.image} alt="" width={800} height={600} loading={eager ? "eager" : "lazy"} decoding="async" />
        <span className="badge badge-sample">نمونه</span>
        {p.compareAtRial && !out && <span className="badge badge-sale card-sale">تخفیف</span>}
        {out && <span className="badge badge-danger card-sale">ناموجود</span>}
      </div>
      <div className="card-body">
        <H className="card-title"><Link href={`/p/${p.slug}`}>{p.title}</Link></H>
        <span className="card-meta">{s.kind === "platform" ? "عرضه‌شده توسط خود فروشگاه" : `${s.name} · ${s.city}`}</span>
        <Price rial={minPrice(p)} compareAt={p.compareAtRial} />
        <span className="card-meta">{p.delivery}</span>
        {r.count > 0 && <Stars value={r.avg} count={r.count} />}
      </div>
    </article>
  );
}

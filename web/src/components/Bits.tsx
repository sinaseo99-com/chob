import Link from "next/link";
import { formatNumber, formatMoney } from "@/lib/format";
import { abs } from "@/lib/seo";

export function Stars({ value, count }: { value: number; count?: number }) {
  const full = Math.round(value);
  return (
    <span className="stars" role="img" aria-label={`امتیاز ${formatNumber(value)} از ۵${count !== undefined ? ` از ${formatNumber(count)} دیدگاه` : ""}`}>
      <span aria-hidden="true">{"★".repeat(full)}<span className="off">{"★".repeat(5 - full)}</span></span>
      {count !== undefined && <small aria-hidden="true"> ({formatNumber(count)})</small>}
    </span>
  );
}
export function JsonLd({ data }: { data: object | object[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
/** مسیر ناوبری + BreadcrumbList (SEO-09). */
export function Crumbs({ items }: { items: { name: string; path: string }[] }) {
  return (
    <nav className="crumbs" aria-label="مسیر"><ol>
      {items.map((it, i) => <li key={it.path} {...(i === items.length - 1 ? { "aria-current": "page" as const } : {})}>{i === items.length - 1 ? it.name : <Link href={it.path}>{it.name}</Link>}</li>)}
    </ol></nav>
  );
}
export function Price({ rial, compareAt, className = "price" }: { rial: string; compareAt?: string; className?: string }) {
  const m = formatMoney(rial);
  const pct = compareAt ? Math.round((1 - Number(BigInt(rial) * 1000n / BigInt(compareAt)) / 1000) * 100) : 0;
  return (
    <span className="price-wrap">
      <span className={className}><bdi className="num">{m.text}</bdi><small>{m.unit}</small></span>
      {compareAt && pct > 0 && <><del className="was"><bdi className="num">{formatMoney(compareAt).text}</bdi></del><span className="badge badge-sale">٪<bdi className="num">{formatNumber(pct)}</bdi> تخفیف</span></>}
    </span>
  );
}
export const absUrl = abs;

import type { Product } from "@/lib/sample-data";
import { Money } from "./Money";
import { formatNumber } from "@/lib/format";

/** مقایسه با واحدهای هماهنگ: ابعاد سانتی‌متر، ضمانت ماه، قیمت یک‌واحد (DSN-05). */
export function CompareTable({ items }: { items: Product[] }) {
  const rows: [string, (p: Product) => React.ReactNode][] = [
    ["قیمت", (p) => <Money rial={p.priceRial} />],
    ["جنس", (p) => p.material],
    ["عرض (سانتی‌متر)", (p) => <bdi className="num">{formatNumber(p.dimensions.w)}</bdi>],
    ["عمق (سانتی‌متر)", (p) => <bdi className="num">{formatNumber(p.dimensions.d)}</bdi>],
    ["ارتفاع (سانتی‌متر)", (p) => <bdi className="num">{formatNumber(p.dimensions.h)}</bdi>],
    ["ضمانت (ماه)", (p) => <bdi className="num">{formatNumber(p.warrantyMonths)}</bdi>],
    ["تحویل", (p) => p.delivery],
    ["فروشنده", (p) => `${p.sellerName} (${p.sellerCity})`],
    ["وزن (کیلوگرم)", (p) => <bdi className="num">{formatNumber(p.weightKg)}</bdi>],
  ];
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label="جدول مقایسه، با کیبورد قابل پیمایش">
      <table>
        <caption>مقایسهٔ کالاها (دادهٔ نمونه)</caption>
        <thead><tr><th scope="col"><span className="sr-only">ویژگی</span></th>{items.map((p) => <th key={p.slug} scope="col">{p.title}</th>)}</tr></thead>
        <tbody>{rows.map(([h, f]) => <tr key={h}><th scope="row">{h}</th>{items.map((p) => <td key={p.slug}>{f(p)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

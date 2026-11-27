import { formatMoney } from "@/lib/format";
/** قیمت: عدد داخل bdi تا در متن فارسی جابه‌جا نشود (DSN-07). */
export function Money({ rial, className = "price" }: { rial: string; className?: string }) {
  const { text, unit } = formatMoney(rial);
  return (
    <span className={className}>
      <bdi className="num">{text}</bdi>
      <small>{unit}</small>
    </span>
  );
}

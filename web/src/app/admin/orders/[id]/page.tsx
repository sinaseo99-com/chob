import Link from "next/link";
import { notFound } from "next/navigation";
import { Postbox } from "@/components/admin/Postbox";
import { Money } from "@/components/Money";
import { formatNumber } from "@/lib/format";
import { formatDateTime } from "@/lib/fa";
import { orders, orderTotals, subTotals, paymentStatus, fulfillmentStatus, shippingStatus, type StatusMap } from "@/lib/admin-data";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return { title: `سفارش ${id}` }; }
const B = ({ map, k }: { map: StatusMap; k: string }) => <span className={`badge badge-${map[k]!.tone}`}>{map[k]!.label}</span>;

export default async function OrderDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const o = orders.find((x) => x.id === id); if (!o) notFound();
  const t = orderTotals(o);
  return (
    <>
      <h1>سفارش <bdi className="ltr">{o.id}</bdi> <span className="badge badge-sample">نمونه</span></h1>
      <p><Link href="/admin/orders">← بازگشت به سفارش‌ها</Link></p>
      <div className="adm-cols main-side">
        <div className="adm-col">
          {o.subOrders.map((s, i) => {
            const x = subTotals(s);
            return (
              <Postbox key={s.sellerId} title={`زیرسفارش ${formatNumber(i + 1)} — ${s.seller}`}>
                <div className="adm-table-wrap" role="region" aria-label={`اقلام ${s.seller}`} tabIndex={0}>
                  <table className="wp-list-table widefat striped">
                    <caption className="sr-only">اقلام زیرسفارش {s.seller}</caption>
                    <thead><tr><th scope="col">کالا</th><th scope="col">تعداد</th><th scope="col">قیمت واحد</th></tr></thead>
                    <tbody>{s.items.map((it) => <tr key={it.title}><td>{it.title}</td><td><bdi className="num">{formatNumber(it.qty)}</bdi></td><td><Money rial={it.unitRial} className="adm-money" /></td></tr>)}</tbody>
                  </table>
                </div>
                <dl className="dl" style={{ marginBlockStart: "var(--space-3)" }}>
                  <dt>جمع اقلام</dt><dd><Money rial={x.items.toString()} className="adm-money" /></dd>
                  <dt>هزینهٔ ارسال</dt><dd><Money rial={s.shippingRial} className="adm-money" /></dd>
                  <dt>جمع زیرسفارش</dt><dd><strong><Money rial={x.total.toString()} className="adm-money" /></strong></dd>
                  <dt>نحوهٔ پرداخت</dt><dd>{s.mode === "deposit" ? "بیعانهٔ آنلاین" : "پرداخت کامل آنلاین"}</dd>
                  {s.mode === "deposit" && <><dt>پرداخت اولیه</dt><dd><Money rial={x.payNow.toString()} className="adm-money" /></dd><dt>مانده</dt><dd><Money rial={x.balance.toString()} className="adm-money" /></dd></>}
                  <dt>کمیسیون</dt><dd><Money rial={x.commission.toString()} className="adm-money" /> — نرخ <bdi className="num">{formatNumber(s.commissionBp)}</bdi> نقطه مبنا ({s.commissionSource === "seller_override" ? "نرخ اختصاصی فروشنده" : "نرخ پیش‌فرض پلتفرم"}؛ هنگام ثبت سفارش ذخیره شده)</dd>
                </dl>
                <div className="adm-status-grid">
                  <div><strong>پرداخت</strong><B map={paymentStatus} k={s.payment} /></div>
                  <div><strong>پردازش فروشنده</strong><B map={fulfillmentStatus} k={s.fulfillment} /></div>
                  <div><strong>ارسال</strong><B map={shippingStatus} k={s.shipping} /></div>
                </div>
              </Postbox>
            );
          })}
        </div>
        <div className="adm-col">
          <Postbox title="خلاصهٔ سفارش">
            <dl className="dl">
              <dt>تاریخ</dt><dd><time dateTime={o.createdAt}>{formatDateTime(o.createdAt)}</time></dd>
              <dt>مشتری</dt><dd>{o.customer} — {o.city}</dd>
              <dt>جمع کل</dt><dd><strong><Money rial={t.total.toString()} className="adm-money" /></strong></dd>
              <dt>کمیسیون کل</dt><dd><Money rial={t.commission.toString()} className="adm-money" /></dd>
            </dl>
          </Postbox>
          <Postbox title="اقدام‌ها">
            <p className="hint">تغییر وضعیت، استرداد و یادداشت پس از ساخت نقش‌ها و ثبت ممیزی (بستهٔ ۲ و ۳) فعال می‌شود. در این نمونه چیزی ذخیره نمی‌شود.</p>
            <p><button type="button" className="button" disabled>ثبت ارسال</button> <button type="button" className="button" disabled>استرداد</button></p>
          </Postbox>
        </div>
      </div>
    </>
  );
}

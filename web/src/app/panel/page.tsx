import Link from "next/link";
import { Postbox } from "@/components/admin/Postbox";
import { Money } from "@/components/Money";
import { formatNumber } from "@/lib/format";
import { sellerOrderRows } from "@/lib/admin-data";
export const metadata = { title: "پیشخوان" };
export default function Panel() {
  const rows = sellerOrderRows(1);
  const todo = rows.filter((r) => r.fulfillment === "new" && (r.payment === "paid" || r.payment === "deposit_paid")).length;
  const net = rows.filter((r) => r.payment === "paid").reduce((a, r) => a + BigInt(r.net), 0n);
  return (
    <>
      <h1>پیشخوان</h1>
      <p className="adm-lead">فقط داده‌های همین فروشنده نمایش داده می‌شود. ورود، نقش‌ها و جداسازی واقعی در سرور در بستهٔ ۲ ساخته می‌شود؛ اعداد نمونه‌اند.</p>
      <div className="adm-cols two">
        <div className="adm-col">
          <Postbox title="در یک نگاه" sample>
            <ul className="adm-glance">
              <li><span className="n num">{formatNumber(rows.length)}</span><Link href="/panel/orders">سفارش</Link></li>
              <li><span className="n num">{formatNumber(todo)}</span><Link href="/panel/orders">در انتظار پردازش</Link></li>
              <li><span className="n num">{formatNumber(1)}</span><span>کالای کم‌موجودی</span></li>
              <li><span className="n num">{formatNumber(0)}</span><span>پرسش بی‌پاسخ</span></li>
            </ul>
          </Postbox>
        </div>
        <div className="adm-col">
          <Postbox title="سهم شما از سفارش‌های پرداخت‌شده" sample>
            <p><Money rial={net.toString()} className="adm-money" /></p>
            <p className="hint">پس از کسر کمیسیون ثبت‌شده روی هر سفارش. تسویه و برداشت واقعی در بستهٔ ۵ ساخته می‌شود.</p>
          </Postbox>
        </div>
      </div>
    </>
  );
}

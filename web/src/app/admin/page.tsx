import Link from "next/link";
import { Postbox } from "@/components/admin/Postbox";
import { Money } from "@/components/Money";
import { formatNumber } from "@/lib/format";
import { formatDateTime } from "@/lib/fa";
import { orders, orderTotals, sellers, adminProducts, settings, auditLog, paymentStatus } from "@/lib/admin-data";

export const metadata = { title: "پیشخوان" };
export default function Dashboard() {
  const paid = orders.filter((o) => o.subOrders.every((s) => s.payment === "paid" || s.payment === "deposit_paid"));
  const gmv = paid.reduce((a, o) => a + orderTotals(o).total, 0n);
  const comm = paid.reduce((a, o) => a + orderTotals(o).commission, 0n);
  const action = orders.filter((o) => o.subOrders.some((s) => s.fulfillment === "new" && (s.payment === "paid" || s.payment === "deposit_paid")));
  const blockers = settings.filter((s) => s.state === "undetermined");
  return (
    <>
      <h1>پیشخوان</h1>
      <p className="adm-lead">نمای سریع وضعیت فروشگاه. همهٔ اعداد از داده‌های نمونه محاسبه می‌شوند و فروش واقعی نیستند؛ پول فقط با عدد صحیح ریال حساب می‌شود.</p>
      <div className="adm-cols two">
        <div className="adm-col">
          <Postbox title="در یک نگاه" sample>
            <ul className="adm-glance">
              <li><span className="n num">{formatNumber(orders.length)}</span><Link href="/admin/orders">سفارش</Link></li>
              <li><span className="n num">{formatNumber(adminProducts.length)}</span><Link href="/admin/products">محصول</Link></li>
              <li><span className="n num">{formatNumber(sellers.length)}</span><Link href="/admin/sellers">فروشنده</Link></li>
              <li><span className="n num">{formatNumber(action.length)}</span><Link href="/admin/orders">سفارش نیازمند اقدام</Link></li>
            </ul>
          </Postbox>
          <Postbox title="فروش و درآمد (پرداخت‌شده‌ها)" sample>
            <dl className="dl">
              <dt>حجم فروش (GMV)</dt><dd><Money rial={gmv.toString()} className="adm-money" /></dd>
              <dt>کمیسیون سفارش‌ها</dt><dd><Money rial={comm.toString()} className="adm-money" /></dd>
            </dl>
            <p className="hint">درآمد پلتفرم = کمیسیون سفارش + اشتراک فروشندگان. نرخ مؤثر هر سفارش هنگام ثبت ذخیره می‌شود، پس تغییر بعدی تنظیم، سفارش قدیمی را عوض نمی‌کند. پایهٔ کمیسیون برای ارسال/نصب هنوز تصمیم باز است.</p>
          </Postbox>
          <Postbox title="فعالیت اخیر" sample>
            <ul className="adm-list-plain">{auditLog.slice(0, 4).map((a) => <li key={a.id}><span>{a.detail}</span><time dateTime={a.at} className="hint">{formatDateTime(a.at)}</time></li>)}</ul>
            <p><Link href="/admin/audit">همهٔ رویدادها</Link></p>
          </Postbox>
        </div>
        <div className="adm-col">
          <Postbox title="سفارش‌های نیازمند اقدام" sample>
            {action.length === 0 ? <p>موردی نیست.</p> : <ul className="adm-list-plain">{action.map((o) => <li key={o.id}><Link href={`/admin/orders/${o.id}`}><bdi className="ltr">{o.id}</bdi></Link><span className={`badge badge-${paymentStatus[o.subOrders[0]!.payment]!.tone}`}>{paymentStatus[o.subOrders[0]!.payment]!.label}</span></li>)}</ul>}
          </Postbox>
          <Postbox title="آمادگی انتشار">
            <p><strong className="num">{formatNumber(blockers.length)}</strong> تنظیم تعیین‌نشده مانع انتشار است (نام برند، نرخ کمیسیون، قیمت اشتراک، شرایط بیعانه و…). تا تعیین نشوند، مقدار نمونه نمایش داده می‌شود و علامت «نمونه» دارد.</p>
            <p><Link className="button" href="/admin/readiness">مشاهدهٔ فهرست</Link></p>
          </Postbox>
          <Postbox title="وضعیت بسته‌ها" closedByDefault>
            <p>بسته ۰ و ۱ انجام شده است. ورود، نقش‌ها، ذخیرهٔ واقعی کالا و سفارش از بستهٔ ۲ به بعد ساخته می‌شود؛ این پنل فعلاً فقط رابط است و چیزی ذخیره نمی‌کند.</p>
          </Postbox>
        </div>
      </div>
    </>
  );
}

import { orders, orderTotals, subTotals, sellers } from "@/lib/admin-data";
import { Postbox } from "@/components/admin/Postbox";
import { Money } from "@/components/Money";
export const metadata = { title: "گزارش‌ها" };
export default function Reports() {
  const paid = orders.flatMap((o) => o.subOrders.filter((s) => s.payment === "paid" || s.payment === "deposit_paid"));
  const gross = paid.reduce((a, s) => a + subTotals(s).payNow, 0n); const comm = paid.reduce((a, s) => a + subTotals(s).commission, 0n);
  const bySeller = sellers.map((s) => { const l = orders.flatMap((o) => o.subOrders.filter((x) => x.sellerId === Number(s.id))); return { s, n: l.length, total: l.reduce((a, x) => a + subTotals(x).total, 0n), comm: l.reduce((a, x) => a + subTotals(x).commission, 0n) }; });
  return (
    <>
      <h1>گزارش‌ها <span className="badge badge-sample">نمونه</span></h1>
      <p className="adm-lead">اعداد از دادهٔ نمونه با ریاضی صحیح محاسبه می‌شوند؛ کمیسیون روی اقلام (نه ارسال/نصب) و با نرخ ثبت‌شده در هر سفارش است. بازهٔ زمانی و خروجی در بستهٔ ۲.</p>
      <div className="kpis"><div className="kpi"><div>سفارش‌ها</div><div className="v">{orders.length.toLocaleString("fa-IR")}</div></div><div className="kpi"><div>دریافتی (پرداخت‌شده/بیعانه)</div><div className="v"><Money rial={gross.toString()} /></div></div><div className="kpi"><div>کمیسیون سفارش‌های پرداخت‌شده</div><div className="v"><Money rial={comm.toString()} /></div></div></div>
      <Postbox title="فروش به تفکیک فروشنده"><div className="adm-table-wrap" role="region" aria-label="فروش فروشندگان" tabIndex={0}><table className="widefat striped"><caption className="sr-only">فروش به تفکیک فروشنده</caption><thead><tr><th scope="col">فروشنده</th><th scope="col">زیرسفارش</th><th scope="col">جمع</th><th scope="col">کمیسیون</th></tr></thead>
        <tbody>{bySeller.map((r) => <tr key={r.s.id}><th scope="row">{r.s.name}</th><td>{r.n.toLocaleString("fa-IR")}</td><td><Money rial={r.total.toString()} /></td><td><Money rial={r.comm.toString()} /></td></tr>)}</tbody></table></div></Postbox>
    </>
  );
}

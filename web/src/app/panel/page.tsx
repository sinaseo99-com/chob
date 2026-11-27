import { formatNumber } from "@/lib/format";
import { SampleBadge } from "@/components/SampleBadge";
export default function Panel() {
  const kpis = [["سفارش در انتظار ارسال", 2], ["کالای کم‌موجودی", 1], ["پرسش پاسخ‌نداده", 0]] as const;
  return (
    <>
      <h1>نمای کلی <SampleBadge /></h1>
      <div className="kpis">{kpis.map(([t, v]) => <div className="kpi" key={t}><div>{t}</div><div className="v num">{formatNumber(v)}</div></div>)}</div>
      <p className="field-hint">اعداد ثابت و نمونه‌اند؛ آمار فروش واقعی نیستند.</p>
    </>
  );
}

import { notFound } from "next/navigation";
import { sellers } from "@/lib/sample-data";
import { SettingsPanel } from "@/components/admin/SettingsPanel";
import { DEFAULT_COMMISSION_BP } from "@/lib/admin-data";
export function generateStaticParams() { return sellers.map((s) => ({ id: String(s.id) })); }
export default async function Seller({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const s = sellers.find((x) => String(x.id) === id); if (!s) notFound(); const plat = s.kind === "platform";
  return (<><h1>{s.name} <span className="badge badge-sample">نمونه</span></h1><p className="adm-lead">{plat ? "فروشندهٔ خود فروشگاه: بدون کمیسیون پلتفرم و بدون اشتراک." : "نرخ اختصاصی خالی یعنی «پیش‌فرض پلتفرم»؛ صفر یعنی بدون کمیسیون. نرخ مؤثر روی هر سفارش ثبت می‌شود."}</p>
    <SettingsPanel tabs={[{ key: "p", label: "پروفایل", sections: [{ fields: [{ key: "name", label: "نام", value: s.name }, { key: "city", label: "شهر", value: s.city }, { key: "phone", label: "تلفن", ltr: true, value: s.phone }, { key: "about", label: "دربارهٔ فروشنده", type: "textarea", value: s.about }, { key: "st", label: "وضعیت", type: "select", options: [["active", "فعال"], ["pending", "در انتظار تأیید"], ["suspended", "تعلیق"]], value: s.status }] }] },
      { key: "f", label: "مالی", sections: [{ fields: [{ key: "dep", label: "بیعانهٔ آنلاین برای کالاهای این فروشنده", type: "checkbox", value: s.depositEnabled, hint: "اعمال در سرور؛ سمت مرورگر فقط نمایش است." }, ...(plat ? [] : [{ key: "bp", label: "نرخ اختصاصی کمیسیون (نقطه مبنا)", value: s.commissionBp === null ? "" : String(s.commissionBp), ltr: true, hint: `خالی = پیش‌فرض (نمونه ${DEFAULT_COMMISSION_BP}). عدد صحیح ۰ تا ۱۰۰۰۰.` }, { key: "sub", label: "اشتراک ماهانه", type: "select" as const, options: [["none", "بدون"], ["active", "فعال"], ["expired", "منقضی"]] as [string, string][], value: s.id === 3 ? "expired" : "active", hint: "مبلغ و دوره هنوز تعیین نشده است." }])] }] }]} /></>);
}

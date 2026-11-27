import { DataTable, type Col, type View } from "@/components/admin/DataTable";
import { sellers, sellerStatus, depositMap } from "@/lib/admin-data";
export const metadata = { title: "فروشندگان" };
const columns: Col[] = [
  { key: "name", title: "فروشنده", primary: true, sortable: true },
  { key: "city", title: "شهر", sortable: true, low: true },
  { key: "status", title: "وضعیت", type: "status", statuses: sellerStatus, sortable: true },
  { key: "deposit", title: "بیعانه", type: "status", statuses: depositMap, sortable: true, low: true },
  { key: "commission", title: "کمیسیون", low: true },
  { key: "subscription", title: "اشتراک", low: true },
  { key: "products", title: "محصول", type: "number", sortable: true, low: true },
];
const views: View[] = [{ key: "all", label: "همه" }, { key: "active", label: "فعال", field: "status", values: ["active"] }, { key: "pending", label: "در انتظار تأیید", field: "status", values: ["pending"] }];
export default function Sellers() {
  return (
    <>
      <h1>فروشندگان <span className="badge badge-sample">نمونه</span></h1>
      <p className="adm-lead">بیعانه را هر فروشنده جدا روشن/خاموش می‌کند و در سرور اعمال می‌شود. «اختصاصی ۰٪» با «پیش‌فرض» فرق دارد: صفر یعنی بدون کمیسیون، نه نبود نرخ.</p>
      <DataTable id="sellers" caption="فهرست فروشندگان" itemNoun="فروشنده" columns={columns} rows={sellers} views={views} searchKeys={["name", "city"]} searchLabel="جستجوی فروشنده:" emptyTitle="فروشنده‌ای پیدا نشد."
        bulk={[{ value: "approve", label: "تأیید" }, { value: "suspend", label: "تعلیق" }]} rowActions={[{ label: "ویرایش", note: "مدیریت فروشنده در بستهٔ ۲ است." }, { label: "نرخ کمیسیون", note: "نرخ اختصاصی نیازمند نقش مالی است." }]} />
    </>
  );
}

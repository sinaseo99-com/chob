import { DataTable, type Col } from "@/components/admin/DataTable";
import { auditLog } from "@/lib/admin-data";
export const metadata = { title: "لاگ ممیزی" };
const columns: Col[] = [
  { key: "at", title: "زمان", type: "date", primary: true, sortable: true },
  { key: "actor", title: "عامل", sortable: true },
  { key: "action", title: "رویداد", type: "id", low: true },
  { key: "target", title: "هدف", low: true },
  { key: "detail", title: "توضیح", low: true },
];
export default function Audit() {
  return (
    <>
      <h1>لاگ ممیزی <span className="badge badge-sample">نمونه</span></h1>
      <p className="adm-lead">لاگ فقط‌افزودنی است (جدول ops_audit_log؛ ویرایش و حذف در پایگاه داده رد می‌شود). این فهرست نمونه است.</p>
      <DataTable id="audit" caption="رویدادهای ممیزی" itemNoun="رویداد" columns={columns} rows={auditLog} searchKeys={["actor", "action", "target", "detail"]} searchLabel="جستجوی رویداد:" emptyTitle="رویدادی پیدا نشد." />
    </>
  );
}

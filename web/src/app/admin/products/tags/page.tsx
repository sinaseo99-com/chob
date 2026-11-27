import { DataTable, type Col } from "@/components/admin/DataTable";
import { tagRows } from "@/lib/admin-data2";
export const metadata = { title: "برچسب‌ها" };
const columns: Col[] = [{ key: "name", title: "نام", primary: true, sortable: true }, { key: "slug", title: "نامک", type: "id", low: true }, { key: "count", title: "تعداد", type: "number", sortable: true }];
export default function Tags() { return (<><h1>برچسب‌ها</h1><DataTable id="tags" caption="برچسب‌ها" itemNoun="برچسب" columns={columns} rows={tagRows} searchKeys={["name"]} searchLabel="جستجوی برچسب:" emptyTitle="برچسبی نیست." bulk={[{ value: "delete", label: "حذف" }]} rowActions={[{ label: "ویرایش", note: "فرم ویرایش در بستهٔ ۲ است." }]} /></>); }

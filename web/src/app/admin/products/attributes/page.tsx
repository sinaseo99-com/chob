import { DataTable, type Col } from "@/components/admin/DataTable";
import { attributeRows } from "@/lib/admin-data2";
export const metadata = { title: "ویژگی‌ها" };
const columns: Col[] = [{ key: "name", title: "نام", primary: true, sortable: true }, { key: "type", title: "نوع", low: true }, { key: "values", title: "مقادیر", low: true }, { key: "used", title: "محصولات", type: "number", sortable: true }];
export default function Attrs() { return (<><h1>ویژگی‌های محصول</h1><p className="adm-lead">ویژگی‌ها پایهٔ تنوع (رنگ/اندازه) و فیلترهای فهرست‌اند.</p><DataTable id="attrs" caption="ویژگی‌ها" itemNoun="ویژگی" columns={columns} rows={attributeRows} searchKeys={["name"]} searchLabel="جستجوی ویژگی:" emptyTitle="ویژگی‌ای نیست." bulk={[{ value: "delete", label: "حذف" }]} rowActions={[{ label: "ویرایش", note: "فرم ویرایش در بستهٔ ۲ است." }]} /></>); }

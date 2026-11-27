import { DataTable, type Col } from "@/components/admin/DataTable";
import { ledger } from "@/lib/admin-data2";
export const metadata = { title: "دفتر کل" };
const columns: Col[] = [{ key: "at", title: "زمان", type: "date", sortable: true }, { key: "order", title: "سفارش", type: "id", sortable: true }, { key: "account", title: "حساب", primary: true }, { key: "debit", title: "بدهکار", type: "money", low: true }, { key: "credit", title: "بستانکار", type: "money" }, { key: "note", title: "شرح", low: true }];
export default function L() { return (<><h1>دفتر کل <span className="badge badge-sample">نمونه</span></h1><p className="adm-lead">ثبت دوطرفه و غیرقابل‌ویرایش؛ اصلاح فقط با سند معکوس. نمایش نمونه از آزمون‌های spike.</p><DataTable id="ledger" caption="اسناد" itemNoun="سند" columns={columns} rows={ledger} searchKeys={["order", "account"]} searchLabel="جستجوی سند:" emptyTitle="سندی نیست." /></>); }

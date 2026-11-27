import Link from "next/link";
import { DataTable, type Col } from "@/components/admin/DataTable";
import { notFoundLog } from "@/lib/admin-data2";
export const metadata = { title: "پایش ۴۰۴" };
const columns: Col[] = [{ key: "path", title: "مسیر", type: "id", primary: true, sortable: true }, { key: "hits", title: "بازدید", type: "number", sortable: true }, { key: "last", title: "آخرین بار", type: "date", sortable: true, low: true }, { key: "ref", title: "منبع", low: true }];
export default function NF() { return (<><h1>پایش ۴۰۴</h1><p className="adm-lead">مسیرهایی که بازدیدکننده یا ربات به آن‌ها رفته و صفحه‌ای نبوده. برای مسیرهای ارزشمند <Link href="/admin/seo/redirects">ریدایرکت</Link> بسازید.</p><DataTable id="nf" caption="۴۰۴ها" itemNoun="مسیر" columns={columns} rows={notFoundLog} searchKeys={["path"]} searchLabel="جستجوی مسیر:" emptyTitle="۴۰۴ ثبت نشده." bulk={[{ value: "clear", label: "پاک‌کردن" }]} rowActions={[{ label: "ساخت ریدایرکت", href: "/admin/seo/redirects" }]} /></>); }

import Link from "next/link";
import { DataTable, type Col, type View } from "@/components/admin/DataTable";
import { pageRows, contentStatus } from "@/lib/admin-data2";
import { seoScoreMap } from "@/lib/admin-data";
export const metadata = { title: "برگه‌ها" };
const columns: Col[] = [{ key: "title", title: "عنوان", primary: true, sortable: true }, { key: "slug", title: "نشانی", type: "id", low: true }, { key: "seo", title: "سئو", type: "status", statuses: seoScoreMap, sortable: true, low: true }, { key: "date", title: "به‌روزرسانی", type: "date", sortable: true }, { key: "status", title: "وضعیت", type: "status", statuses: contentStatus, sortable: true }];
const views: View[] = [{ key: "all", label: "همه" }, { key: "pub", label: "منتشرشده", field: "status", values: ["published"] }, { key: "draft", label: "پیش‌نویس", field: "status", values: ["draft"] }];
export default function Pages() { return (<><h1>برگه‌ها <Link className="page-title-action" href="/admin/pages/new">افزودن برگه</Link></h1><p className="adm-lead">متن‌های حقوقی (مرجوعی، حریم خصوصی، قوانین) نمونه‌اند و پیش از انتشار باید مشاور حقوقی تأیید کند.</p><DataTable id="pages" caption="فهرست برگه‌ها" itemNoun="برگه" columns={columns} rows={pageRows} views={views} searchKeys={["title", "slug"]} searchLabel="جستجوی برگه:" emptyTitle="برگه‌ای پیدا نشد." bulk={[{ value: "publish", label: "انتشار" }]} rowActions={[{ label: "ویرایش", href: "/admin/pages/{id}" }, { label: "نمایش", href: "/{id}" }]} /></>); }

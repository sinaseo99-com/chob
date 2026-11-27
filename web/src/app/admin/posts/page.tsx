import Link from "next/link";
import { DataTable, type Col, type View } from "@/components/admin/DataTable";
import { postRows, contentStatus } from "@/lib/admin-data2";
import { seoScoreMap } from "@/lib/admin-data";
export const metadata = { title: "نوشته‌ها" };
const columns: Col[] = [{ key: "title", title: "عنوان", primary: true, sortable: true }, { key: "author", title: "نویسنده", low: true }, { key: "category", title: "دسته", low: true, sortable: true }, { key: "seo", title: "سئو", type: "status", statuses: seoScoreMap, sortable: true, low: true }, { key: "date", title: "تاریخ", type: "date", sortable: true }, { key: "status", title: "وضعیت", type: "status", statuses: contentStatus, sortable: true }];
const views: View[] = [{ key: "all", label: "همه" }, { key: "pub", label: "منتشرشده", field: "status", values: ["published"] }, { key: "draft", label: "پیش‌نویس", field: "status", values: ["draft"] }];
export default function Posts() { return (<><h1>نوشته‌ها <Link className="page-title-action" href="/admin/posts/new">افزودن نوشته</Link></h1><DataTable id="posts" caption="فهرست نوشته‌ها" itemNoun="نوشته" columns={columns} rows={postRows} views={views} searchKeys={["title", "category"]} searchLabel="جستجوی نوشته:" emptyTitle="نوشته‌ای پیدا نشد." bulk={[{ value: "publish", label: "انتشار" }, { value: "trash", label: "انتقال به زباله‌دان" }]} rowActions={[{ label: "ویرایش", href: "/admin/posts/{id}" }, { label: "نمایش", href: "/blog/{id}" }]} /></>); }

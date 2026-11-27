import Link from "next/link";
import { DataTable, type Col, type View } from "@/components/admin/DataTable";
import { adminProducts, productStatus, seoScoreMap } from "@/lib/admin-data";
export const metadata = { title: "محصولات" };
const columns: Col[] = [
  { key: "title", title: "عنوان", primary: true, sortable: true }, { key: "sku", title: "SKU", type: "id", low: true }, { key: "seller", title: "فروشنده", sortable: true, low: true }, { key: "category", title: "دسته", sortable: true, low: true },
  { key: "price", title: "قیمت", type: "money", sortable: true }, { key: "stock", title: "موجودی", type: "number", sortable: true }, { key: "seoScore", title: "سئو", type: "status", statuses: seoScoreMap, sortable: true, low: true }, { key: "status", title: "وضعیت", type: "status", statuses: productStatus, sortable: true },
];
const views: View[] = [{ key: "all", label: "همه" }, { key: "pub", label: "منتشرشده", field: "status", values: ["published"] }, { key: "rev", label: "در انتظار بازبینی", field: "status", values: ["review"] }, { key: "draft", label: "پیش‌نویس", field: "status", values: ["draft"] }];
export default function Products() {
  return (<><h1>محصولات <Link className="page-title-action" href="/admin/products/new">افزودن محصول</Link> <span className="badge badge-sample">نمونه</span></h1>
    <p className="adm-lead">۱۰ محصول نمونه از ۳ فروشندهٔ مستقل و خود فروشگاه؛ همه‌چیز آزمایشی است.</p>
    <DataTable id="products" caption="فهرست محصولات" itemNoun="محصول" columns={columns} rows={adminProducts} views={views} searchKeys={["title", "seller", "category", "sku"]} searchLabel="جستجوی محصول:" emptyTitle="محصولی پیدا نشد."
      bulk={[{ value: "publish", label: "انتشار" }, { value: "draft", label: "بازگرداندن به پیش‌نویس" }]} rowActions={[{ label: "ویرایش", href: "/admin/products/{id}" }, { label: "نمایش", href: "/p/{id}" }]} /></>);
}

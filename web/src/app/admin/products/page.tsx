import { DataTable, type Col, type View } from "@/components/admin/DataTable";
import { adminProducts, productStatus } from "@/lib/admin-data";
export const metadata = { title: "محصولات" };
const columns: Col[] = [
  { key: "title", title: "عنوان", primary: true, sortable: true },
  { key: "seller", title: "فروشنده", sortable: true, low: true },
  { key: "category", title: "دسته", sortable: true, low: true },
  { key: "price", title: "قیمت", type: "money", sortable: true },
  { key: "stock", title: "موجودی", type: "number", sortable: true },
  { key: "status", title: "وضعیت", type: "status", statuses: productStatus, sortable: true },
];
const views: View[] = [{ key: "all", label: "همه" }, { key: "pub", label: "منتشرشده", field: "status", values: ["published"] }, { key: "rev", label: "در انتظار بازبینی", field: "status", values: ["review"] }, { key: "draft", label: "پیش‌نویس", field: "status", values: ["draft"] }];
export default function Products() {
  return (
    <>
      <h1>محصولات <span className="badge badge-sample">نمونه</span></h1>
      <p className="adm-lead">کاتالوگ واقعی (تنوع، گالری، ویژگی‌ها) در بستهٔ ۲ ساخته می‌شود؛ این فهرست قالب نمایشی است.</p>
      <DataTable id="products" caption="فهرست محصولات" itemNoun="محصول" columns={columns} rows={adminProducts} views={views} searchKeys={["title", "seller", "category"]} searchLabel="جستجوی محصول:" emptyTitle="محصولی پیدا نشد."
        bulk={[{ value: "publish", label: "انتشار" }, { value: "draft", label: "بازگرداندن به پیش‌نویس" }]} rowActions={[{ label: "ویرایش", note: "فرم ویرایش کالا در بستهٔ ۲ است." }, { label: "پیش‌نمایش", href: "/p/{id}" }]} />
    </>
  );
}

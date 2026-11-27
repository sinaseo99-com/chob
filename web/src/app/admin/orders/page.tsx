import { DataTable, type Col, type View } from "@/components/admin/DataTable";
import { orderRows, paymentStatus, fulfillmentStatus, shippingStatus } from "@/lib/admin-data";

export const metadata = { title: "سفارش‌ها" };
const columns: Col[] = [
  { key: "id", title: "سفارش", type: "id", primary: true, sortable: true, href: "/admin/orders/{id}" },
  { key: "createdAt", title: "تاریخ", type: "date", sortable: true },
  { key: "customer", title: "مشتری", sortable: true, low: true },
  { key: "sellers", title: "فروشنده(ها)", low: true },
  { key: "payment", title: "پرداخت", type: "status", statuses: paymentStatus, sortable: true },
  { key: "fulfillment", title: "پردازش", type: "status", statuses: fulfillmentStatus, sortable: true, low: true },
  { key: "shipping", title: "ارسال", type: "status", statuses: shippingStatus, sortable: true, low: true },
  { key: "total", title: "مبلغ کل", type: "money", sortable: true },
  { key: "commission", title: "کمیسیون", type: "money", sortable: true, low: true },
];
const views: View[] = [
  { key: "all", label: "همه" },
  { key: "unpaid", label: "در انتظار پرداخت", field: "payment", values: ["awaiting"] },
  { key: "paid", label: "پرداخت‌شده", field: "payment", values: ["paid", "deposit_paid"] },
  { key: "problem", label: "ناموفق/منقضی", field: "payment", values: ["failed", "expired"] },
];
export default function Orders() {
  return (
    <>
      <h1>سفارش‌ها</h1>
      <p className="adm-lead">وضعیت پرداخت، پردازش (فروشنده) و ارسال سه محور جدا هستند و در یک وضعیت واحد ادغام نمی‌شوند. ستون‌های پردازش و ارسال، وضعیت نخستین زیرسفارش را نشان می‌دهند؛ جزئیات هر فروشنده در صفحهٔ سفارش است. اطلاعات نمونه‌اند.</p>
      <DataTable id="orders" caption="فهرست سفارش‌ها" itemNoun="سفارش" pageSizes={[5, 10, 20, 50]} columns={columns} rows={orderRows()} views={views} searchKeys={["id", "customer", "sellers"]} searchLabel="جستجوی سفارش:" emptyTitle="سفارشی پیدا نشد."
        bulk={[{ value: "export", label: "خروجی CSV" }, { value: "mark-ready", label: "علامت‌گذاری آمادهٔ ارسال" }]}
        rowActions={[{ label: "مشاهده", href: "/admin/orders/{id}" }, { label: "یادداشت", note: "یادداشت‌ها در بستهٔ ۳ ساخته می‌شود." }]} />
    </>
  );
}

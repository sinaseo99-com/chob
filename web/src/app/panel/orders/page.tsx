import { DataTable, type Col, type View } from "@/components/admin/DataTable";
import { sellerOrderRows, paymentStatus, fulfillmentStatus, shippingStatus } from "@/lib/admin-data";
export const metadata = { title: "سفارش‌ها (نمونه)" };
const columns: Col[] = [
  { key: "id", title: "سفارش", type: "id", primary: true, sortable: true },
  { key: "createdAt", title: "تاریخ", type: "date", sortable: true },
  { key: "city", title: "شهر مقصد", sortable: true, low: true },
  { key: "payment", title: "پرداخت", type: "status", statuses: paymentStatus, sortable: true },
  { key: "fulfillment", title: "پردازش", type: "status", statuses: fulfillmentStatus, sortable: true, low: true },
  { key: "shipping", title: "ارسال", type: "status", statuses: shippingStatus, sortable: true, low: true },
  { key: "total", title: "مبلغ", type: "money", sortable: true },
  { key: "net", title: "سهم شما", type: "money", sortable: true, low: true },
];
const views: View[] = [{ key: "all", label: "همه" }, { key: "todo", label: "نیازمند پردازش", field: "fulfillment", values: ["new", "preparing"] }, { key: "ready", label: "آمادهٔ ارسال", field: "fulfillment", values: ["ready"] }];
export default async function Orders({ searchParams }: { searchParams: Promise<{ empty?: string }> }) {
  const empty = (await searchParams).empty === "1";
  return (
    <>
      <h1>سفارش‌ها</h1>
      <DataTable id="seller-orders" caption="سفارش‌های شما" itemNoun="سفارش" columns={columns} rows={empty ? [] : sellerOrderRows(1)} views={views} searchKeys={["id", "city"]} searchLabel="جستجوی سفارش:"
        emptyTitle="هنوز سفارشی ندارید. سفارش‌های جدید اینجا نمایش داده می‌شوند."
        rowActions={[{ label: "ثبت ارسال", note: "ثبت ارسال در بستهٔ ۳ ساخته می‌شود." }]} />
    </>
  );
}

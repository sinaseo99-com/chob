import { sellerOrders } from "@/lib/sample-data";
import { Money } from "@/components/Money";
import { EmptyState } from "@/components/States";
export const metadata = { title: "سفارش‌ها (نمونه)" };
export default async function Orders({ searchParams }: { searchParams: Promise<{ empty?: string }> }) {
  const empty = (await searchParams).empty === "1";
  const rows = empty ? [] : sellerOrders;
  return (
    <>
      <h1>سفارش‌ها</h1>
      {rows.length === 0 ? <EmptyState title="هنوز سفارشی ندارید">سفارش‌های جدید اینجا نمایش داده می‌شوند.</EmptyState> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label="جدول سفارش‌ها">
          <table>
            <caption>سفارش‌های نمونه</caption>
            <thead><tr><th scope="col">شماره</th><th scope="col">وضعیت</th><th scope="col">مبلغ</th></tr></thead>
            <tbody>{rows.map((o) => <tr key={o.id}><th scope="row"><bdi className="ltr">{o.id}</bdi></th><td>{o.status}</td><td><Money rial={o.total} className="" /></td></tr>)}</tbody>
          </table>
        </div>
      )}
    </>
  );
}

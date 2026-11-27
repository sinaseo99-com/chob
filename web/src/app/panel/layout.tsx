import type { Metadata } from "next";
import { AdminShell, type MenuItem } from "@/components/admin/AdminShell";
import { sellerOrderRows } from "@/lib/admin-data";

export const metadata: Metadata = { title: { default: "پنل فروشنده (نمونه)", template: "%s | پنل فروشنده" }, robots: { index: false, follow: false } };
export default function PanelLayout({ children }: { children: React.ReactNode }) {
  const attention = sellerOrderRows(1).filter((r) => r.fulfillment === "new" && (r.payment === "paid" || r.payment === "deposit_paid")).length;
  const menu: MenuItem[] = [
    { href: "/panel", label: "پیشخوان", icon: "dashboard" },
    { href: "/panel/orders", label: "سفارش‌ها", icon: "orders", badge: attention },
    { href: "/panel/products/new", label: "کالای جدید", icon: "products", children: [{ href: "/panel/products/new", label: "افزودن کالا (فرم نمونه)" }] },
  ];
  return <AdminShell area="پنل فروشنده" home="/panel" menu={menu} userLabel="فروشندهٔ نمونه الف" newLinks={[{ href: "/panel/products/new", label: "کالا" }]}>{children}</AdminShell>;
}

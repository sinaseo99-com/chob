import type { Metadata } from "next";
import { AdminShell, type MenuItem } from "@/components/admin/AdminShell";
import { orders, settings } from "@/lib/admin-data";

export const metadata: Metadata = { title: { default: "مدیریت (نمونه)", template: "%s | مدیریت" }, robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const attention = orders.filter((o) => o.subOrders.some((s) => s.fulfillment === "new" && s.payment === "paid")).length;
  const blockers = settings.filter((s) => s.state === "undetermined").length;
  const menu: MenuItem[] = [
    { href: "/admin", label: "پیشخوان", icon: "dashboard" },
    { href: "/admin/orders", label: "سفارش‌ها", icon: "orders", badge: attention, children: [{ href: "/admin/orders", label: "همهٔ سفارش‌ها" }] },
    { href: "/admin/products", label: "محصولات", icon: "products", children: [{ href: "/admin/products", label: "همهٔ محصولات" }] },
    { href: "/admin/sellers", label: "فروشندگان", icon: "sellers", children: [{ href: "/admin/sellers", label: "همهٔ فروشندگان" }] },
    { href: "/admin/settings", label: "تنظیمات", icon: "settings", separatorBefore: true, children: [{ href: "/admin/settings", label: "تنظیمات پلتفرم" }, { href: "/admin/readiness", label: "آمادگی انتشار" }] },
    { href: "/admin/readiness", label: "آمادگی انتشار", icon: "flag", badge: blockers },
    { href: "/admin/audit", label: "لاگ ممیزی", icon: "log" },
  ];
  return <AdminShell area="مدیریت" home="/admin" menu={menu} userLabel="مدیر نمونه" newLinks={[{ href: "/admin/products", label: "محصول" }, { href: "/admin/sellers", label: "فروشنده" }]}>{children}</AdminShell>;
}

import "@fontsource/vazirmatn/arabic-400.css";
import "@fontsource/vazirmatn/arabic-700.css";
import "@fontsource/vazirmatn/latin-400.css";
import "@fontsource/vazirmatn/latin-700.css";
import "@/styles/tokens.css";
import "@/styles/base.css";
import "@/styles/components.css";
import "@/styles/admin.css";
import type { Metadata } from "next";
import { AdminShell, type MenuItem } from "@/components/admin/AdminShell";
import { orders, settings } from "@/lib/admin-data";

export const metadata: Metadata = { title: { default: "مدیریت (نمونه)", template: "%s | مدیریت" }, robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const attention = orders.filter((o) => o.subOrders.some((s) => s.fulfillment === "new" && s.payment === "paid")).length;
  const blockers = settings.filter((s) => s.state === "undetermined").length;
  const menu: MenuItem[] = [
    { href: "/admin", label: "پیشخوان", icon: "dashboard" },
    { href: "/admin/posts", label: "نوشته‌ها", icon: "log", separatorBefore: true, children: [{ href: "/admin/posts", label: "همهٔ نوشته‌ها" }, { href: "/admin/posts/new", label: "افزودن نوشته" }] },
    { href: "/admin/media", label: "رسانه", icon: "site", children: [{ href: "/admin/media", label: "کتابخانه" }] },
    { href: "/admin/pages", label: "برگه‌ها", icon: "log", children: [{ href: "/admin/pages", label: "همهٔ برگه‌ها" }, { href: "/admin/pages/new", label: "افزودن برگه" }] },
    { href: "/admin/comments", label: "نظرات", icon: "sellers" },
    { href: "/admin/orders", label: "سفارش‌ها", icon: "orders", badge: attention, separatorBefore: true, children: [{ href: "/admin/orders", label: "همهٔ سفارش‌ها" }, { href: "/admin/customers", label: "مشتریان" }, { href: "/admin/coupons", label: "کوپن‌ها" }, { href: "/admin/reports", label: "گزارش‌ها" }] },
    { href: "/admin/products", label: "محصولات", icon: "products", children: [{ href: "/admin/products", label: "همهٔ محصولات" }, { href: "/admin/products/new", label: "افزودن محصول" }, { href: "/admin/products/categories", label: "دسته‌ها" }, { href: "/admin/products/tags", label: "برچسب‌ها" }, { href: "/admin/products/attributes", label: "ویژگی‌ها" }] },
    { href: "/admin/sellers", label: "فروشندگان", icon: "sellers", children: [{ href: "/admin/sellers", label: "همهٔ فروشندگان" }, { href: "/admin/finance/settlements", label: "تسویه‌ها" }, { href: "/admin/finance/ledger", label: "دفتر کل" }] },
    { href: "/admin/seo", label: "سئو", icon: "flag", separatorBefore: true, children: [{ href: "/admin/seo", label: "پیشخوان سئو" }, { href: "/admin/seo/general", label: "عمومی" }, { href: "/admin/seo/appearance", label: "ظاهر در جستجو" }, { href: "/admin/seo/social", label: "شبکه‌های اجتماعی" }, { href: "/admin/seo/sitemap", label: "نقشهٔ سایت" }, { href: "/admin/seo/robots", label: "robots.txt" }, { href: "/admin/seo/redirects", label: "ریدایرکت‌ها" }, { href: "/admin/seo/404", label: "پایش ۴۰۴" }, { href: "/admin/seo/bulk", label: "ویرایش انبوه" }] },
    { href: "/admin/appearance/customize", label: "ظاهر", icon: "site", children: [{ href: "/admin/appearance/customize", label: "سفارشی‌سازی" }, { href: "/admin/appearance/menus", label: "منوها" }] },
    { href: "/admin/modules", label: "ماژول‌ها", icon: "settings", children: [{ href: "/admin/modules", label: "آداپترها" }] },
    { href: "/admin/users", label: "کاربران", icon: "sellers", children: [{ href: "/admin/users", label: "همهٔ کاربران" }, { href: "/admin/users/roles", label: "نقش‌ها" }] },
    { href: "/admin/tools/health", label: "ابزارها", icon: "log", children: [{ href: "/admin/tools/health", label: "سلامت سایت" }, { href: "/admin/tools/import-export", label: "درون‌ریزی/برون‌بری" }] },
    { href: "/admin/settings/general", label: "تنظیمات", icon: "settings", separatorBefore: true, children: [{ href: "/admin/settings/general", label: "همگانی" }, { href: "/admin/settings/reading", label: "خواندن" }, { href: "/admin/settings/writing", label: "نوشتن" }, { href: "/admin/settings/discussion", label: "گفت‌وگو" }, { href: "/admin/settings/media", label: "رسانه" }, { href: "/admin/settings/permalinks", label: "پیوند یکتا" }, { href: "/admin/settings", label: "تنظیمات پلتفرم" }] },
    { href: "/admin/readiness", label: "آمادگی انتشار", icon: "flag", badge: blockers },
    { href: "/admin/audit", label: "لاگ ممیزی", icon: "log" },
  ];
  return <AdminShell area="مدیریت" home="/admin" menu={menu} userLabel="مدیر نمونه" newLinks={[{ href: "/admin/products/new", label: "محصول" }, { href: "/admin/posts/new", label: "نوشته" }, { href: "/admin/pages/new", label: "برگه" }]}>{children}</AdminShell>;
}

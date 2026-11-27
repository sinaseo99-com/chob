"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
const items = [["/panel", "نمای کلی"], ["/panel/orders", "سفارش‌ها"], ["/panel/products/new", "کالای جدید (فرم نمونه)"]] as const;
export function PanelNav() {
  const p = usePathname();
  return (
    <nav className="panel-nav" aria-label="منوی پنل">
      {items.map(([href, t]) => <Link key={href} href={href} aria-current={p === href ? "page" : undefined}>{t}</Link>)}
    </nav>
  );
}

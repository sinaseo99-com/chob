"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
/** بیکن مانیتور ۴۰۴: فقط مسیر (بدون پرس‌وجو) به API فرستاده می‌شود؛ در حالت دمو (بدون API) ارسال نمی‌شود. */
export function Beacon404() {
  const path = usePathname();
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_DEMO_CATALOG === "1" || !path) return;
    fetch("/api/seo/404", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path }), keepalive: true }).catch(() => {});
  }, [path]);
  return null;
}

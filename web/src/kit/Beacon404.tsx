"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
/** بیکن مانیتور ۴۰۴: فقط مسیر (بدون پرس‌وجو) به API فرستاده می‌شود؛ در حالت دمو (بدون API) ارسال نمی‌شود. */
/** مسیر فارسی همیشه رمزگشایی‌شده و NFC ذخیره می‌شود (هم‌شکل با ریدایرکت‌ها). */
const norm = (p: string) => { try { return decodeURIComponent(p).normalize("NFC"); } catch { return p; } };
export function Beacon404() {
  const path = usePathname();
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_DEMO_CATALOG === "1" || !path) return;
    fetch("/api/seo/404", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path: norm(path) }), keepalive: true }).catch(() => {});
  }, [path]);
  return null;
}

"use client";
import { useEffect } from "react";

/** اسکریپت‌های کیت فروشندگان را به‌ترتیب بارگذاری می‌کند: validation → کیت (تعامل‌های UI) → seller-api (ذخیرهٔ سروری). */
export function SellRuntime({ page, mode, step }: { page: string; mode: string; step: number }) {
  useEffect(() => {
    const b = document.body; b.dataset.page = page; b.dataset.mode = mode; b.dataset.step = String(step);
    const w = window as unknown as { __khSell?: boolean; __khRealAdmin?: boolean };
    w.__khRealAdmin = mode === "admin"; // صفحهٔ مدیر به API واقعی وصل است؛ کیت برای شناسهٔ غیرنمونه صفحه را با «نمونه پیدا نشد» جایگزین نکند
    if (w.__khSell) return; w.__khSell = true;
    const load = (src: string) => new Promise<void>((ok, bad) => { const s = document.createElement("script"); s.src = src; s.onload = () => ok(); s.onerror = () => bad(new Error(src)); document.body.append(s); });
    load("/sellkit/validation.js").then(() => load("/sellkit/kit-app.js")).then(() => load(mode === "admin" ? "/sellkit/admin-api.js" : "/sellkit/seller-api.js")).catch(() => { w.__khSell = false; });
  }, [page, mode, step]);
  return null;
}

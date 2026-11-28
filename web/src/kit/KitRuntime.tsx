"use client";
import { useEffect } from "react";

/** app.js و catalog.js بستهٔ طراحی را (بدون تغییر منطق) پس از بارگذاری صفحه اجرا می‌کند. هر صفحه یک بار کامل بارگذاری می‌شود (مثل خود کیت). */
export function KitRuntime({ page }: { page: string }) {
  useEffect(() => {
    document.body.dataset.page = page;
    const w = window as unknown as { __khKit?: boolean };
    if (w.__khKit) return; w.__khKit = true;
    const load = (src: string) => new Promise<void>((ok, bad) => { const s = document.createElement("script"); s.src = src; s.onload = () => ok(); s.onerror = () => bad(new Error(src)); document.body.append(s); });
    load("/kit/catalog.js").then(() => load("/kit/app.js")).then(() => load("/kit/shop-api.js")).catch(() => { w.__khKit = false; });
  }, [page]);
  return null;
}

"use client";
import { useEffect } from "react";

/** data.js و app.js بستهٔ پنل‌ها را (بدون تغییر منطق) پس از بارگذاری صفحه اجرا می‌کند. هر صفحه یک بار کامل بارگذاری می‌شود (مثل خود کیت). */
export function PanelRuntime({ route, scope, seller }: { route: string; scope: string; seller: boolean }) {
  useEffect(() => {
    document.body.dataset.route = route;
    document.body.dataset.scope = scope;
    const w = window as unknown as { __khPanel?: boolean; PANEL_CONFIG?: unknown };
    if (w.__khPanel) return; w.__khPanel = true;
    w.PANEL_CONFIG = { route, root: "", seller };
    const load = (src: string) => new Promise<void>((ok, bad) => { const s = document.createElement("script"); s.src = src; s.onload = () => ok(); s.onerror = () => bad(new Error(src)); document.body.append(s); });
    load("/panels/data.js").then(() => load("/panels/app.js")).catch(() => { w.__khPanel = false; });
  }, [route, scope, seller]);
  return null;
}

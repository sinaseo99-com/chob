"use client";
import { useEffect } from "react";

/**
 * ابتدا دادهٔ واقعی محصول/نقش از سرور (دیتابیس مشترک) گرفته می‌شود؛ سپس data.js و app.js بستهٔ پنل بدون تغییر طراحی اجرا می‌شوند.
 * اگر سرور در دسترس نباشد یا نشست نباشد، دادهٔ نمونه به‌جای دادهٔ واقعی نشان داده نمی‌شود.
 */
export function PanelRuntime({ route, scope, seller }: { route: string; scope: string; seller: boolean }) {
  useEffect(() => {
    document.body.dataset.route = route;
    document.body.dataset.scope = scope;
    const w = window as unknown as { __khPanel?: boolean; PANEL_CONFIG?: unknown; PanelServer?: unknown };
    if (w.__khPanel) return; w.__khPanel = true;
    w.PANEL_CONFIG = { route, root: "", seller };
    const load = (src: string) => new Promise<void>((ok, bad) => { const s = document.createElement("script"); s.src = src; s.onload = () => ok(); s.onerror = () => bad(new Error(src)); document.body.append(s); });
    const fail = (msg: string) => { const m = document.querySelector("main") ?? document.body; const d = document.createElement("div"); d.setAttribute("role", "alert"); d.className = "alert bad"; d.style.margin = "24px"; d.textContent = msg; m.prepend(d); document.body.dataset.ready = "true"; };
    (async () => {
      try {
        const r = await fetch("/api/panel/bootstrap", { credentials: "same-origin" });
        if (r.status === 401) { location.href = "/login?return=" + encodeURIComponent(location.pathname + location.search); return; }
        if (r.status === 403) { fail("این حساب به این پنل دسترسی ندارد."); return; }
        if (!r.ok) throw new Error("bootstrap " + r.status);
        w.PanelServer = await r.json();
        await load("/panels/data.js"); await load("/panels/app.js");
      } catch { w.__khPanel = false; fail("اتصال به سرور برقرار نشد؛ دادهٔ نمونه جای دادهٔ واقعی نمایش داده نمی‌شود. صفحه را دوباره باز کن."); }
    })();
  }, [route, scope, seller]);
  return null;
}

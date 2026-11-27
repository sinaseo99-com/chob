"use client";
import { useId, useRef, useState, type ReactNode } from "react";
/** تب‌های دسترس‌پذیر (ARIA tabs، کلیدهای جهت/Home/End؛ در RTL چپ = بعدی). */
export function Tabs({ tabs }: { tabs: { id: string; label: string; content: ReactNode }[] }) {
  const uid = useId(); const [cur, setCur] = useState(tabs[0]!.id); const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
    if (d || e.key === "Home" || e.key === "End") { e.preventDefault(); const n = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (i + d + tabs.length) % tabs.length; setCur(tabs[n]!.id); refs.current[tabs[n]!.id]?.focus(); }
  };
  return (
    <div className="tabs">
      <div role="tablist" className="tablist" aria-label="اطلاعات کالا">
        {tabs.map((t, i) => <button key={t.id} ref={(el) => { refs.current[t.id] = el; }} role="tab" type="button" id={`${uid}-${t.id}`} aria-selected={cur === t.id} aria-controls={`${uid}-p-${t.id}`} tabIndex={cur === t.id ? 0 : -1} onClick={() => setCur(t.id)} onKeyDown={(e) => onKey(e, i)}>{t.label}</button>)}
      </div>
      {tabs.map((t) => <div key={t.id} role="tabpanel" id={`${uid}-p-${t.id}`} aria-labelledby={`${uid}-${t.id}`} hidden={cur !== t.id} tabIndex={0} className="tabpanel">{t.content}</div>)}
    </div>
  );
}

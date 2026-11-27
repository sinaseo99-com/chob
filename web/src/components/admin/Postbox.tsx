"use client";
import { useId, useState, type ReactNode } from "react";
/** جعبهٔ قابل جمع‌شدن (postbox وردپرس) برای ویجت‌های داشبورد و ستون کناری ویرایش. */
export function Postbox({ title, children, closedByDefault = false, sample = false }: { title: string; children: ReactNode; closedByDefault?: boolean; sample?: boolean }) {
  const id = useId(); const [closed, setClosed] = useState(closedByDefault);
  return (
    <section className={`postbox${closed ? " closed" : ""}`}>
      <div className="postbox-header">
        <h2>{title}{sample && <> <span className="badge badge-sample">نمونه</span></>}</h2>
        <button type="button" className="handlediv" aria-expanded={!closed} aria-controls={id} onClick={() => setClosed(!closed)}><span className="sr-only">{closed ? "باز کردن" : "بستن"} جعبهٔ «{title}»</span><span className="toggle-indicator" aria-hidden="true" /></button>
      </div>
      <div id={id} className="inside" hidden={closed}>{children}</div>
    </section>
  );
}

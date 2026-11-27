"use client";
import { useId, useState } from "react";
export type FieldDef = { key: string; label: string; type?: "text" | "textarea" | "select" | "checkbox" | "number" | "color" | "url" | "code"; options?: [string, string][]; value: string | boolean; hint?: string; ltr?: boolean; rows?: number };
export type Section = { title?: string; fields: FieldDef[] };
export type Tab = { key: string; label: string; sections: Section[] };
/** پنل تنظیمات عمومی به سبک وردپرس: زبانه‌ها (ARIA)، جدول فرم، دکمهٔ ذخیره. ذخیره‌سازی سمت سرور در بستهٔ ۲ است؛ این‌جا فقط بررسی ظاهری و اعلام صادقانه. */
export function SettingsPanel({ tabs, saveLabel = "ذخیرهٔ تغییرات" }: { tabs: Tab[]; saveLabel?: string }) {
  const uid = useId(); const [cur, setCur] = useState(tabs[0]!.key);
  const [vals, setVals] = useState<Record<string, string | boolean>>(() => Object.fromEntries(tabs.flatMap((t) => t.sections.flatMap((s) => s.fields.map((f) => [f.key, f.value])))));
  const [msg, setMsg] = useState("");
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
    if (d || e.key === "Home" || e.key === "End") { e.preventDefault(); const n = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (i + d + tabs.length) % tabs.length; setCur(tabs[n]!.key); document.getElementById(`${uid}-t-${tabs[n]!.key}`)?.focus(); }
  };
  return (
    <form className="adm-settings" noValidate onSubmit={(e) => { e.preventDefault(); setMsg("چیزی ذخیره نشد: این نسخه فقط رابط را نشان می‌دهد؛ نوشتن تنظیم‌ها نیازمند نقش مدیر و ثبت در لاگ ممیزی است (بستهٔ ۲)."); }}>
      {msg && <div className="notice notice-warning" role="status"><p>{msg}</p></div>}
      {tabs.length > 1 && <div className="nav-tab-wrapper" role="tablist" aria-label="گروه‌های تنظیم">{tabs.map((t, i) => <button key={t.key} type="button" role="tab" id={`${uid}-t-${t.key}`} aria-selected={cur === t.key} aria-controls={`${uid}-p-${t.key}`} tabIndex={cur === t.key ? 0 : -1} className={`nav-tab${cur === t.key ? " nav-tab-active" : ""}`} onClick={() => setCur(t.key)} onKeyDown={(e) => onKey(e, i)}>{t.label}</button>)}</div>}
      {tabs.map((t) => (
        <div key={t.key} role="tabpanel" id={`${uid}-p-${t.key}`} aria-labelledby={`${uid}-t-${t.key}`} hidden={cur !== t.key}>
          {t.sections.map((s, si) => (
            <div key={si}>{s.title && <h2>{s.title}</h2>}
              <table className="form-table" role="presentation"><tbody>{s.fields.map((f) => {
                const id = `${uid}-${f.key}`; const hid = f.hint ? `${id}-h` : undefined; const v = vals[f.key]; const set = (x: string | boolean) => setVals({ ...vals, [f.key]: x });
                return (
                  <tr key={f.key}><th scope="row">{f.type === "checkbox" ? <span>{f.label}</span> : <label htmlFor={id}>{f.label}</label>}</th>
                    <td>
                      {f.type === "textarea" || f.type === "code" ? <textarea id={id} rows={f.rows ?? 4} dir={f.type === "code" || f.ltr ? "ltr" : undefined} value={String(v)} onChange={(e) => set(e.target.value)} aria-describedby={hid} />
                        : f.type === "select" ? <select id={id} value={String(v)} onChange={(e) => set(e.target.value)} aria-describedby={hid}>{f.options!.map(([o, l]) => <option key={o} value={o}>{l}</option>)}</select>
                        : f.type === "checkbox" ? <label className="check"><input id={id} type="checkbox" checked={Boolean(v)} onChange={(e) => set(e.target.checked)} aria-describedby={hid} /> {f.label}</label>
                        : f.type === "color" ? <span className="color-row"><input id={id} type="color" value={String(v)} onChange={(e) => set(e.target.value)} aria-describedby={hid} /> <bdi className="ltr">{String(v)}</bdi></span>
                        : <input id={id} type={f.type === "number" ? "number" : f.type === "url" ? "url" : "text"} dir={f.ltr || f.type === "url" || f.type === "number" ? "ltr" : undefined} className="regular-text" value={String(v)} onChange={(e) => set(e.target.value)} aria-describedby={hid} />}
                      {f.hint && <p id={hid} className="description">{f.hint}</p>}
                    </td></tr>);
              })}</tbody></table>
            </div>))}
        </div>))}
      <p className="submit"><button type="submit" className="button button-primary">{saveLabel}</button></p>
    </form>
  );
}

"use client";
import { useId, useRef, useState } from "react";
import { settings as initial, settingState, groupLabel, type Setting } from "@/lib/admin-data";

type Errors = Record<string, string>;
const groups = Object.keys(groupLabel) as Setting["group"][];

/** اعتبارسنجی سمت‌کاربر فقط راحتی است؛ مرجع نهایی سرور است (بستهٔ ۲). نقطه مبنا: عدد صحیح ۰ تا ۱۰۰۰۰؛ صفر با خالی فرق دارد. */
function validate(s: Setting, v: string): string | null {
  const t = v.trim(); if (t === "") return null;
  if (s.type === "bp") { if (!/^\d+$/.test(t)) return "فقط عدد صحیح (نقطه مبنا) بنویسید؛ اعشار و علامت مجاز نیست."; if (Number(t) > 10000) return "حداکثر ۱۰۰۰۰ (برابر ۱۰۰٪)."; }
  if (s.type === "json") { try { JSON.parse(t); } catch { return "JSON معتبر نیست."; } }
  return null;
}

export function SettingsForm() {
  const uid = useId();
  const [tab, setTab] = useState<Setting["group"]>("finance");
  const [vals, setVals] = useState<Record<string, string>>(Object.fromEntries(initial.map((s) => [s.key, s.value])));
  const [errors, setErrors] = useState<Errors>({});
  const [done, setDone] = useState<string | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const onKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0; /* RTL: چپ = بعدی */
    if (e.key === "Home" || e.key === "End" || d) {
      e.preventDefault(); const n = e.key === "Home" ? 0 : e.key === "End" ? groups.length - 1 : (i + d + groups.length) % groups.length;
      setTab(groups[n]!); tabRefs.current[groups[n]!]?.focus();
    }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); const errs: Errors = {};
    for (const s of initial) { const m = validate(s, vals[s.key] ?? ""); if (m) errs[s.key] = m; }
    setErrors(errs);
    if (Object.keys(errs).length) { setDone(null); const first = initial.find((s) => errs[s.key]); if (first) { setTab(first.group); setTimeout(() => document.getElementById(`f-${first.key}`)?.focus(), 0); } return; }
    setDone("اعتبارسنجی موفق بود. چیزی ذخیره نشد: نوشتن تنظیم‌ها نیازمند نقش مدیر و ثبت در لاگ ممیزی است (بستهٔ ۲).");
  };
  const errCount = Object.keys(errors).length;

  return (
    <form onSubmit={submit} noValidate className="adm-settings">
      {errCount > 0 && <div className="notice notice-error" role="alert" tabIndex={-1}><p>{errCount === 1 ? "یک فیلد" : `${errCount} فیلد`} خطا دارد؛ مقدارها حفظ شده‌اند.</p></div>}
      {done && <div className="notice notice-success" role="status"><p>{done}</p></div>}
      <div className="nav-tab-wrapper" role="tablist" aria-label="گروه‌های تنظیم">
        {groups.map((g, i) => {
          const bad = initial.some((s) => s.group === g && errors[s.key]);
          return <button key={g} ref={(el) => { tabRefs.current[g] = el; }} role="tab" type="button" id={`${uid}-t-${g}`} aria-selected={tab === g} aria-controls={`${uid}-p-${g}`} tabIndex={tab === g ? 0 : -1} className={`nav-tab${tab === g ? " nav-tab-active" : ""}`} onClick={() => setTab(g)} onKeyDown={(e) => onKey(e, i)}>{groupLabel[g]}{bad && <span className="sr-only"> (دارای خطا)</span>}{bad && <span aria-hidden="true"> ●</span>}</button>;
        })}
      </div>
      {groups.map((g) => (
        <div key={g} role="tabpanel" id={`${uid}-p-${g}`} aria-labelledby={`${uid}-t-${g}`} hidden={tab !== g}>
          <table className="form-table" role="presentation"><tbody>
            {initial.filter((s) => s.group === g).map((s) => {
              const st = settingState[s.state]!; const hid = `h-${s.key}`; const eid = `e-${s.key}`;
              return (
                <tr key={s.key}>
                  <th scope="row"><label htmlFor={`f-${s.key}`}>{s.label}</label><div className="adm-key"><bdi className="ltr">{s.key}</bdi></div></th>
                  <td>
                    {s.type === "json"
                      ? <textarea id={`f-${s.key}`} name={s.key} rows={3} dir="ltr" value={vals[s.key]} onChange={(e) => setVals({ ...vals, [s.key]: e.target.value })} aria-invalid={!!errors[s.key]} aria-describedby={`${hid}${errors[s.key] ? " " + eid : ""}`} />
                      : <input id={`f-${s.key}`} name={s.key} type="text" inputMode={s.type === "bp" ? "numeric" : "text"} dir="ltr" className="regular-text" value={vals[s.key]} onChange={(e) => setVals({ ...vals, [s.key]: e.target.value })} aria-invalid={!!errors[s.key]} aria-describedby={`${hid}${errors[s.key] ? " " + eid : ""}`} />}
                    <span className={`badge badge-${st.tone}`}>{st.label}</span>
                    <p id={hid} className="description">{s.hint}</p>
                    {errors[s.key] && <p id={eid} className="field-error">{errors[s.key]}</p>}
                  </td>
                </tr>
              );
            })}
          </tbody></table>
        </div>
      ))}
      <p className="submit"><button type="submit" className="button button-primary">اعتبارسنجی تغییرات</button></p>
    </form>
  );
}

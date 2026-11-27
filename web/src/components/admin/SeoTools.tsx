"use client";
import { useState } from "react";
import { Light } from "./SeoMetabox";
import { redirects as initR } from "@/lib/admin-data2";

/** مدیر ریدایرکت (هم‌ارز Yoast Premium): اعتبارسنجی مبدأ/مقصد، جلوگیری از حلقه و تکرار. ذخیره نمونه است. */
export function RedirectsManager() {
  const [list, setList] = useState(initR); const [from, setFrom] = useState(""); const [to, setTo] = useState(""); const [code, setCode] = useState("301"); const [err, setErr] = useState("");
  const add = (e: React.FormEvent) => {
    e.preventDefault(); const f = from.trim(); const t = to.trim();
    if (!f.startsWith("/")) return setErr("مبدأ باید با / شروع شود.");
    if (!t.startsWith("/") && !/^https?:\/\//.test(t)) return setErr("مقصد باید مسیر داخلی یا نشانی کامل باشد.");
    if (f === t) return setErr("مبدأ و مقصد یکی است (حلقه).");
    if (list.some((r) => r.from === f)) return setErr("برای این مبدأ قبلاً ریدایرکت ثبت شده است.");
    if (list.some((r) => r.from === t && r.to === f)) return setErr("این ریدایرکت با یکی از موارد قبلی حلقه می‌سازد.");
    setErr(""); setList([...list, { id: `r${list.length + 1}`, from: f, to: t, code, hits: 0, status: "active" }]); setFrom(""); setTo("");
  };
  return (
    <>
      <form onSubmit={add} noValidate className="adm-inline-form">
        <div className="field"><label htmlFor="rf">مبدأ</label><input id="rf" dir="ltr" value={from} onChange={(e) => setFrom(e.target.value)} placeholder="/old-page" /></div>
        <div className="field"><label htmlFor="rt">مقصد</label><input id="rt" dir="ltr" value={to} onChange={(e) => setTo(e.target.value)} placeholder="/c/sofa" /></div>
        <div className="field"><label htmlFor="rc">نوع</label><select id="rc" value={code} onChange={(e) => setCode(e.target.value)}><option value="301">۳۰۱ دائمی</option><option value="302">۳۰۲ موقت</option><option value="410">۴۱۰ حذف‌شده</option></select></div>
        <button className="button button-primary" type="submit">افزودن ریدایرکت</button>
      </form>
      {err && <div className="notice notice-error" role="alert"><p>{err}</p></div>}
      <div className="adm-table-wrap" role="region" aria-label="ریدایرکت‌ها" tabIndex={0}><table className="widefat striped"><caption className="sr-only">ریدایرکت‌ها</caption>
        <thead><tr><th scope="col">مبدأ</th><th scope="col">مقصد</th><th scope="col">نوع</th><th scope="col">بازدید</th><th scope="col">وضعیت</th><th scope="col"><span className="sr-only">اقدام</span></th></tr></thead>
        <tbody>{list.map((r) => <tr key={r.id}><td><bdi className="ltr">{r.from}</bdi></td><td><bdi className="ltr">{r.to}</bdi></td><td>{r.code}</td><td>{r.hits}</td><td><span className={`badge badge-${r.status === "active" ? "success" : "neutral"}`}>{r.status === "active" ? "فعال" : "غیرفعال"}</span></td><td><button className="link-btn" type="button" onClick={() => setList(list.filter((x) => x.id !== r.id))}>حذف<span className="sr-only"> {r.from}</span></button></td></tr>)}</tbody></table></div>
      <p className="description">ریدایرکت اجرا نمی‌شود؛ این نسخه فقط مدیریت را نشان می‌دهد (اجرا در سرور، بستهٔ ۲).</p>
    </>
  );
}
type Row = { id: string; title: string; seoTitle: string; desc: string };
/** ویرایشگر انبوه (Bulk editor یوست): عنوان و توضیح متای چند محتوا در یک جدول، با نوار طول. */
export function BulkEditor({ rows }: { rows: Row[] }) {
  const [v, setV] = useState(rows);
  const st = (n: number, a: number, b: number): "good" | "ok" | "bad" => (n === 0 ? "bad" : n < a ? "ok" : n <= b ? "good" : "bad");
  return (
    <div className="adm-table-wrap" role="region" aria-label="ویرایش انبوه سئو" tabIndex={0}><table className="widefat striped"><caption className="sr-only">ویرایش انبوه عنوان و توضیح</caption>
      <thead><tr><th scope="col">محتوا</th><th scope="col">عنوان سئو</th><th scope="col">توضیح متا</th></tr></thead>
      <tbody>{v.map((r, i) => <tr key={r.id}><th scope="row">{r.title}</th>
        <td><input aria-label={`عنوان سئوی ${r.title}`} value={r.seoTitle} onChange={(e) => setV(v.map((x, k) => (k === i ? { ...x, seoTitle: e.target.value } : x)))} /> <Light s={st(r.seoTitle.length, 30, 60)} /> <small>{r.seoTitle.length}</small></td>
        <td><textarea rows={2} aria-label={`توضیح متای ${r.title}`} value={r.desc} onChange={(e) => setV(v.map((x, k) => (k === i ? { ...x, desc: e.target.value } : x)))} /> <Light s={st(r.desc.length, 120, 160)} /> <small>{r.desc.length}</small></td></tr>)}</tbody></table></div>
  );
}
type M = { id: string; title: string; url: string; children: { id: string; title: string; url: string }[] };
/** ویرایشگر منو: جابه‌جایی با دکمه (قابل‌استفاده با صفحه‌کلید)، افزودن و حذف. */
export function MenuEditor({ initial, label }: { initial: M[]; label: string }) {
  const [items, setItems] = useState(initial); const [t, setT] = useState(""); const [u, setU] = useState("");
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= items.length) return; const n = [...items]; [n[i], n[j]] = [n[j]!, n[i]!]; setItems(n); };
  return (
    <>
      <ol className="adm-menu-edit" aria-label={label}>{items.map((m, i) => (
        <li key={m.id}><span><strong>{m.title}</strong> <bdi className="ltr">{m.url}</bdi></span>
          <span className="adm-menu-edit-actions"><button type="button" className="button" disabled={i === 0} onClick={() => move(i, -1)}>بالا<span className="sr-only"> {m.title}</span></button><button type="button" className="button" disabled={i === items.length - 1} onClick={() => move(i, 1)}>پایین<span className="sr-only"> {m.title}</span></button><button type="button" className="button" onClick={() => setItems(items.filter((x) => x.id !== m.id))}>حذف<span className="sr-only"> {m.title}</span></button></span>
          {m.children.length > 0 && <ul>{m.children.map((c) => <li key={c.id}>{c.title} <bdi className="ltr">{c.url}</bdi></li>)}</ul>}</li>))}</ol>
      <form className="adm-inline-form" noValidate onSubmit={(e) => { e.preventDefault(); if (!t.trim() || !u.startsWith("/")) return; setItems([...items, { id: `m${items.length + 10}`, title: t, url: u, children: [] }]); setT(""); setU(""); }}>
        <div className="field"><label htmlFor={`${label}-t`}>عنوان</label><input id={`${label}-t`} value={t} onChange={(e) => setT(e.target.value)} /></div>
        <div className="field"><label htmlFor={`${label}-u`}>نشانی (با /)</label><input id={`${label}-u`} dir="ltr" value={u} onChange={(e) => setU(e.target.value)} /></div>
        <button className="button" type="submit">افزودن به منو</button>
      </form>
    </>
  );
}

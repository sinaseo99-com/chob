"use client";
import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { formatNumber, formatMoney } from "@/lib/format";
import { formatDate, normalizeFa } from "@/lib/fa";
import type { StatusMap } from "@/lib/admin-data";

type Row = Record<string, string | number>;
export type Col = {
  key: string; title: string;
  type?: "text" | "number" | "money" | "date" | "status" | "id";
  primary?: boolean; sortable?: boolean; low?: boolean; /* low: در موبایل زیر «جزئیات بیشتر» */
  statuses?: StatusMap; href?: string; /* الگو مثل /admin/orders/{id} */
};
export type View = { key: string; label: string; field?: string; values?: string[] };
export type RowAction = { label: string; href?: string; note?: string };
type Props = {
  id: string; caption: string; columns: Col[]; rows: Row[]; views?: View[]; searchKeys: string[]; searchLabel: string;
  bulk?: { value: string; label: string }[]; rowActions?: RowAction[]; emptyTitle: string; pageSizes?: number[]; itemNoun: string;
};

function cell(c: Col, r: Row) {
  const v = r[c.key]; if (v === undefined || v === "") return "—";
  switch (c.type) {
    case "number": return <bdi className="num">{formatNumber(Number(v))}</bdi>;
    case "money": { const m = formatMoney(String(v)); return <span className="adm-money"><bdi className="num">{m.text}</bdi> <small>{m.unit}</small></span>; }
    case "date": return <time dateTime={String(v)}>{formatDate(String(v))}</time>;
    case "status": { const s = c.statuses?.[String(v)]; return <span className={`badge badge-${s?.tone ?? "neutral"}`}>{s?.label ?? String(v)}</span>; }
    case "id": return <bdi className="ltr">{String(v)}</bdi>;
    default: return String(v);
  }
}
const sortVal = (c: Col, r: Row) => (c.type === "money" ? BigInt(String(r[c.key] ?? "0")) : c.type === "number" ? Number(r[c.key]) : typeof r[c.key] === "number" ? (r[c.key] as number) : normalizeFa(String(r[c.key] ?? "")));
const cmp = (a: bigint | number | string, b: bigint | number | string) => (a < b ? -1 : a > b ? 1 : 0);

/** جدول فهرستی به سبک وردپرس (WP_List_Table): نماها، جستجو، اقدام گروهی، مرتب‌سازی، صفحه‌بندی، گزینه‌های صفحه. همهٔ داده نمونه است. */
export function DataTable({ id, caption, columns, rows, views = [], searchKeys, searchLabel, bulk = [], rowActions = [], emptyTitle, pageSizes = [10, 20, 50], itemNoun }: Props) {
  const uid = useId();
  const [view, setView] = useState("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const [page, setPage] = useState(1);
  const [per, setPer] = useState(pageSizes[0]!);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [screen, setScreen] = useState(false);
  const [action, setAction] = useState("");
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const counts = useMemo(() => Object.fromEntries(views.map((v) => [v.key, v.field ? rows.filter((r) => v.values!.includes(String(r[v.field!]))).length : rows.length])), [views, rows]);
  const filtered = useMemo(() => {
    const cur = views.find((v) => v.key === view);
    let out = cur?.field ? rows.filter((r) => cur.values!.includes(String(r[cur.field!]))) : rows;
    const nq = normalizeFa(q);
    if (nq) out = out.filter((r) => searchKeys.some((k) => normalizeFa(String(r[k] ?? "")).includes(nq)));
    if (sort) { const c = columns.find((x) => x.key === sort.key)!; out = [...out].sort((a, b) => cmp(sortVal(c, a), sortVal(c, b)) * (sort.dir === "asc" ? 1 : -1)); }
    return out;
  }, [rows, views, view, q, sort, columns, searchKeys]);
  const pages = Math.max(1, Math.ceil(filtered.length / per));
  const cur = Math.min(page, pages);
  const slice = filtered.slice((cur - 1) * per, cur * per);
  const visibleCols = columns.filter((c) => !hidden.has(c.key));
  const primary = columns.find((c) => c.primary) ?? columns[0]!;
  const allOnPage = slice.length > 0 && slice.every((r) => sel.has(String(r.id)));

  const toggleSort = (key: string) => setSort((s) => (s?.key !== key ? { key, dir: "asc" } : s.dir === "asc" ? { key, dir: "desc" } : null));
  const applyBulk = (e: React.FormEvent) => {
    e.preventDefault();
    if (!action) return setNotice({ kind: "err", text: "یک اقدام گروهی انتخاب کنید." });
    if (sel.size === 0) return setNotice({ kind: "err", text: `هیچ ${itemNoun}ی انتخاب نشده است.` });
    const label = bulk.find((b) => b.value === action)?.label;
    setNotice({ kind: "ok", text: `نمونه: اقدام «${label}» روی ${formatNumber(sel.size)} ${itemNoun} اعمال نشد؛ نوشتن در پایگاه داده پس از ساخت دسترسی و نقش‌ها (بستهٔ ۲) فعال می‌شود.` });
  };
  const nav = (p: number) => { setPage(Math.min(Math.max(1, p), pages)); };
  const pager = (pos: string) => (
    <div className="tablenav-pages">
      <span className="displaying-num" aria-live={pos === "top" ? "polite" : undefined}>{formatNumber(filtered.length)} {itemNoun}</span>
      {pages > 1 && (
        <span className="pagination-links">
          <button type="button" className="button" disabled={cur === 1} onClick={() => nav(1)} aria-label="صفحهٔ اول">«</button>
          <button type="button" className="button" disabled={cur === 1} onClick={() => nav(cur - 1)} aria-label="صفحهٔ قبل">‹</button>
          <span className="paging-text">صفحهٔ <bdi className="num">{formatNumber(cur)}</bdi> از <bdi className="num">{formatNumber(pages)}</bdi></span>
          <button type="button" className="button" disabled={cur === pages} onClick={() => nav(cur + 1)} aria-label="صفحهٔ بعد">›</button>
          <button type="button" className="button" disabled={cur === pages} onClick={() => nav(pages)} aria-label="صفحهٔ آخر">»</button>
        </span>
      )}
    </div>
  );

  return (
    <div className="adm-list" data-table={id}>
      <div className="adm-screen-meta">
        <button type="button" className="button" aria-expanded={screen} aria-controls={`${uid}-so`} onClick={() => setScreen(!screen)}>گزینه‌های صفحه</button>
      </div>
      {screen && (
        <fieldset id={`${uid}-so`} className="adm-screen-options">
          <legend>ستون‌های قابل نمایش</legend>
          {columns.filter((c) => !c.primary).map((c) => (
            <label key={c.key}><input type="checkbox" checked={!hidden.has(c.key)} onChange={() => setHidden((h) => { const n = new Set(h); n.has(c.key) ? n.delete(c.key) : n.add(c.key); return n; })} /> {c.title}</label>
          ))}
          <label className="adm-per">تعداد در هر صفحه
            <select value={per} onChange={(e) => { setPer(Number(e.target.value)); setPage(1); }}>{pageSizes.map((n) => <option key={n} value={n}>{formatNumber(n)}</option>)}</select>
          </label>
        </fieldset>
      )}
      {views.length > 0 && (
        <ul className="subsubsub" aria-label="نمای فهرست">
          {views.map((v, i) => (
            <li key={v.key}>
              <button type="button" className={view === v.key ? "current" : ""} aria-pressed={view === v.key} onClick={() => { setView(v.key); setPage(1); setSel(new Set()); }}>
                {v.label} <span className="count">(<bdi className="num">{formatNumber(counts[v.key] ?? 0)}</bdi>)</span>
              </button>{i < views.length - 1 && <span aria-hidden="true"> | </span>}
            </li>
          ))}
        </ul>
      )}
      <form className="search-box" role="search" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor={`${uid}-s`}>{searchLabel}</label>
        <input id={`${uid}-s`} type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
      </form>
      {notice && <div className={`notice notice-${notice.kind === "ok" ? "success" : "error"}`} role={notice.kind === "err" ? "alert" : "status"}><p>{notice.text}</p><button type="button" className="notice-dismiss" onClick={() => setNotice(null)}><span className="sr-only">رد کردن اعلان</span><span aria-hidden="true">×</span></button></div>}
      <div className="tablenav top">
        {bulk.length > 0 && (
          <form className="bulkactions" onSubmit={applyBulk}>
            <label htmlFor={`${uid}-b`} className="sr-only">اقدام گروهی</label>
            <select id={`${uid}-b`} value={action} onChange={(e) => setAction(e.target.value)}>
              <option value="">اقدام‌های گروهی</option>{bulk.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
            </select>
            <button type="submit" className="button">اعمال</button>
          </form>
        )}
        {pager("top")}
      </div>
      <div className="adm-table-wrap" role="region" aria-label={caption} tabIndex={0}>
        <table className="wp-list-table widefat striped">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {bulk.length > 0 && <td className="check-column"><input type="checkbox" aria-label="انتخاب همهٔ موارد این صفحه" checked={allOnPage} onChange={(e) => setSel((s) => { const n = new Set(s); slice.forEach((r) => (e.target.checked ? n.add(String(r.id)) : n.delete(String(r.id)))); return n; })} /></td>}
              {visibleCols.map((c) => (
                <th key={c.key} scope="col" className={`col-${c.key}${c.primary ? " column-primary" : ""}${c.low ? " col-low" : ""}`} aria-sort={sort?.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : c.sortable ? "none" : undefined}>
                  {c.sortable ? <button type="button" className="sort-btn" onClick={() => toggleSort(c.key)}>{c.title}<span className="sorting-indicator" aria-hidden="true">{sort?.key === c.key ? (sort.dir === "asc" ? "▲" : "▼") : "↕"}</span></button> : c.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.length === 0 ? (
              <tr className="no-items"><td colSpan={visibleCols.length + (bulk.length ? 1 : 0)}>{emptyTitle}{(q || view !== "all") && <> <button type="button" className="link-btn" onClick={() => { setQ(""); setView("all"); }}>پاک‌کردن فیلترها</button></>}</td></tr>
            ) : slice.map((r) => {
              const rid = String(r.id); const exp = expanded.has(rid);
              return (
                <tr key={rid} className={`${exp ? "is-expanded" : ""}${sel.has(rid) ? " is-selected" : ""}`}>
                  {bulk.length > 0 && <th scope="row" className="check-column"><input type="checkbox" aria-label={`انتخاب ${String(r[primary.key])}`} checked={sel.has(rid)} onChange={(e) => setSel((s) => { const n = new Set(s); e.target.checked ? n.add(rid) : n.delete(rid); return n; })} /></th>}
                  {visibleCols.map((c) => (
                    <td key={c.key} data-colname={c.title} className={`col-${c.key}${c.primary ? " column-primary" : ""}${c.low ? " col-low" : ""}`}>
                      {c.primary ? (
                        <>
                          <strong>{c.href ? <Link href={c.href.replace("{id}", rid)}>{cell(c, r)}</Link> : cell(c, r)}</strong>
                          {rowActions.length > 0 && (
                            <div className="row-actions">
                              {rowActions.map((a, i) => (
                                <span key={a.label}>{a.href ? <Link href={a.href.replace("{id}", rid)}>{a.label}</Link> : <button type="button" className="link-btn" onClick={() => setNotice({ kind: "ok", text: `نمونه: «${a.label}» برای ${String(r[primary.key])} اجرا نشد. ${a.note ?? "نوشتن پس از بستهٔ ۲ فعال می‌شود."}` })}>{a.label}</button>}{i < rowActions.length - 1 && <span aria-hidden="true"> | </span>}</span>
                              ))}
                            </div>
                          )}
                          <button type="button" className="toggle-row" aria-expanded={exp} onClick={() => setExpanded((s) => { const n = new Set(s); n.has(rid) ? n.delete(rid) : n.add(rid); return n; })}><span className="sr-only">{exp ? "پنهان‌کردن جزئیات" : "نمایش جزئیات بیشتر"}</span></button>
                        </>
                      ) : cell(c, r)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          {slice.length > 0 && <tfoot><tr>{bulk.length > 0 && <td className="check-column" />}{visibleCols.map((c) => <th key={c.key} scope="col" className={`col-${c.key}${c.low ? " col-low" : ""}`}>{c.title}</th>)}</tr></tfoot>}
        </table>
      </div>
      <div className="tablenav bottom">{pager("bottom")}</div>
    </div>
  );
}

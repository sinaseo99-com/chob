"use client";
import { useCallback, useEffect, useRef, useState } from "react";

type Conv = { id: string; sellerName: string; subject: string; status: string; unread: number; lastMessageAt: string };
type Msg = { id: string; from: "customer" | "seller"; body: string; read: boolean; createdAt: string };
const fa = (s: string) => new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(s));
const ERR: Record<string, string> = { closed: "این گفتگو بسته شده است.", too_many: "پیام‌های اخیر زیاد است؛ کمی بعد دوباره تلاش کن.", validation_failed: "متن پیام را بررسی کن.", not_found: "گفتگو پیدا نشد.", unauthenticated: "برای دیدن پیام‌ها وارد شو." };
async function api<T>(method: string, url: string, body?: unknown): Promise<{ ok: true; data: T } | { ok: false; code: string; message: string }> {
  try {
    const r = await fetch(url, { method, credentials: "same-origin", headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, data: j as T };
    const code = (j as { error?: { code?: string } }).error?.code ?? "error";
    return { ok: false, code, message: ERR[code] ?? (j as { error?: { message?: string } }).error?.message ?? "خطایی رخ داد. دوباره تلاش کن." };
  } catch { return { ok: false, code: "network", message: "اتصال برقرار نشد. اینترنت را بررسی کن و دوباره تلاش کن." }; }
}

/** مرکز پیام مشتری: فهرست گفتگوها (صفحه‌بندی)، رشتهٔ پیام (قدیمی‌تر)، پاسخ idempotent. همه‌چیز از سرور؛ ارسال بیرونی (پیامک/اعلان) انجام نمی‌شود. */
export function MessagesView() {
  const [list, setList] = useState<Conv[] | null>(null); const [page, setPage] = useState(1); const [more, setMore] = useState(false); const [err, setErr] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(async (pg: number) => {
    setErr(""); const r = await api<{ conversations: Conv[]; hasMore: boolean }>("GET", `/api/messages?page=${pg}`);
    if (!r.ok) { setErr(r.message); setList((l) => l ?? []); return; }
    setList((l) => (pg === 1 ? r.data.conversations : [...(l ?? []), ...r.data.conversations])); setMore(r.data.hasMore); setPage(pg);
  }, []);
  useEffect(() => { void load(1); const c = new URLSearchParams(location.search).get("c"); if (c) setOpen(c); }, [load]);
  if (open) return <Thread id={open} onBack={() => { setOpen(null); void load(1); }} />;
  return (
    <section aria-labelledby="msg-h" data-msg-list>
      <h2 id="msg-h">پیام‌های من</h2>
      {err && <div role="alert" className="notice error" data-msg-error>{err} <button type="button" className="btn secondary sm" onClick={() => void load(page)}>تلاش دوباره</button></div>}
      {list === null ? <p role="status">در حال بارگذاری…</p> : list.length === 0 && !err ? <p className="muted">هنوز گفتگویی نداری. از صفحهٔ محصول یا فروشنده می‌توانی سؤالت را بپرسی.</p> : (
        <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 10 }}>
          {list.map((c) => (<li key={c.id}><button type="button" className="panel" style={{ width: "100%", textAlign: "start" }} onClick={() => setOpen(c.id)} data-msg-open={c.id}>
            <strong>{c.subject}</strong> <span className="small muted">· {c.sellerName}</span>{c.unread > 0 && <span className="pill" aria-label={`${c.unread} پیام خوانده‌نشده`}> {c.unread.toLocaleString("fa-IR")} جدید</span>}{c.status === "closed" && <span className="pill"> بسته</span>}
            <div className="small muted">{fa(c.lastMessageAt)}</div></button></li>))}
        </ul>)}
      {more && <button type="button" className="btn secondary" onClick={() => void load(page + 1)} data-msg-more>نمایش گفتگوهای بیشتر</button>}
    </section>
  );
}

function Thread({ id, onBack }: { id: string; onBack: () => void }) {
  const [c, setC] = useState<Conv | null>(null); const [msgs, setMsgs] = useState<Msg[]>([]); const [next, setNext] = useState<string | null>(null);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [body, setBody] = useState(""); const [fieldErr, setFieldErr] = useState("");
  const keyRef = useRef<string>(crypto.randomUUID()); const boxRef = useRef<HTMLTextAreaElement>(null); const hRef = useRef<HTMLHeadingElement>(null);
  const load = useCallback(async () => { setErr(""); const r = await api<{ conversation: Conv; messages: Msg[]; nextBefore: string | null }>("GET", `/api/messages/${id}`); if (!r.ok) { setErr(r.message); return; } setC(r.data.conversation); setMsgs(r.data.messages); setNext(r.data.nextBefore); }, [id]);
  useEffect(() => { void load(); }, [load]); useEffect(() => { hRef.current?.focus(); }, [c?.id]);
  async function older() { if (!next) return; const r = await api<{ messages: Msg[]; nextBefore: string | null }>("GET", `/api/messages/${id}?before=${next}`); if (!r.ok) { setErr(r.message); return; } setMsgs((m) => [...r.data.messages, ...m]); setNext(r.data.nextBefore); }
  async function send(e: React.FormEvent) {
    e.preventDefault(); const t = body.trim(); if (t.length < 1) { setFieldErr("متن پیام را بنویس."); boxRef.current?.focus(); return; } setFieldErr(""); setBusy(true);
    const r = await api("POST", `/api/messages/${id}/reply`, { body: t, clientKey: keyRef.current }); setBusy(false);
    if (!r.ok) { setErr(r.message); return; } // کلید همان می‌ماند: تلاش دوباره پیام تکراری نمی‌سازد
    keyRef.current = crypto.randomUUID(); setBody(""); void load();
  }
  return (
    <section aria-labelledby="thr-h" data-msg-thread>
      <button type="button" className="btn secondary sm" onClick={onBack}>بازگشت به پیام‌ها</button>
      <h2 id="thr-h" tabIndex={-1} ref={hRef}>{c ? c.subject : "گفتگو"}</h2>{c && <p className="small muted">فروشنده: {c.sellerName}{c.status === "closed" ? " · بسته" : ""}</p>}
      {err && <div role="alert" className="notice error" data-msg-error>{err} <button type="button" className="btn secondary sm" onClick={() => void load()}>تلاش دوباره</button></div>}
      {next && <button type="button" className="btn secondary sm" onClick={() => void older()} data-msg-older>پیام‌های قدیمی‌تر</button>}
      <ol style={{ listStyle: "none", padding: 0, display: "grid", gap: 8 }} aria-live="polite">
        {msgs.map((m) => (<li key={m.id} className="panel" style={{ background: m.from === "customer" ? "var(--paper)" : "var(--soft)" }}><div className="small muted">{m.from === "customer" ? "تو" : c?.sellerName ?? "فروشنده"} · {fa(m.createdAt)}</div><p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{m.body}</p></li>))}
      </ol>
      {c?.status === "closed" ? <p className="muted">این گفتگو بسته شده است.</p> : (
        <form onSubmit={send} noValidate data-msg-reply>
          <label htmlFor="msg-body">پاسخ</label>
          <textarea id="msg-body" ref={boxRef} rows={3} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} aria-invalid={!!fieldErr} aria-describedby={fieldErr ? "msg-fe" : undefined} style={{ width: "100%" }} />
          {fieldErr && <p id="msg-fe" role="alert" className="small" style={{ color: "var(--error)" }}>{fieldErr}</p>}
          <button className="btn" type="submit" disabled={busy}>{busy ? "در حال ارسال…" : "ارسال پاسخ"}</button>
        </form>)}
    </section>
  );
}

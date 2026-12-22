"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** شروع گفتگو با فروشنده از صفحهٔ محصول/فروشنده. نیازمند ورود؛ ارسال تکراری با کلید ثابت پیام تکراری نمی‌سازد. */
export function AskSeller({ seller, sellerName, subject }: { seller: string; sellerName: string; subject: string }) {
  const [open, setOpen] = useState(false); const [subj, setSubj] = useState(subject); const [body, setBody] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle"); const [err, setErr] = useState(""); const [fe, setFe] = useState<{ subject?: string; body?: string }>({});
  const [slot, setSlot] = useState<Element | null>(null); useEffect(() => { setSlot(document.querySelector("[data-ask-slot]")); }, []);
  const [id, setId] = useState(""); const key = useRef(crypto.randomUUID()); const bodyRef = useRef<HTMLTextAreaElement>(null); const subjRef = useRef<HTMLInputElement>(null);
  async function start(e: React.FormEvent) {
    e.preventDefault(); const f: typeof fe = {}; if (subj.trim().length < 3) f.subject = "موضوع حداقل ۳ نویسه باشد."; if (body.trim().length < 2) f.body = "متن پیام را بنویس."; setFe(f);
    if (f.subject) { subjRef.current?.focus(); return; } if (f.body) { bodyRef.current?.focus(); return; }
    setState("busy"); setErr("");
    try {
      const r = await fetch("/api/messages", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ seller, subject: subj.trim(), body: body.trim(), clientKey: key.current }) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 401) { location.href = `/login?return=${encodeURIComponent(location.pathname)}`; return; }
      if (!r.ok) { setErr((j as { error?: { message?: string } }).error?.message ?? "ارسال نشد. دوباره تلاش کن."); setState("idle"); return; }
      setId((j as { id: string }).id); setState("done");
    } catch { setErr("اتصال برقرار نشد. اینترنت را بررسی کن و دوباره تلاش کن."); setState("idle"); }
  }
  const ui = (
    <section className="panel" aria-labelledby="ask-h" data-ask-seller style={{ margin: "24px auto", maxWidth: 720 }}>
      <h2 id="ask-h" style={{ fontSize: 18 }}>سؤال از فروشنده</h2>
      {state === "done" ? <p role="status" data-ask-done>پیامت برای {sellerName} ثبت شد. <a href={`/account/messages?c=${id}`}>دیدن گفتگو</a></p> : !open ? <button type="button" className="btn secondary" onClick={() => setOpen(true)} data-ask-open>پرسیدن سؤال از {sellerName}</button> : (
        <form onSubmit={start} noValidate>
          <label htmlFor="ask-subj">موضوع</label><input id="ask-subj" ref={subjRef} value={subj} maxLength={150} onChange={(e) => setSubj(e.target.value)} aria-invalid={!!fe.subject} style={{ width: "100%" }} />
          {fe.subject && <p role="alert" className="small" style={{ color: "var(--error)" }}>{fe.subject}</p>}
          <label htmlFor="ask-body">پیام</label><textarea id="ask-body" ref={bodyRef} rows={4} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} aria-invalid={!!fe.body} style={{ width: "100%" }} />
          {fe.body && <p role="alert" className="small" style={{ color: "var(--error)" }}>{fe.body}</p>}
          {err && <p role="alert" className="small" style={{ color: "var(--error)" }} data-ask-error>{err}</p>}
          <button className="btn" type="submit" disabled={state === "busy"}>{state === "busy" ? "در حال ارسال…" : "ارسال پیام"}</button>
          <p className="small muted">پیام فقط به همین فروشنده می‌رسد. پیامک یا اعلان بیرونی ارسال نمی‌شود.</p>
        </form>)}
    </section>
  );
  return slot ? createPortal(ui, slot) : ui;
}

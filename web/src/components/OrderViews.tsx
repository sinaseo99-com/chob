"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { readOrders, writeOrders, readUser, writeUser, type LocalOrder } from "@/lib/orders-local";
import { paymentStatus, fulfillmentStatus, shippingStatus, type StatusMap } from "@/lib/admin-data";
import { useCart } from "./Cart";
import { M, RialCtx, needsRial } from "./Money2";
import { EmptyState } from "./States";
import { formatDateTime } from "@/lib/fa";
import { formatNumber } from "@/lib/format";

const B = ({ m, k }: { m: StatusMap; k: string }) => <span className={`badge badge-${m[k]?.tone ?? "neutral"}`}>{m[k]?.label ?? k}</span>;
function useOrders() { const [o, setO] = useState<LocalOrder[] | null>(null); useEffect(() => setO(readOrders()), []); return [o, setO] as const; }

/** درگاه آزمایشی (آداپتر sandbox): هیچ پولی جابه‌جا نمی‌شود؛ نتیجه را کاربر انتخاب می‌کند. در سرور واقعی فقط استعلام معتبر درگاه ملاک است. */
export function SandboxGateway() {
  const id = useSearchParams().get("o"); const router = useRouter(); const cart = useCart(); const [orders] = useOrders();
  if (!orders) return <div className="state" aria-busy="true">در حال بارگذاری…</div>;
  const o = orders.find((x) => x.id === id); if (!o) return <EmptyState title="سفارش پیدا نشد" actionHref="/" actionLabel="صفحهٔ اصلی" />;
  const finish = (res: "paid" | "failed") => {
    const all = readOrders().map((x) => x.id !== o.id ? x : { ...x, groups: x.groups.map((g) => ({ ...g, payment: res === "failed" ? "failed" as const : g.mode === "deposit" ? "deposit_paid" as const : "paid" as const })) });
    writeOrders(all); if (res === "paid") cart.clear(); router.push(`/order/${o.id}?result=${res}`);
  };
  return (
    <div className="gateway">
      <p className="badge badge-sample">درگاه آزمایشی — پول واقعی جابه‌جا نمی‌شود</p>
      <h1>پرداخت سفارش <bdi className="ltr">{o.id}</bdi></h1>
      <p>مبلغ قابل پرداخت: <strong><M r={o.payNow} /></strong></p>
      <div className="modal-actions"><button className="btn btn-primary" onClick={() => finish("paid")}>پرداخت موفق (آزمایشی)</button><button className="btn btn-secondary" onClick={() => finish("failed")}>پرداخت ناموفق (آزمایشی)</button><Link className="btn btn-ghost" href="/cart">انصراف و بازگشت</Link></div>
      <p className="field-hint">در سیستم واقعی، نتیجهٔ مرورگر هیچ اعتباری ندارد و فقط استعلام سرور از درگاه و وب‌هوک یکتا ملاک است.</p>
    </div>
  );
}
export function OrderView({ id }: { id: string }) {
  const [orders] = useOrders(); const result = useSearchParams().get("result");
  if (!orders) return <div className="state" aria-busy="true">در حال بارگذاری…</div>;
  const o = orders.find((x) => x.id === id); if (!o) return <EmptyState title="سفارشی با این شماره در این مرورگر پیدا نشد" actionHref="/account" actionLabel="حساب من">سفارش‌های نمونه فقط در همین مرورگر نگه‌داری می‌شوند.</EmptyState>;
  return (
    <RialCtx.Provider value={needsRial(o.total, ...o.groups.flatMap((g) => [g.total, g.payNow, g.balance]))}>
      {result === "paid" && <div className="alert alert-success" role="status">پرداخت آزمایشی موفق ثبت شد. سفارش شما در انتظار پردازش فروشنده است.</div>}
      {result === "failed" && <div className="alert alert-danger" role="alert">پرداخت ناموفق بود (آزمایشی). سفارش پابرجاست؛ می‌توانید <Link href={`/pay/sandbox?o=${o.id}`}>دوباره تلاش کنید</Link>.</div>}
      <p className="card-meta">ثبت‌شده در <time dateTime={o.createdAt}>{formatDateTime(o.createdAt)}</time> · {o.customer.name} · {o.customer.city}</p>
      {o.groups.map((g) => (
        <section key={g.sellerId} className="cart-group" aria-label={`بستهٔ ${g.sellerName}`}>
          <h2>بسته از «{g.sellerName}»</h2>
          <ul className="plain">{g.lines.map((l) => <li key={l.title + l.variant}>{l.title} — {l.variant} × <bdi className="num">{formatNumber(l.qty)}</bdi></li>)}</ul>
          <dl className="dl2"><dt>جمع بسته</dt><dd><M r={g.total} /></dd><dt>نحوهٔ پرداخت</dt><dd>{g.mode === "deposit" ? "بیعانهٔ آنلاین" : "پرداخت کامل"}</dd>{g.mode === "deposit" && <><dt>پرداخت‌شده/قابل‌پرداخت اولیه</dt><dd><M r={g.payNow} /></dd><dt>مانده</dt><dd><M r={g.balance} /></dd></>}</dl>
          <div className="status-3"><div><strong>پرداخت</strong><B m={paymentStatus} k={g.payment} /></div><div><strong>پردازش فروشنده</strong><B m={fulfillmentStatus} k={g.fulfillment} /></div><div><strong>ارسال</strong><B m={shippingStatus} k={g.shippingStatus} /></div></div>
        </section>
      ))}
      <p><strong>جمع کل: <M r={o.total} /></strong></p>
    </RialCtx.Provider>
  );
}
export function AccountHome() {
  const [orders] = useOrders(); const [user, setUser] = useState<ReturnType<typeof readUser>>(null); const [ready, setReady] = useState(false);
  useEffect(() => { setUser(readUser()); setReady(true); }, []);
  if (!ready) return <div className="state" aria-busy="true">در حال بارگذاری…</div>;
  if (!user) return <EmptyState title="وارد حساب خود نشده‌اید" actionHref="/login" actionLabel="ورود">برای دیدن سفارش‌ها وارد شوید یا <Link href="/register">ثبت‌نام کنید</Link>. (ورود نمونه است.)</EmptyState>;
  return (
    <>
      <p>سلام {user.name} 👋 <button className="link-btn" onClick={() => { writeUser(null); setUser(null); }}>خروج</button></p>
      <ul className="account-nav"><li><Link href="/account/orders">سفارش‌های من</Link></li><li><Link href="/account/addresses">نشانی‌ها</Link></li></ul>
      <h2>آخرین سفارش‌ها</h2>
      {orders && orders.length ? <OrdersTable orders={orders.slice(-3).reverse()} /> : <p>هنوز سفارشی ندارید.</p>}
    </>
  );
}
function OrdersTable({ orders }: { orders: LocalOrder[] }) {
  return <div className="table-wrap" role="region" aria-label="سفارش‌ها" tabIndex={0}><table><caption className="sr-only">سفارش‌های من</caption><thead><tr><th scope="col">سفارش</th><th scope="col">تاریخ</th><th scope="col">پرداخت</th><th scope="col">مبلغ</th></tr></thead>
    <tbody>{orders.map((o) => <tr key={o.id}><th scope="row"><Link href={`/order/${o.id}`}><bdi className="ltr">{o.id}</bdi></Link></th><td>{formatDateTime(o.createdAt)}</td><td><B m={paymentStatus} k={o.groups[0]!.payment} /></td><td><M r={o.total} /></td></tr>)}</tbody></table></div>;
}
export function AccountOrders() { const [o] = useOrders(); if (!o) return <div className="state" aria-busy="true">در حال بارگذاری…</div>; return o.length ? <OrdersTable orders={[...o].reverse()} /> : <EmptyState title="هنوز سفارشی ندارید" actionHref="/c/furniture" actionLabel="مرور کالاها" />; }
export function Addresses() {
  const [list, setList] = useState<{ city: string; address: string }[]>([]); const [city, setCity] = useState(""); const [addr, setAddr] = useState(""); const [err, setErr] = useState("");
  useEffect(() => { try { setList(JSON.parse(localStorage.getItem("addr-v1") ?? "[]")); } catch { /* ندارد */ } }, []);
  const save = (n: typeof list) => { setList(n); try { localStorage.setItem("addr-v1", JSON.stringify(n)); } catch { /* نادیده */ } };
  return (
    <>
      {list.length ? <ul className="plain">{list.map((a, i) => <li key={i}>{a.city} — {a.address} <button className="link-btn" onClick={() => save(list.filter((_, k) => k !== i))}>حذف</button></li>)}</ul> : <p>نشانی ذخیره‌شده‌ای ندارید.</p>}
      <form onSubmit={(e) => { e.preventDefault(); if (city.trim().length < 2 || addr.trim().length < 10) { setErr("شهر و نشانی کامل (دست‌کم ۱۰ نویسه) لازم است."); return; } setErr(""); save([...list, { city, address: addr }]); setCity(""); setAddr(""); }} noValidate>
        <div className="field"><label htmlFor="ac">شهر</label><input id="ac" value={city} onChange={(e) => setCity(e.target.value)} /></div>
        <div className="field"><label htmlFor="aa">نشانی</label><input id="aa" value={addr} onChange={(e) => setAddr(e.target.value)} aria-invalid={!!err} /></div>
        {err && <p className="field-error" role="alert">{err}</p>}<button className="btn btn-primary" type="submit">افزودن نشانی</button>
      </form>
    </>
  );
}
export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter(); const [v, setV] = useState({ name: "", mobile: "", otp: "" }); const [e, setE] = useState<Record<string, string>>({});
  const digits = (s: string) => s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
  const submit = (ev: React.FormEvent) => {
    ev.preventDefault(); const er: Record<string, string> = {};
    if (mode === "register" && v.name.trim().length < 3) er.name = "نام را کامل بنویسید.";
    if (!/^09\d{9}$/.test(digits(v.mobile).trim())) er.mobile = "شمارهٔ موبایل را به شکل ۰۹۱۲۳۴۵۶۷۸۹ بنویسید.";
    if (digits(v.otp).trim() !== "12345") er.otp = "کد آزمایشی ۱۲۳۴۵ است (پیامک واقعی ارسال نمی‌شود).";
    setE(er); if (Object.keys(er).length) return;
    writeUser({ name: v.name.trim() || "کاربر نمونه", mobile: digits(v.mobile) }); router.push("/account");
  };
  return (
    <form onSubmit={submit} noValidate className="auth-form">
      <p className="badge badge-sample">ورود نمونه — پیامک واقعی ارسال نمی‌شود</p>
      {mode === "register" && <div className="field"><label htmlFor="n">نام و نام خانوادگی</label><input id="n" value={v.name} onChange={(x) => setV({ ...v, name: x.target.value })} aria-invalid={!!e.name} aria-describedby={e.name ? "n-e" : undefined} />{e.name && <span id="n-e" className="field-error">{e.name}</span>}</div>}
      <div className="field"><label htmlFor="m">شمارهٔ موبایل</label><input id="m" dir="ltr" inputMode="numeric" value={v.mobile} onChange={(x) => setV({ ...v, mobile: x.target.value })} aria-invalid={!!e.mobile} aria-describedby={e.mobile ? "m-e" : undefined} />{e.mobile && <span id="m-e" className="field-error">{e.mobile}</span>}</div>
      <div className="field"><label htmlFor="o">کد تأیید</label><input id="o" dir="ltr" inputMode="numeric" value={v.otp} onChange={(x) => setV({ ...v, otp: x.target.value })} aria-invalid={!!e.otp} aria-describedby={e.otp ? "o-e" : "o-h"} /><span id="o-h" className="field-hint">برای آزمایش: ۱۲۳۴۵</span>{e.otp && <span id="o-e" className="field-error">{e.otp}</span>}</div>
      <button className="btn btn-primary" type="submit">{mode === "login" ? "ورود" : "ثبت‌نام"}</button>
      <p>{mode === "login" ? <>حساب ندارید؟ <Link href="/register">ثبت‌نام</Link></> : <>حساب دارید؟ <Link href="/login">ورود</Link></>}</p>
    </form>
  );
}

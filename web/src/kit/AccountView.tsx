"use client";
import { useEffect, useState } from "react";

type Order = { id: string; number: string; createdAt: string; status: string; paymentStatus: string; total: string; groups: { seller: { name: string }; items: { title: string }[] }[] };
const fa = (n: number | string) => new Intl.NumberFormat("fa-IR").format(Number(n));
const toman = (rial: string) => fa(BigInt(rial) / 10n > BigInt(Number.MAX_SAFE_INTEGER) ? 0 : Number(BigInt(rial) / 10n));
const label: Record<string, string> = { placed: "ثبت‌شده؛ در انتظار پرداخت", cancelled: "لغوشده", expired: "منقضی‌شده" };
const pay: Record<string, string> = { unpaid: "پرداخت‌نشده", deposit_paid: "بیعانه پرداخت‌شده", paid: "پرداخت‌شده", refunded: "بازگشت وجه" };

/** حساب کاربری: هویت و سفارش‌ها فقط از سرور (نشست) خوانده می‌شوند؛ هیچ دادهٔ محلی/نمونه‌ای نمایش داده نمی‌شود. */
export function AccountView() {
  const [user, setUser] = useState<{ name: string; mobile: string } | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    (async () => {
      try {
        const m = (await (await fetch("/api/auth/me", { credentials: "same-origin" })).json()) as { authenticated: boolean; user?: { name: string; mobile: string } };
        setUser(m.authenticated && m.user ? { name: m.user.name || "همراه خانه‌آرا", mobile: m.user.mobile } : null);
        if (m.authenticated) { const r = await fetch("/api/orders", { credentials: "same-origin" }); if (r.ok) setOrders(((await r.json()) as { orders: Order[] }).orders); else setFailed(true); }
      } catch { setFailed(true); }
      setReady(true);
    })();
  }, []);
  if (!ready) return <p className="muted" style={{ padding: "40px 0" }}>در حال بارگذاری…</p>;
  if (!user) return <div className="empty-state"><h1 style={{ fontSize: 30 }}>وارد حسابت شو</h1><p>برای دیدن سفارش‌ها و نشانی‌ها با شمارهٔ همراه وارد شو .</p><a className="btn" href="/login">ورود یا ثبت‌نام</a></div>;
  return (
    <div className="stack" style={{ paddingBlockEnd: 60 }}>
      <header className="page-head"><h1 style={{ fontSize: 36 }}>سلام {user.name}</h1><p className="muted">شمارهٔ همراه: <bdi dir="ltr">{user.mobile}</bdi></p></header>
      <section className="checkout-block" aria-labelledby="my-orders"><h2 id="my-orders" style={{ fontSize: 22 }}>سفارش‌های من</h2>
        {failed && <p role="alert" className="field-error">دریافت سفارش‌ها از سرور انجام نشد؛ صفحه را دوباره باز کن.</p>}
        {orders.length === 0 && !failed ? <div className="empty-state"><h3>هنوز سفارشی ثبت نکرده‌ای</h3><p>محصول‌های مورد علاقه‌ات را به سبد اضافه کن.</p><a className="btn" href="/category">دیدن محصولات</a></div> : failed ? null :
          orders.map((o) => (
            <div key={o.id} className="row between wrap" style={{ padding: "14px 0", borderBlockStart: "1px solid var(--line)" }} data-order-row>
              <div><a href={`/order?order=${o.id}`}><strong className="ltr">{o.number}</strong></a><p className="small muted">{o.groups.flatMap((g) => g.items).map((l) => l.title).join("، ")}</p></div>
              <span className="pill outline">{label[o.status] ?? o.status}</span>
              <span className="pill outline">{pay[o.paymentStatus] ?? o.paymentStatus}</span>
              <span className="price">{toman(o.total)} <small className="unit">تومان</small></span>
            </div>))}
      </section>
      <p><a className="btn secondary" href="/account/messages" data-account-messages>پیام‌های من</a></p>
      <button className="btn secondary" data-logout type="button">خروج از حساب</button>
    </div>
  );
}

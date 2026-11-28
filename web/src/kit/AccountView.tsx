"use client";
import { useEffect, useState } from "react";
import { kitProducts } from "@/kit/catalog";

type Order = { id: string; created: string; status: string; totals: { total: string; due: string }; groups: { seller: string; lines: { id: string; title?: string; qty: number }[] }[] };
const fa = (n: number | string) => new Intl.NumberFormat("fa-IR").format(Number(n));
const toman = (rial: string) => fa(BigInt(rial) / 10n > BigInt(Number.MAX_SAFE_INTEGER) ? 0 : Number(BigInt(rial) / 10n));
const label: Record<string, string> = { pending: "در انتظار پرداخت", success: "پرداخت آزمایشی ثبت شد", failed: "پرداخت ناموفق", cancelled: "انصراف" };

/** حساب کاربری آزمایشی: همان دادهٔ localStorage بستهٔ طراحی (khanehara-kit-*). هیچ داده‌ای از مرورگر خارج نمی‌شود. */
export function AccountView() {
  const [user, setUser] = useState<{ name: string; mobile: string } | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const rd = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem("khanehara-kit-" + k); return v === null ? d : (JSON.parse(v) as T); } catch { return d; } };
    // هویت فقط از نشست سرور؛ سفارش‌ها تا مرحلهٔ ذخیرهٔ سروری هنوز دادهٔ محلی مرورگرند.
    fetch("/api/auth/me", { credentials: "same-origin" }).then((r) => r.json()).then((m: { authenticated: boolean; user?: { name: string; mobile: string } }) => {
      setUser(m.authenticated && m.user ? { name: m.user.name || "همراه خانه‌آرا", mobile: m.user.mobile } : null);
      setOrders(rd<Order[]>("orders", [])); setReady(true);
    }).catch(() => { setUser(null); setReady(true); });
  }, []);
  if (!ready) return <p className="muted" style={{ padding: "40px 0" }}>در حال بارگذاری…</p>;
  if (!user) return <div className="empty-state"><h1 style={{ fontSize: 30 }}>وارد حسابت شو</h1><p>برای دیدن سفارش‌ها و نشانی‌ها با شمارهٔ همراه وارد شو .</p><a className="btn" href="/login">ورود یا ثبت‌نام</a></div>;
  return (
    <div className="stack" style={{ paddingBlockEnd: 60 }}>
      <header className="page-head"><h1 style={{ fontSize: 36 }}>سلام {user.name}</h1><p className="muted">شمارهٔ همراه: <bdi dir="ltr">{user.mobile}</bdi></p></header>
      <section className="checkout-block" aria-labelledby="my-orders"><h2 id="my-orders" style={{ fontSize: 22 }}>سفارش‌های من</h2>
        {orders.length === 0 ? <div className="empty-state"><h3>هنوز سفارشی ثبت نکرده‌ای</h3><p>محصول‌های مورد علاقه‌ات را به سبد اضافه کن.</p><a className="btn" href="/category">دیدن محصولات</a></div> :
          orders.map((o) => (
            <div key={o.id} className="row between wrap" style={{ padding: "14px 0", borderBlockStart: "1px solid var(--line)" }}>
              <div><a href={`/order?order=${o.id}`}><strong className="ltr">{o.id}</strong></a><p className="small muted">{o.groups.flatMap((g) => g.lines).map((l) => l.title ?? kitProducts.find((p) => p.id === l.id)?.title).filter(Boolean).join("، ")}</p></div>
              <span className="pill outline">{label[o.status] ?? o.status}</span>
              <span className="price">{toman(o.totals.total)} <small className="unit">تومان</small></span>
            </div>))}
      </section>
      <button className="btn secondary" data-logout type="button">خروج از حساب</button>
    </div>
  );
}

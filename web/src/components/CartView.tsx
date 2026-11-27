"use client";
import Link from "next/link";
import { useState } from "react";
import { useCart } from "./Cart";
import { groups } from "@/lib/cart-math";
import { M, RialCtx, needsRial } from "./Money2";
import { EmptyState } from "./States";
import { formatNumber } from "@/lib/format";

export function CartView() {
  const cart = useCart(); const [coupon, setCoupon] = useState(""); const [applied, setApplied] = useState("");
  if (!cart.ready) return <div className="state" aria-busy="true">در حال بارگذاری سبد…</div>;
  if (cart.items.length === 0) return <EmptyState title="سبد خرید شما خالی است" actionHref="/c/furniture" actionLabel="مرور کالاها">کالاهای دلخواه را به سبد اضافه کنید.</EmptyState>;
  const g = groups(cart.items, applied);
  return (
    <RialCtx.Provider value={needsRial(g.items, g.shipping, g.total, ...g.groups.flatMap((x) => [x.shipping, x.total]))}>
    <div className="cart-layout">
      <div>
        {g.groups.map((gr) => (
          <section key={gr.sellerId} className="cart-group" aria-label={`کالاهای ${gr.sellerName}`}>
            <h2>ارسال از: {gr.sellerName}</h2>
            <ul className="cart-lines">
              {gr.lines.map((l) => (
                <li key={l.p.slug + l.v.id}>
                  <img src={l.p.image} alt="" width={800} height={600} loading="lazy" />
                  <div><Link href={`/p/${l.p.slug}`}>{l.p.title}</Link><div className="card-meta">{l.v.label}</div><M r={l.unit} /></div>
                  <div className="qty" role="group" aria-label={`تعداد ${l.p.title}`}>
                    <button type="button" className="btn btn-secondary" aria-label="کم‌کردن" onClick={() => cart.setQty(l.p.slug, l.v.id, l.item.qty - 1)}>−</button>
                    <output><bdi className="num">{formatNumber(l.item.qty)}</bdi></output>
                    <button type="button" className="btn btn-secondary" aria-label="زیاد‌کردن" onClick={() => cart.setQty(l.p.slug, l.v.id, l.item.qty + 1)}>+</button>
                  </div>
                  <div className="line-total"><M r={l.total} /></div>
                  <button type="button" className="btn btn-ghost" onClick={() => cart.remove(l.p.slug, l.v.id)}>حذف<span className="sr-only"> {l.p.title}</span></button>
                </li>
              ))}
            </ul>
            <p className="card-meta">هزینهٔ ارسال این فروشنده: <M r={gr.shipping} /></p>
          </section>
        ))}
      </div>
      <aside className="summary" aria-label="خلاصهٔ سبد">
        <h2>خلاصهٔ سفارش</h2>
        <dl className="dl2"><dt>جمع کالاها</dt><dd><M r={g.items} /></dd><dt>ارسال</dt><dd><M r={g.shipping} /></dd>{g.discount > 0n && <><dt>تخفیف</dt><dd>−<M r={g.discount} /></dd></>}<dt><strong>قابل پرداخت</strong></dt><dd><strong><M r={g.total} /></strong></dd></dl>
        <form className="coupon" onSubmit={(e) => { e.preventDefault(); setApplied(coupon.trim()); }}>
          <label htmlFor="cp">کد تخفیف (مثلاً TEST10)</label><div className="row"><input id="cp" dir="ltr" value={coupon} onChange={(e) => setCoupon(e.target.value)} /><button className="btn btn-secondary" type="submit">اعمال</button></div>
          {g.couponMsg && <p className={g.couponOk ? "field-hint" : "field-error"} role="status">{g.couponMsg}</p>}
        </form>
        <Link className="btn btn-primary block" href={`/checkout${applied ? `?coupon=${encodeURIComponent(applied)}` : ""}`}>ادامه و تسویه‌حساب</Link>
        <p className="field-hint">مبلغ نهایی هنگام ثبت سفارش در سرور محاسبه می‌شود (در این نمونه سرور وصل نیست).</p>
      </aside>
    </div>
    </RialCtx.Provider>
  );
}

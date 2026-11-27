"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useCart } from "./Cart";
import { groups, DEPOSIT_BP } from "@/lib/cart-math";
import { M, RialCtx, needsRial } from "./Money2";
import { EmptyState } from "./States";
import { nextOrderId, readOrders, writeOrders, type LocalOrder } from "@/lib/orders-local";
import { formatNumber } from "@/lib/format";

type F = { name: string; mobile: string; city: string; address: string; postal: string };
const digits = (s: string) => s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
function validate(f: F) {
  const e: Partial<Record<keyof F, string>> = {};
  if (f.name.trim().length < 3) e.name = "نام و نام خانوادگی را کامل بنویسید.";
  if (!/^09\d{9}$/.test(digits(f.mobile).trim())) e.mobile = "شمارهٔ موبایل را به شکل ۰۹۱۲۳۴۵۶۷۸۹ بنویسید.";
  if (f.city.trim().length < 2) e.city = "شهر را بنویسید.";
  if (f.address.trim().length < 10) e.address = "نشانی را کامل‌تر بنویسید (دست‌کم ۱۰ نویسه).";
  if (!/^\d{10}$/.test(digits(f.postal).trim())) e.postal = "کد پستی ۱۰ رقمی است.";
  return e;
}
export function CheckoutView() {
  const cart = useCart(); const router = useRouter(); const coupon = useSearchParams().get("coupon") ?? "";
  const [f, setF] = useState<F>({ name: "", mobile: "", city: "", address: "", postal: "" }); const [errs, setErrs] = useState<Partial<Record<keyof F, string>>>({});
  const [mode, setMode] = useState<Record<number, "full" | "deposit">>({});
  if (!cart.ready) return <div className="state" aria-busy="true">در حال بارگذاری…</div>;
  if (cart.items.length === 0) return <EmptyState title="سبد خالی است" actionHref="/c/furniture" actionLabel="مرور کالاها" />;
  const g = groups(cart.items, coupon);
  const pay = (gr: (typeof g.groups)[number]) => ((mode[gr.sellerId] ?? "full") === "deposit" && gr.depositEnabled ? gr.payNowDeposit : gr.total);
  const payNow = g.groups.reduce((a, gr) => a + pay(gr), 0n);
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); const v = validate(f); setErrs(v);
    if (Object.keys(v).length) { setTimeout(() => (document.querySelector("[aria-invalid=true]") as HTMLElement | null)?.focus(), 0); return; }
    const id = nextOrderId();
    const order: LocalOrder = {
      id, createdAt: new Date().toISOString(), customer: { ...f, mobile: digits(f.mobile), postal: digits(f.postal) }, coupon: g.couponOk ? coupon : "", total: g.total.toString(), payNow: payNow.toString(),
      groups: g.groups.map((gr) => { const m = gr.depositEnabled ? (mode[gr.sellerId] ?? "full") : "full"; const pn = pay(gr); return { sellerId: gr.sellerId, sellerName: gr.sellerName, lines: gr.lines.map((l) => ({ title: l.p.title, variant: l.v.label, qty: l.item.qty, unit: l.unit.toString() })), items: gr.items.toString(), shipping: gr.shipping.toString(), discount: gr.discount.toString(), total: gr.total.toString(), mode: m, payNow: pn.toString(), balance: (gr.total - pn).toString(), payment: "awaiting" as const, fulfillment: "new" as const, shippingStatus: "not_shipped" as const }; }),
    };
    writeOrders([...readOrders(), order]); router.push(`/pay/sandbox?o=${id}`);
  };
  const field = (k: keyof F, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="field"><label htmlFor={`c-${k}`}>{label}</label>
      <input id={`c-${k}`} name={k} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} aria-invalid={!!errs[k]} aria-describedby={errs[k] ? `c-${k}-e` : undefined} {...props} />
      {errs[k] && <span id={`c-${k}-e`} className="field-error">{errs[k]}</span>}</div>
  );
  return (
    <RialCtx.Provider value={needsRial(g.items, g.shipping, g.total, ...g.groups.flatMap((x) => [x.shipping, x.total]))}>
    <form className="cart-layout" onSubmit={submit} noValidate>
      <div>
        {Object.keys(errs).length > 0 && <div className="alert alert-danger" role="alert">فرم خطا دارد؛ موارد مشخص‌شده را اصلاح کنید. مقادیر شما حفظ شده است.</div>}
        <section className="cart-group"><h2>نشانی تحویل</h2>
          {field("name", "نام و نام خانوادگی", { autoComplete: "name" })}{field("mobile", "شمارهٔ موبایل", { inputMode: "numeric", dir: "ltr", autoComplete: "tel" })}
          {field("city", "شهر", { autoComplete: "address-level2" })}{field("address", "نشانی کامل", { autoComplete: "street-address" })}{field("postal", "کد پستی", { inputMode: "numeric", dir: "ltr", autoComplete: "postal-code" })}
        </section>
        {g.groups.map((gr) => (
          <section key={gr.sellerId} className="cart-group"><h2>بسته از «{gr.sellerName}»</h2>
            <ul className="plain">{gr.lines.map((l) => <li key={l.p.slug + l.v.id}>{l.p.title} — {l.v.label} × <bdi className="num">{formatNumber(l.item.qty)}</bdi></li>)}</ul>
            <p>ارسال: <M r={gr.shipping} /> · جمع این بسته: <M r={gr.total} /></p>
            <fieldset className="pay-mode"><legend>نحوهٔ پرداخت این بسته</legend>
              <label className="check"><input type="radio" name={`m${gr.sellerId}`} checked={(mode[gr.sellerId] ?? "full") === "full"} onChange={() => setMode({ ...mode, [gr.sellerId]: "full" })} /> پرداخت کامل آنلاین — <M r={gr.total} /></label>
              {gr.depositEnabled
                ? <label className="check"><input type="radio" name={`m${gr.sellerId}`} checked={mode[gr.sellerId] === "deposit"} onChange={() => setMode({ ...mode, [gr.sellerId]: "deposit" })} /> بیعانهٔ آنلاین (نمونه ٪{formatNumber(DEPOSIT_BP / 100)}) — اکنون <M r={gr.payNowDeposit} />، مانده <M r={gr.total - gr.payNowDeposit} /></label>
                : <p className="field-hint">این فروشنده بیعانه را فعال نکرده است؛ فقط پرداخت کامل ممکن است (در سرور هم اعمال می‌شود).</p>}
            </fieldset>
          </section>
        ))}
      </div>
      <aside className="summary" aria-label="خلاصه و پرداخت">
        <h2>خلاصه</h2>
        <dl className="dl2"><dt>کالاها</dt><dd><M r={g.items} /></dd><dt>ارسال</dt><dd><M r={g.shipping} /></dd>{g.discount > 0n && <><dt>تخفیف</dt><dd>−<M r={g.discount} /></dd></>}<dt>جمع کل</dt><dd><M r={g.total} /></dd><dt><strong>پرداخت اکنون</strong></dt><dd><strong><M r={payNow} /></strong></dd></dl>
        <button className="btn btn-primary block" type="submit">ثبت سفارش و رفتن به درگاه آزمایشی</button>
        <p className="field-hint">درگاه واقعی وصل نیست؛ صفحهٔ بعد «درگاه آزمایشی» است و هیچ پولی جابه‌جا نمی‌شود. <Link href="/cart">بازگشت به سبد</Link></p>
      </aside>
    </form>
    </RialCtx.Provider>
  );
}

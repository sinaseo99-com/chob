"use client";
import Link from "next/link";
import { useState } from "react";
import type { Product } from "@/lib/sample-data";
import { Price } from "./Bits";
import { formatNumber } from "@/lib/format";
import { useCart } from "./Cart";

/** انتخاب تنوع: رنگ + نام متنی + علامت ✓ + وضعیت موجودی؛ هرگز فقط رنگ (DSN-04). سبد نمونه در مرورگر؛ قیمت نهایی را سرور تعیین می‌کند (بسته ۴). */
export function VariantPicker({ p }: { p: Product }) {
  const variants = p.variants; const cart = useCart();
  const first = variants.find((v) => v.stock > 0) ?? variants[0];
  const [sel, setSel] = useState(first?.id); const [qty, setQty] = useState(1); const [added, setAdded] = useState(false);
  const cur = variants.find((v) => v.id === sel);
  return (
    <div>
      <fieldset className="variants">
        <legend>رنگ / تنوع: <strong>{cur?.label}</strong></legend>
        <div className="variant-options">
          {variants.map((v) => (
            <label key={v.id} className="variant">
              <input type="radio" name="variant" value={v.id} checked={sel === v.id} disabled={v.stock === 0} onChange={() => { setSel(v.id); setAdded(false); }} />
              <span className="v-label">
                {v.color && <span className="swatch" style={{ background: v.color }} aria-hidden="true" />}
                {v.label}{v.stock === 0 && <small> (ناموجود)</small>}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {cur && (
        <p aria-live="polite" className="pdp-price">
          <Price rial={cur.priceRial} compareAt={cur.id === variants[0]?.id ? p.compareAtRial : undefined} />
          {" "}
          {cur.stock > 0 && cur.stock <= 3 ? <span className="badge badge-warning">تنها {formatNumber(cur.stock)} عدد باقی مانده</span> : cur.stock > 0 ? <span className="badge badge-success">موجود</span> : <span className="badge badge-danger">ناموجود</span>}
        </p>
      )}
      <div className="buy-row">
        <div className="qty" role="group" aria-label="تعداد">
          <button type="button" className="btn btn-secondary" aria-label="کم‌کردن تعداد" onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
          <output aria-live="polite"><bdi className="num">{formatNumber(qty)}</bdi></output>
          <button type="button" className="btn btn-secondary" aria-label="زیاد‌کردن تعداد" onClick={() => setQty(Math.min(cur?.stock ?? 1, Math.min(10, qty + 1)))}>+</button>
        </div>
        <button className="btn btn-primary" type="button" disabled={!cur || cur.stock === 0} onClick={() => { if (cur) { cart.add(p.slug, cur.id, qty); setAdded(true); } }}>افزودن به سبد</button>
      </div>
      {added && <p className="alert alert-success" role="status">به سبد اضافه شد. <Link href="/cart">مشاهدهٔ سبد</Link></p>}
      <p className="field-hint">قیمت و موجودی نهایی هنگام ثبت سفارش در سرور بررسی می‌شود (در این نمونه سرور وصل نیست).</p>
    </div>
  );
}

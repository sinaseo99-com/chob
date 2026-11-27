"use client";
import { useState } from "react";
import type { Variant } from "@/lib/sample-data";
import { formatMoney, formatNumber } from "@/lib/format";

/** انتخاب تنوع: رنگ + نام متنی + علامت ✓ + وضعیت موجودی؛ هرگز فقط رنگ (DSN-04). */
export function VariantPicker({ variants }: { variants: Variant[] }) {
  const first = variants.find((v) => v.stock > 0) ?? variants[0];
  const [sel, setSel] = useState(first?.id);
  const cur = variants.find((v) => v.id === sel);
  const price = cur ? formatMoney(cur.priceRial) : null;
  return (
    <div>
      <fieldset className="variants">
        <legend>رنگ / تنوع: <strong>{cur?.label}</strong></legend>
        <div className="variant-options">
          {variants.map((v) => (
            <label key={v.id} className="variant">
              <input type="radio" name="variant" value={v.id} checked={sel === v.id} disabled={v.stock === 0} onChange={() => setSel(v.id)} />
              <span className="v-label">
                {v.color && <span className="swatch" style={{ background: v.color }} aria-hidden="true" />}
                {v.label}{v.stock === 0 && <small> (ناموجود)</small>}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {cur && price && (
        <p aria-live="polite">
          <span className="price"><bdi className="num">{price.text}</bdi><small>{price.unit}</small></span>
          {" · "}
          {cur.stock > 0 && cur.stock <= 3 ? <span className="badge badge-warning">تنها {formatNumber(cur.stock)} عدد باقی مانده</span> : <span className="badge badge-success">موجود</span>}
        </p>
      )}
      <p className="field-hint">قیمت و موجودی نهایی در مرحلهٔ ثبت سفارش از سرور تعیین می‌شود؛ این صفحه فقط نمایش است.</p>
      <button className="btn btn-primary" type="button" aria-disabled="true" title="سبد خرید در بسته ۴ ساخته می‌شود">افزودن به سبد (غیرفعال در بسته ۱)</button>
    </div>
  );
}

"use client";
import { useActionState } from "react";
import { submitSample, type FormState } from "@/app/panel/products/new/actions";
const init: FormState = { ok: false, values: { title: "", price: "", note: "" }, errors: {} };
export function SampleForm() {
  const [s, action, pending] = useActionState(submitSample, init);
  const hasErr = Object.keys(s.errors).length > 0;
  return (
    <form action={action} noValidate>
      {hasErr && <div className="alert alert-danger" role="alert" tabIndex={-1}>فرم خطا دارد؛ موارد زیر را اصلاح کنید. مقادیر شما حفظ شده است.</div>}
      {s.ok && <div className="alert alert-success" role="status">اعتبارسنجی موفق بود (چیزی ذخیره نشد؛ فرم نمونه است).</div>}
      <div className="field">
        <label htmlFor="title">عنوان کالا</label>
        <input id="title" name="title" defaultValue={s.values.title} aria-invalid={!!s.errors.title} aria-describedby={s.errors.title ? "title-e" : undefined} />
        {s.errors.title && <span id="title-e" className="field-error">{s.errors.title}</span>}
      </div>
      <div className="field">
        <label htmlFor="price">قیمت (ریال)</label>
        <input id="price" name="price" inputMode="numeric" dir="ltr" defaultValue={s.values.price} aria-invalid={!!s.errors.price} aria-describedby={`price-h${s.errors.price ? " price-e" : ""}`} />
        <span id="price-h" className="field-hint">فقط رقم. مبلغ نهایی همیشه در سرور بررسی می‌شود.</span>
        {s.errors.price && <span id="price-e" className="field-error">{s.errors.price}</span>}
      </div>
      <div className="field">
        <label htmlFor="note">توضیح</label>
        <textarea id="note" name="note" rows={3} defaultValue={s.values.note} />
      </div>
      <button className="btn btn-primary" type="submit" disabled={pending}>{pending ? "در حال بررسی…" : "بررسی فرم"}</button>
    </form>
  );
}

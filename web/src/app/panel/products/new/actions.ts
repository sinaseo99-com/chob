"use server";
export type FormState = { ok: boolean; values: Record<string, string>; errors: Record<string, string> };
/** اعتبارسنجی سمت سرور؛ هیچ‌چیز ذخیره نمی‌شود (بسته ۲). مقادیر ورودی در خطا برگردانده می‌شوند (DSN-09). */
export async function submitSample(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = { title: String(fd.get("title") ?? "").trim(), price: String(fd.get("price") ?? "").trim(), note: String(fd.get("note") ?? "") };
  const errors: Record<string, string> = {};
  if (values.title.length < 3) errors.title = "عنوان دست‌کم ۳ نویسه باشد.";
  const digits = values.price.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
  if (!/^\d+$/.test(digits) || digits === "0") errors.price = "قیمت را به‌صورت عدد صحیح و بزرگ‌تر از صفر (ریال) وارد کنید.";
  return { ok: Object.keys(errors).length === 0, values, errors };
}

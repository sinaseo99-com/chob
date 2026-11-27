import type { Metadata } from "next";
import { Modal } from "@/components/Dialogs";
import { EmptyState, ErrorState, GridSkeleton } from "@/components/States";
import { Money } from "@/components/Money";
import { ProductCard } from "@/components/ProductCard";
import { products } from "@/lib/sample-data";
export const metadata: Metadata = { title: "راهنمای طراحی" };
const swatches = ["--color-primary", "--color-accent", "--color-surface-muted", "--color-danger", "--color-success", "--color-warning"];
export default function Design() {
  return (
    <>
      <h1>راهنمای طراحی</h1>
      <p>توکن‌ها در <bdi className="ltr">web/src/styles/tokens.css</bdi> هستند. رنگ‌ها و نام برند نمونه‌اند و قابل تغییرند.</p>
      <section className="section"><h2>رنگ‌ها</h2>
        <ul className="grid-cards" style={{ listStyle: "none", padding: 0 }}>
          {swatches.map((s) => <li key={s}><span className="swatch" style={{ background: `var(${s})`, inlineSize: "2rem", blockSize: "2rem" }} aria-hidden="true" /> <bdi className="ltr">{s}</bdi></li>)}
        </ul></section>
      <section className="section"><h2>دکمه‌ها و نشان‌ها</h2>
        <p><button className="btn btn-primary" type="button">اصلی</button> <button className="btn btn-secondary" type="button">ثانویه</button> <button className="btn btn-ghost" type="button">ساده</button> <button className="btn btn-primary" type="button" disabled>غیرفعال</button></p>
        <p><span className="badge">عادی</span> <span className="badge badge-sample">نمونه</span> <span className="badge badge-success">موجود</span> <span className="badge badge-warning">کم‌موجود</span> <span className="badge badge-danger">ناموجود</span></p></section>
      <section className="section"><h2>متن دوجهته (RTL / لاتین)</h2>
        <p>قیمت: <Money rial="185000000" /> · SKU: <bdi className="ltr">AB-12/C</bdi> · تلفن: <bdi className="ltr">+98 912 000 0000</bdi></p></section>
      <section className="section"><h2>کارت</h2><div className="grid-cards"><ProductCard p={products[0]!} /></div></section>
      <section className="section"><h2>حالت‌ها</h2>
        <h3>بارگذاری</h3><GridSkeleton count={2} />
        <h3>خالی</h3><EmptyState title="موردی نیست" actionHref="/" actionLabel="بازگشت">توضیح و اقدام بعدی.</EmptyState>
        <h3>خطا</h3><ErrorState title="ذخیره نشد" cause="ارتباط با سرور قطع شد." action="اتصال را بررسی و دوباره تلاش کنید؛ مقادیر فرم حفظ شده‌اند." /></section>
      <section className="section"><h2>مودال</h2><Modal title="نمونهٔ مودال" buttonLabel="بازکردن مودال"><p>Esc یا «بستن» فوکوس را به دکمهٔ بازکننده برمی‌گرداند.</p></Modal></section>
    </>
  );
}

import { SampleForm } from "@/components/SampleForm";
export const metadata = { title: "کالای جدید (فرم نمونه)" };
export default function New() {
  return (
    <>
      <h1>افزودن کالای جدید <span className="badge badge-sample">نمونه</span></h1>
      <p className="adm-lead">فرم نمونه برای بررسی اعتبارسنجی و حفظ مقدارها هنگام خطا؛ چیزی ذخیره نمی‌شود.</p>
      <div className="adm-cols main-side"><div className="adm-col"><div className="postbox"><div className="inside"><SampleForm /></div></div></div></div>
    </>
  );
}

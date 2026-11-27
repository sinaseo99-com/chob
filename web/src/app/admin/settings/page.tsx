import { SettingsForm } from "@/components/admin/SettingsForm";
export const metadata = { title: "تنظیمات پلتفرم" };
export default function Settings() {
  return (
    <>
      <h1>تنظیمات پلتفرم</h1>
      <p className="adm-lead">مقدارهایی که هنوز تصمیم قطعی ندارند (نام برند، نرخ کمیسیون، قیمت اشتراک، شرایط بیعانه) اینجا با وضعیت «تعیین‌نشده» یا «نمونه» نگه‌داری می‌شوند و هیچ‌کدام در کد ثابت نیستند. هر تغییر در لاگ ممیزی ثبت خواهد شد.</p>
      <SettingsForm />
    </>
  );
}

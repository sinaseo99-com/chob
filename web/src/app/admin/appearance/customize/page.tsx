import { SettingsPanel } from "@/components/admin/SettingsPanel";
import { themeTabs } from "@/lib/admin-config";
export const metadata = { title: "سفارشی‌سازی" };
export default function C() { return (<><h1>سفارشی‌سازی ظاهر</h1><p className="adm-lead">رنگ‌ها از سند پژوهش اولیه گرفته شده‌اند و پنل مدیریت هم همین پالت را دارد. تغییر نهایی فقط با تأیید مالک.</p><SettingsPanel tabs={themeTabs} /></>); }

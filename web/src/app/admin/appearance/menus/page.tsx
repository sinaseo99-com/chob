import { MenuEditor } from "@/components/admin/SeoTools";
import { menuTree, footerMenu } from "@/lib/admin-data2";
export const metadata = { title: "منوها" };
export default function Menus() { return (<><h1>منوها</h1><p className="adm-lead">ترتیب منو با دکمه‌های بالا/پایین (قابل‌استفاده با صفحه‌کلید) عوض می‌شود. ذخیره در بستهٔ ۲.</p><h2>منوی اصلی</h2><MenuEditor label="منوی اصلی" initial={menuTree} /><h2>منوی پایین سایت</h2><MenuEditor label="منوی پایین" initial={footerMenu.map((m, i) => ({ id: `f${i}`, title: m.title, url: m.url, children: [] }))} /></>); }

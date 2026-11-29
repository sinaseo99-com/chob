import "@/styles/kit.css";
import "@/styles/kit-a11y.css";
import { KitShell } from "@/kit/KitShell";
import { Beacon404 } from "@/kit/Beacon404";
export default function NotFound() {
  return (
    <KitShell>
      <Beacon404 />
      <div className="empty-state"><h1 style={{ fontSize: 30 }}>این صفحه پیدا نشد</h1><p>نشانی را بررسی کن یا از دسته‌ها محصول مورد نظرت را پیدا کن.</p><a className="btn" href="/">بازگشت به خانه</a></div>
    </KitShell>
  );
}

import type { Metadata } from "next";
import { PanelNav } from "@/components/PanelNav";
export const metadata: Metadata = { title: "پنل فروشنده (نمونه)" };
export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="panel">
      <PanelNav />
      <div>
        <p className="alert alert-danger" role="note" style={{ background: "var(--color-sample-bg)", color: "var(--color-sample-text)", borderColor: "var(--color-sample-text)" }}>
          این پنل فقط قالب نمایشی است. ورود، نقش‌ها و جداسازی داده بین فروشندگان در بسته ۲ ساخته می‌شود؛ هیچ داده‌ای اینجا ذخیره نمی‌شود.
        </p>
        {children}
      </div>
    </div>
  );
}

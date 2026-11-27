import { EmptyState } from "@/components/States";
export default function NotFound() {
  return (
    <main id="main" className="container section">
      <EmptyState title="صفحه پیدا نشد" actionHref="/" actionLabel="بازگشت به صفحهٔ اصلی">نشانی را بررسی کنید یا از دسته‌ها کالا را پیدا کنید.</EmptyState>
    </main>
  );
}

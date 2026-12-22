import { KitShell } from "@/kit/KitShell";
import { MessagesView } from "@/kit/MessagesView";
export const metadata = { title: "پیام‌های من" };
export default function Page() {
  return (
    <KitShell page="account">
      <nav className="breadcrumbs" aria-label="مسیر صفحه"><a href="/">خانه</a><svg className="icon" aria-hidden="true"><use href="#i-chevron" /></svg><a href="/account">حساب من</a><svg className="icon" aria-hidden="true"><use href="#i-chevron" /></svg><span aria-current="page">پیام‌ها</span></nav>
      <MessagesView />
    </KitShell>
  );
}

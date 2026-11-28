import { KitShell } from "@/kit/KitShell";
import { AccountView } from "@/kit/AccountView";
export const metadata = { title: "حساب من" };
export default function Page() {
  return (
    <KitShell page="account">
      <nav className="breadcrumbs" aria-label="مسیر صفحه"><a href="/">خانه</a><svg className="icon" aria-hidden="true"><use href="#i-chevron" /></svg><span aria-current="page">حساب من</span></nav>
      <AccountView />
    </KitShell>
  );
}

import { NextResponse, type NextRequest } from "next/server";

/** دروازهٔ صفحات پشت ورود. این فقط راحتی کاربر است (هدایت به ورود)؛ مرز امنیتی واقعی کنترل نقش و مالکیت در API است. */
const API = process.env.API_ORIGIN ?? `http://127.0.0.1:${process.env.API_PORT ?? "4000"}`;

type Me = { authenticated: boolean; user?: { roles: string[]; sellerIds: string[] } };

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  let me: Me = { authenticated: false };
  const demo = process.env.NEXT_PUBLIC_DEMO_CATALOG === "1"; // ورود نمایشی: کوکی kh_demo (بدون API)
  if (demo) me = req.cookies.get("kh_demo")?.value === "1" ? { authenticated: true, user: { roles: ["admin"], sellerIds: ["demo-arman"] } } : { authenticated: false };
  const cookie = req.headers.get("cookie");
  if (cookie && !demo) {
    try { const r = await fetch(`${API}/api/auth/me`, { headers: { cookie }, cache: "no-store" }); if (r.ok) me = (await r.json()) as Me; } catch { /* API در دسترس نیست → بدون ورود */ }
  }
  if (!me.authenticated || !me.user) {
    const url = req.nextUrl.clone(); url.pathname = "/login"; url.search = `?return=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  const isAdminArea = pathname === "/admin" || pathname.startsWith("/admin/");
  const isPanelArea = pathname === "/panel" || pathname.startsWith("/panel/");
  // مرکز تکمیل حساب و مراحل ثبت‌نام برای هر کاربر واردشده است؛ نقش فروشنده لازم نیست (و چیزی هم نمی‌دهد)
  const isApplicantArea = pathname === "/panel/onboarding" || pathname.startsWith("/seller/register/");
  const allowed = isApplicantArea ? true : isAdminArea ? me.user.roles.includes("admin") : isPanelArea ? me.user.sellerIds.length > 0 : true;
  if (!allowed) return new NextResponse("دسترسی به این بخش برای حساب شما مجاز نیست.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  const res = NextResponse.next(); res.headers.set("cache-control", "no-store"); return res;
}

export const config = { matcher: ["/admin/:path*", "/panel/:path*", "/account", "/seller/register/((?!account$).*)"] };

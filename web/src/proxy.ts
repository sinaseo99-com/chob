import { NextResponse, type NextRequest } from "next/server";

/** دروازهٔ صفحات پشت ورود. این فقط راحتی کاربر است (هدایت به ورود)؛ مرز امنیتی واقعی کنترل نقش و مالکیت در API است. */
import { apiFetch } from "@/lib/api-server";

type Me = { authenticated: boolean; user?: { roles: string[]; sellerIds: string[] } };

const GATED = /^\/(admin|panel)(\/|$)|^\/account(\/|$)|^\/seller\/register\/(?!account$)/;
/** ریدایرکت‌های ذخیره‌شده (SEO): حداکثر ۵ پرش پشت‌سرهم، حلقه → رها؛ نتیجه با کش کوتاه (۵ ثانیهٔ مثبت، ۳ ثانیهٔ منفی) تا هر صفحه یک درخواست API نسازد. */
const rcache = new Map<string, { at: number; to: string | null; status: number }>();
async function resolveStored(path: string): Promise<{ to: string; status: number } | null> {
  const seen = new Set<string>([path]); let cur = path; let status = 301;
  for (let hop = 0; hop < 5; hop++) {
    let e = rcache.get(cur);
    if (!e || Date.now() - e.at > (e.to ? 5_000 : 3_000)) {
      try { const r = await apiFetch(`/api/seo/resolve?path=${encodeURIComponent(cur)}`, { timeoutMs: 1500 }); const j = r.status === 200 ? await r.json<{ to: string; status: number }>() : null; e = { at: Date.now(), to: j?.to ?? null, status: j?.status ?? 301 }; }
      catch { return null; } // API در دسترس نیست: صفحه عادی ادامه می‌یابد
      if (rcache.size > 500) rcache.clear(); rcache.set(cur, e);
    }
    if (!e.to) break;
    const next = e.to.split("#")[0]!; status = e.status;
    if (seen.has(next)) return null; // حلقه
    seen.add(next); cur = next;
    if (/^https?:\/\//.test(cur)) break;
  }
  return cur === path ? null : { to: cur, status };
}
export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (!GATED.test(pathname)) {
    if (process.env.NEXT_PUBLIC_DEMO_CATALOG === "1" || req.method !== "GET") return NextResponse.next();
    // مسیر درصدکدگذاری‌شده (نامک فارسی) پیش از جست‌وجو رمزگشایی و NFC می‌شود؛ مقصد ذخیره‌شده هنگام ساخت URL دوباره کدگذاری می‌شود.
    let decoded = pathname; try { decoded = decodeURIComponent(pathname).normalize("NFC"); } catch { /* مسیر نامعتبر: همان خام */ }
    const hit = await resolveStored(decoded);
    if (!hit) return NextResponse.next();
    const dest = /^https?:\/\//.test(hit.to) ? new URL(hit.to) : new URL(hit.to, req.url);
    return NextResponse.redirect(dest, hit.status === 302 || hit.status === 307 || hit.status === 308 ? hit.status : 301);
  }
  let me: Me = { authenticated: false };
  const demo = process.env.NEXT_PUBLIC_DEMO_CATALOG === "1"; // ورود نمایشی: کوکی kh_demo (بدون API)
  if (demo) me = req.cookies.get("kh_demo")?.value === "1" ? { authenticated: true, user: { roles: ["admin"], sellerIds: ["demo-arman"] } } : { authenticated: false };
  const cookie = req.headers.get("cookie");
  if (cookie && !demo) {
    try { const r = await apiFetch("/api/auth/me", { cookie }); if (r.status === 200) me = await r.json<Me>(); } catch { /* API در دسترس نیست → بدون ورود */ }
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

// مسیرهای دروازه‌دار + همهٔ صفحه‌های عمومی (برای اجرای ریدایرکت‌های ذخیره‌شده)؛ فایل‌های ایستا و API خارج‌اند.
export const config = { matcher: ["/((?!api/|_next/|kit/|panels/|sellkit/|embedded-api/|favicon|icon\\.svg|robots\\.txt|sitemap\\.xml|.*\\.[a-zA-Z0-9]+$).*)"] };

/**
 * API نمایشی (فقط وقتی NEXT_PUBLIC_DEMO_CATALOG=1 ساخته شده باشد؛ در غیر این صورت ۴۰۴).
 * برای دیدن ظاهر ادمین/پنل فروشنده روی استقرار بدون API/دیتابیس: ورود نمایشی با یک شمارهٔ ثابت و کد ثابت، داده فقط نمونهٔ کیت است و
 * هیچ‌چیز ذخیره نمی‌شود. هیچ دسترسی واقعی، داده واقعی یا نشست واقعی ندارد و همیشه noindex است. با سرور واقعی هیچ ارتباطی ندارد.
 */
import { NextResponse, type NextRequest } from "next/server";
import { brand } from "@/lib/brand";
import { kitProducts, kitSellers } from "@/kit/catalog";

export const dynamic = "force-dynamic";
const DEMO_MOBILE = "09195939406", DEMO_CODE = "1378", COOKIE = "kh_demo";
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => NextResponse.json(body, { status, headers: { "cache-control": "no-store", ...headers } });
const err = (status: number, code: string, message: string) => json({ error: { code, message } }, status);
const user = { id: "demo-user", name: "مدیر نمایشی", mobile: DEMO_MOBILE, roles: ["admin", "seller"], sellerIds: ["demo-arman"] };
const normalize = (s: unknown) => String(s ?? "").replace(/[۰-۹]/g, (c) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c))).replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c))).trim();
const authed = (req: NextRequest) => req.cookies.get(COOKIE)?.value === "1";

const sid = (slug: string) => "demo-" + slug;
function sellers(scope: string) {
  return kitSellers.filter((s) => scope === "admin" || s.id === "arman").map((s) => {
    const own = !!s.own;
    return { id: sid(s.id), slug: s.id, name: s.name, city: s.city, kind: own ? "platform" : "third_party", status: "active", shippingRial: s.shipping,
      terms: { commission: { bp: own ? 0 : s.id === "arman" ? 800 : 1000, source: own ? "platform_exempt" : s.id === "arman" ? "custom" : "default" }, deposit: { enabled: s.deposit, bp: s.deposit ? s.rate * 100 : null, source: s.deposit ? "default" : "disabled" }, subscription: own ? "exempt" : "active" } };
  });
}
function products(scope: string) {
  return kitProducts.filter((p) => scope === "admin" || p.seller === "arman").map((p, i) => ({ ...p, uuid: "demo-p-" + i, status: "published", version: 1, isSample: true, seoTitle: "", seoDescription: "", seoKeyword: "", description: "", extra: {},
    baseOnHand: p.stock, baseReserved: 0, baseAvailable: p.stock, onHand: p.stock, reserved: 0, available: p.stock, basePrice: p.price,
    variants: [{ id: "demo-v-" + i, name: "پیش‌فرض", sku: p.sku, price: null, isDefault: true, status: "active", onHand: p.stock, reserved: 0, available: p.stock }] }));
}
function orders(scope: string) {
  const mk = (n: number, slug: string, qty: number, pay: string, ful: string, ship: string) => {
    const p = kitProducts.find((x) => x.id === slug)!, s = kitSellers.find((x) => x.id === p.seller)!, sub = BigInt(p.price) * BigInt(qty), shipping = BigInt(s.shipping), bp = s.id === "arman" ? 800 : s.own ? 0 : 1000;
    return { id: "demo-o-" + n, number: "KH-" + (10000 + n), status: "placed", paymentStatus: pay, createdAt: new Date(Date.now() - n * 86400000).toISOString(), expiresAt: null, subtotal: String(sub), shipping: String(shipping), total: String(sub + shipping), deposit: "0",
      address: { recipient: "گیرندهٔ نمایشی " + n, mobile: "09120000000", city: "تهران", address: "نشانی نمایشی", postalCode: "1234567890" },
      groups: [{ id: "demo-g-" + n, number: "KH-" + (10000 + n) + "-1", seller: { id: sid(s.id), name: s.name }, subtotal: String(sub), shipping: String(shipping), total: String(sub + shipping), deposit: { enabled: false, bp: 0, rial: "0" }, commission: { bp, source: "demo", rial: String((sub * BigInt(bp)) / 10000n) },
        paymentStatus: pay, fulfillmentStatus: ful, shippingStatus: ship, items: [{ product: p.id, sku: p.sku, title: p.title, variant: "پیش‌فرض", qty, unitPrice: p.price, lineTotal: String(sub) }] }] };
  };
  return [mk(1, "sofa-nava", 1, "paid", "processing", "not_shipped"), mk(2, "armchair-roza", 2, "unpaid", "new", "not_shipped"), mk(3, "table-gardo", 1, "paid", "ready", "shipped")]
    .filter((o) => scope === "admin" || o.groups[0]!.seller.id === sid("arman") || true).filter((o) => scope === "admin" || o.groups[0]!.seller.id === sid("arman"));
}
const scopeOf = (req: NextRequest) => { const ref = req.headers.get("referer") ?? ""; try { return new URL(ref).pathname.startsWith("/panel") ? "seller" : "admin"; } catch { return "admin"; } };

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  if (!brand.demoCatalog) return new NextResponse("Not found", { status: 404 });
  const path = "/" + (await ctx.params).path.join("/"), m = req.method;
  if (path === "/auth/otp/request" && m === "POST") {
    const b = (await req.json().catch(() => ({}))) as { mobile?: string };
    return normalize(b.mobile) === DEMO_MOBILE ? json({ ok: true }) : err(400, "demo_mobile", "در حالت نمایشی فقط شمارهٔ نمایشی مجاز است.");
  }
  if (path === "/auth/otp/verify" && m === "POST") {
    const b = (await req.json().catch(() => ({}))) as { mobile?: string; code?: string };
    if (normalize(b.mobile) !== DEMO_MOBILE || normalize(b.code) !== DEMO_CODE) return err(400, "otp_invalid", "کد وارد‌شده درست نیست.");
    return json({ ok: true, user, landing: "/admin" }, 200, { "set-cookie": `${COOKIE}=1; Path=/; HttpOnly; SameSite=Lax; Max-Age=28800; Secure` });
  }
  if (path === "/auth/me") return json(authed(req) ? { authenticated: true, user, landing: "/admin", env: "demo" } : { authenticated: false, env: "demo" });
  if (path === "/auth/logout" && m === "POST") return json({ ok: true }, 200, { "set-cookie": `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure` });
  if (!authed(req)) return err(401, "unauthenticated", "ابتدا وارد شو.");
  if (m === "GET") {
    const scope = scopeOf(req);
    if (path === "/panel/bootstrap") {
      const cats = [...new Map(kitProducts.map((p) => [p.category, p.categoryName])).entries()].map(([slug, title]) => ({ slug, title }));
      return json({ demo: true, scope, mySeller: scope === "seller" ? "arman" : null, mySellers: scope === "seller" ? ["arman"] : [], products: products(scope), categories: cats, sellers: sellers(scope), defaults: { commissionBp: 1000, commissionState: "sample", depositBp: 3000, depositState: "sample" } });
    }
    if (path === "/panel/orders") return json({ orders: orders(scope) });
    if (path === "/cart") return json({ cart: { groups: [], subtotal: "0", shipping: "0", total: "0", deposit: "0", itemCount: 0, payable: false } });
    if (path === "/orders") return json({ orders: [] });
    if (path === "/me/addresses") return json({ items: [] });
  }
  return err(403, "demo_readonly", "حالت نمایشی: دادهٔ نمونه است و هیچ تغییری ذخیره نمی‌شود.");
}
export { handle as GET, handle as POST, handle as PATCH, handle as PUT, handle as DELETE };

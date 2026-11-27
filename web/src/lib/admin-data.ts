/* داده‌های نمونهٔ پنل‌ها — واقعی نیستند. مبلغ‌ها رشتهٔ ریال صحیح؛ کمیسیون با ریاضی صحیح (نیم‌به‌بالا) محاسبه می‌شود. */
export type Tone = "success" | "warning" | "danger" | "neutral" | "info";
export type StatusMap = Record<string, { label: string; tone: Tone }>;

export const paymentStatus: StatusMap = {
  awaiting: { label: "در انتظار پرداخت", tone: "warning" },
  deposit_paid: { label: "بیعانه پرداخت‌شده", tone: "info" },
  paid: { label: "پرداخت کامل", tone: "success" },
  failed: { label: "ناموفق", tone: "danger" },
  expired: { label: "منقضی", tone: "neutral" },
  refunded: { label: "مسترد", tone: "neutral" },
};
export const fulfillmentStatus: StatusMap = {
  new: { label: "جدید", tone: "info" },
  preparing: { label: "در حال آماده‌سازی", tone: "warning" },
  ready: { label: "آمادهٔ ارسال", tone: "info" },
  completed: { label: "تکمیل‌شده", tone: "success" },
  cancelled: { label: "لغوشده", tone: "neutral" },
};
export const shippingStatus: StatusMap = {
  not_shipped: { label: "ارسال‌نشده", tone: "neutral" },
  in_transit: { label: "در مسیر", tone: "info" },
  delivered: { label: "تحویل‌شده", tone: "success" },
  returned: { label: "برگشتی", tone: "danger" },
};

const commission = (base: bigint, bp: number) => (base * BigInt(bp) + 5000n) / 10000n; // نیم‌به‌بالا
import { sellers as sd, products as pd, categoryBySlug, posts, pages, type Seller } from "./sample-data";
export const DEFAULT_COMMISSION_BP = 1000; // نمونه؛ عدد واقعی تعیین نشده
export const effectiveBp = (s: Seller) => (s.kind === "platform" ? 0 : s.commissionBp ?? DEFAULT_COMMISSION_BP);
const sellerSource = (s: Seller): SubOrder["commissionSource"] => (s.commissionBp === null ? "platform_default" : "seller_override");

export type SubOrder = { seller: string; sellerId: number; items: { title: string; qty: number; unitRial: string }[]; shippingRial: string; mode: "full" | "deposit"; commissionBp: number; commissionSource: "platform_default" | "seller_override"; payment: keyof typeof paymentStatus; fulfillment: keyof typeof fulfillmentStatus; shipping: keyof typeof shippingStatus };
export type Order = { id: string; createdAt: string; customer: string; city: string; subOrders: SubOrder[]; isSample: true };
const P = (slug: string) => pd.find((p) => p.slug === slug)!;
const line = (slug: string, qty: number, price?: string) => { const p = P(slug); return { seller: sd.find((s) => s.id === p.sellerId)!, item: { title: p.title, qty, unitRial: price ?? p.priceRial }, ship: p.shippingRial }; };
const sub = (slug: string, qty: number, mode: SubOrder["mode"], payment: SubOrder["payment"], fulfillment: SubOrder["fulfillment"], shipping: SubOrder["shipping"], price?: string): SubOrder => {
  const l = line(slug, qty, price);
  return { seller: l.seller.name, sellerId: l.seller.id, items: [l.item], shippingRial: l.ship, mode, commissionBp: effectiveBp(l.seller), commissionSource: sellerSource(l.seller), payment, fulfillment, shipping };
};
const mk = (id: string, createdAt: string, customer: string, city: string, subOrders: SubOrder[]): Order => ({ id, createdAt, customer, city, subOrders, isSample: true });
export const orders: Order[] = [
  mk("S-1001", "2026-11-20T08:30:00Z", "مشتری نمونه ۱", "تهران", [sub("kanapeh-seh-nafareh-nikan", 1, "full", "paid", "preparing", "not_shipped")]),
  mk("S-1002", "2026-11-21T11:05:00Z", "مشتری نمونه ۲", "اصفهان", [sub("miz-nahar-khori-shesh-nafareh-gerdu", 1, "deposit", "deposit_paid", "new", "not_shipped"), sub("ketabkhaneh-panj-tabagheh-sade", 2, "full", "paid", "ready", "not_shipped")]),
  mk("S-1003", "2026-11-22T15:45:00Z", "مشتری نمونه ۳", "شیراز", [sub("takht-khab-do-nafareh-baloot", 1, "full", "paid", "completed", "delivered")]),
  mk("S-1004", "2026-11-23T09:10:00Z", "مشتری نمونه ۴", "تهران", [sub("kanapeh-seh-nafareh-nikan", 1, "full", "awaiting", "new", "not_shipped", "189000000")]),
  mk("S-1005", "2026-11-23T18:20:00Z", "مشتری نمونه ۵", "مشهد", [sub("miz-jolo-mobli-gerd-baloot", 1, "full", "paid", "completed", "in_transit")]),
  mk("S-1006", "2026-11-24T07:00:00Z", "مشتری نمونه ۶", "تبریز", [sub("takht-khab-do-nafareh-baloot", 1, "full", "failed", "cancelled", "not_shipped")]),
  mk("S-1007", "2026-11-25T12:40:00Z", "مشتری نمونه ۷", "تهران", [sub("ketabkhaneh-panj-tabagheh-sade", 1, "full", "paid", "new", "not_shipped"), sub("sandali-choobi-rash-set-do-tayi", 1, "full", "paid", "new", "not_shipped")]),
  mk("S-1008", "2026-11-26T10:15:00Z", "مشتری نمونه ۸", "کرج", [sub("miz-nahar-khori-shesh-nafareh-gerdu", 2, "deposit", "awaiting", "new", "not_shipped")]),
];

const itemsRial = (s: SubOrder) => s.items.reduce((a, i) => a + BigInt(i.unitRial) * BigInt(i.qty), 0n);
export const subTotals = (s: SubOrder) => {
  const items = itemsRial(s); const total = items + BigInt(s.shippingRial);
  const payNow = s.mode === "deposit" ? (total * 3000n + 5000n) / 10000n : total; // ۳۰٪ نمونه؛ عدد واقعی تعیین نشده
  return { items, total, payNow, balance: total - payNow, commission: commission(items, s.commissionBp) }; // پایهٔ کمیسیون: فقط اقلام (تصمیم باز: ارسال/نصب)
};
export const orderTotals = (o: Order) => o.subOrders.reduce((a, s) => { const t = subTotals(s); return { total: a.total + t.total, commission: a.commission + t.commission, payNow: a.payNow + t.payNow }; }, { total: 0n, commission: 0n, payNow: 0n });
export const orderRows = () => orders.map((o) => {
  const t = orderTotals(o);
  return { id: o.id, createdAt: o.createdAt, customer: o.customer, city: o.city, sellers: [...new Set(o.subOrders.map((s) => s.seller))].join("، "), total: t.total.toString(), commission: t.commission.toString(), payment: o.subOrders[0]!.payment, fulfillment: o.subOrders[0]!.fulfillment, shipping: o.subOrders[0]!.shipping, count: o.subOrders.length };
});

export const sellerStatus: StatusMap = { active: { label: "فعال", tone: "success" }, pending: { label: "در انتظار تأیید", tone: "warning" }, suspended: { label: "تعلیق", tone: "danger" } };
export const depositMap: StatusMap = { yes: { label: "فعال", tone: "info" }, no: { label: "غیرفعال", tone: "neutral" } };
const subLabel: Record<number, string> = { 1: "فعال", 2: "فعال", 3: "منقضی", 4: "—" };
export const sellers = sd.map((s) => ({ id: String(s.id), name: s.name, city: s.city, kind: s.kind === "platform" ? "خود فروشگاه" : "فروشندهٔ مستقل", status: s.status, deposit: s.depositEnabled ? "yes" : "no", commission: s.kind === "platform" ? "بدون کمیسیون (فروش مستقیم)" : s.commissionBp === null ? "پیش‌فرض" : `اختصاصی ${(s.commissionBp / 100).toLocaleString("fa-IR")}٪`, subscription: s.kind === "platform" ? "—" : subLabel[s.id] ?? "—", products: pd.filter((p) => p.sellerId === s.id).length, phone: s.phone }));

export const productStatus: StatusMap = { published: { label: "منتشرشده", tone: "success" }, review: { label: "در انتظار بازبینی", tone: "warning" }, draft: { label: "پیش‌نویس", tone: "neutral" } };
export const adminProducts = pd.map((p) => ({ id: p.slug, title: p.title, sku: p.sku, seller: p.sellerName, category: categoryBySlug(p.categorySlug)?.title ?? "—", price: p.priceRial, stock: p.variants.reduce((a, v) => a + v.stock, 0), status: p.status, seoScore: p.seo.focusKeyword && p.seo.metaDescription ? "good" : p.seo.focusKeyword || p.seo.metaDescription ? "ok" : "bad", date: p.createdAt }));
export const seoScoreMap: StatusMap = { good: { label: "خوب", tone: "success" }, ok: { label: "قابل‌بهبود", tone: "warning" }, bad: { label: "نیازمند کار", tone: "danger" } };

export const auditLog = [
  { id: "a1", at: "2026-11-26T10:20:00Z", actor: "مدیر نمونه", action: "settings.update", target: "platform.timezone", detail: "تأیید منطقهٔ زمانی Asia/Tehran" },
  { id: "a2", at: "2026-11-25T14:02:00Z", actor: "سیستم", action: "reservation.expire", target: "S-1004", detail: "رزرو منقضی و موجودی آزاد شد" },
  { id: "a3", at: "2026-11-24T09:45:00Z", actor: "سیستم", action: "payment.webhook", target: "S-1002", detail: "وب‌هوک تکراری نادیده گرفته شد (ایدمپوتنت)" },
  { id: "a4", at: "2026-11-23T16:30:00Z", actor: "مدیر نمونه", action: "seller.commission_override", target: "هنر چوب شیراز", detail: "نرخ اختصاصی ۰٪ (صفر ≠ نبود نرخ)" },
  { id: "a5", at: "2026-11-22T08:00:00Z", actor: "مدیر نمونه", action: "seller.approve", target: "مبل‌سرای آرمان", detail: "تأیید فروشنده" },
  { id: "a6", at: "2026-11-21T09:00:00Z", actor: "مدیر نمونه", action: "seo.redirect_create", target: "/old-sofa", detail: "ریدایرکت ۳۰۱ به /c/sofa" },
];

export type Setting = { key: string; group: "brand" | "finance" | "payments" | "orders" | "shared"; label: string; type: "text" | "bp" | "json"; state: "undetermined" | "sample" | "confirmed"; value: string; hint: string };
export const settings: Setting[] = [
  { key: "brand.name", group: "brand", label: "نام نهایی برند", type: "text", state: "undetermined", value: "", hint: "تا تعیین نشود، نام آزمایشی «خانه‌آرا» (از NEXT_PUBLIC_BRAND_NAME) نمایش داده می‌شود." },
  { key: "brand.domain", group: "brand", label: "دامنهٔ نهایی", type: "text", state: "undetermined", value: "", hint: "برای canonical و نقشهٔ سایت لازم است." },
  { key: "brand.palette", group: "brand", label: "پالت رنگ نهایی", type: "json", state: "sample", value: "{\"primary\":\"#24483b\"}", hint: "رنگ‌ها از سند پژوهش اولیه گرفته شده؛ تأیید نهایی با مالک." },
  { key: "revenue.commission.default_bp", group: "finance", label: "نرخ پیش‌فرض کمیسیون (نقطه مبنا)", type: "bp", state: "undetermined", value: "", hint: "عدد صحیح ۰ تا ۱۰۰۰۰ (۱۰۰۰ = ۱۰٪). صفر با «نبود نرخ» فرق دارد. نرخ مؤثر روی هر سفارش ثبت می‌شود." },
  { key: "revenue.subscription.plans", group: "finance", label: "پلن‌های اشتراک فروشندگان", type: "json", state: "undetermined", value: "", hint: "مبلغ، دوره و امکانات تعیین نشده است." },
  { key: "payments.deposit.terms", group: "payments", label: "شرایط عددی بیعانه", type: "json", state: "undetermined", value: "", hint: "هر فروشنده بیعانه را روشن/خاموش می‌کند؛ اعمال در سرور." },
  { key: "payments.deposit.balance_due", group: "payments", label: "سررسید مانده بیعانه", type: "json", state: "undetermined", value: "", hint: "قاعدهٔ زمان پرداخت مانده." },
  { key: "policy.returns.versions", group: "orders", label: "متن نسخه‌دار مرجوعی و ضمانت", type: "json", state: "undetermined", value: "", hint: "نیازمند تأیید حقوقی." },
  { key: "platform.timezone", group: "shared", label: "منطقهٔ زمانی گزارش‌ها", type: "text", state: "confirmed", value: "Asia/Tehran", hint: "زمان‌ها در پایگاه داده UTC‌اند؛ این منطقه فقط برای مرز روز/نمایش است." },
];
export const settingState: StatusMap = { undetermined: { label: "تعیین‌نشده", tone: "danger" }, sample: { label: "نمونه", tone: "warning" }, confirmed: { label: "تأییدشده", tone: "success" } };
export const groupLabel: Record<Setting["group"], string> = { brand: "برند", finance: "مالی و درآمد", payments: "پرداخت و بیعانه", orders: "سفارش و سیاست‌ها", shared: "عمومی" };

/** سفارش‌های یک فروشنده: فقط زیرسفارش خودش؛ هیچ داده‌ای از فروشندهٔ دیگر یا مشتری کامل نمی‌آید (جداسازی داده). */
export const sellerOrderRows = (sellerId: number) =>
  orders.flatMap((o) => o.subOrders.filter((s) => s.sellerId === sellerId).map((s) => {
    const x = subTotals(s);
    return { id: o.id, createdAt: o.createdAt, city: o.city, total: x.total.toString(), commission: x.commission.toString(), net: (x.total - x.commission).toString(), payment: s.payment, fulfillment: s.fulfillment, shipping: s.shipping };
  }));
export { posts, pages };

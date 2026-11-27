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

export type SubOrder = { seller: string; sellerId: number; items: { title: string; qty: number; unitRial: string }[]; shippingRial: string; mode: "full" | "deposit"; commissionBp: number; commissionSource: "platform_default" | "seller_override"; payment: keyof typeof paymentStatus; fulfillment: keyof typeof fulfillmentStatus; shipping: keyof typeof shippingStatus };
export type Order = { id: string; createdAt: string; customer: string; city: string; subOrders: SubOrder[]; isSample: true };

const mk = (id: string, createdAt: string, customer: string, city: string, subOrders: SubOrder[]): Order => ({ id, createdAt, customer, city, subOrders, isSample: true });
export const orders: Order[] = [
  mk("S-1001", "2026-11-20T08:30:00Z", "مشتری نمونه ۱", "تهران", [{ seller: "فروشندهٔ نمونه الف", sellerId: 1, items: [{ title: "کاناپه سه‌نفره نمونه", qty: 1, unitRial: "185000000" }], shippingRial: "2000000", mode: "full", commissionBp: 1000, commissionSource: "platform_default", payment: "paid", fulfillment: "preparing", shipping: "not_shipped" }]),
  mk("S-1002", "2026-11-21T11:05:00Z", "مشتری نمونه ۲", "اصفهان", [
    { seller: "فروشندهٔ نمونه ب", sellerId: 2, items: [{ title: "میز ناهارخوری شش‌نفره نمونه", qty: 1, unitRial: "98500000" }], shippingRial: "0", mode: "deposit", commissionBp: 800, commissionSource: "seller_override", payment: "deposit_paid", fulfillment: "new", shipping: "not_shipped" },
    { seller: "فروشندهٔ نمونه الف", sellerId: 1, items: [{ title: "کتابخانهٔ پنج‌طبقه نمونه", qty: 2, unitRial: "42000005" }], shippingRial: "1500000", mode: "full", commissionBp: 1000, commissionSource: "platform_default", payment: "paid", fulfillment: "ready", shipping: "not_shipped" }]),
  mk("S-1003", "2026-11-22T15:45:00Z", "مشتری نمونه ۳", "شیراز", [{ seller: "فروشندهٔ نمونه ج", sellerId: 3, items: [{ title: "تخت‌خواب دونفره نمونه", qty: 1, unitRial: "120000000" }], shippingRial: "3000000", mode: "full", commissionBp: 0, commissionSource: "seller_override", payment: "paid", fulfillment: "completed", shipping: "delivered" }]),
  mk("S-1004", "2026-11-23T09:10:00Z", "مشتری نمونه ۴", "تهران", [{ seller: "فروشندهٔ نمونه الف", sellerId: 1, items: [{ title: "کاناپه سه‌نفره نمونه", qty: 1, unitRial: "189000000" }], shippingRial: "2000000", mode: "full", commissionBp: 1000, commissionSource: "platform_default", payment: "awaiting", fulfillment: "new", shipping: "not_shipped" }]),
  mk("S-1005", "2026-11-23T18:20:00Z", "مشتری نمونه ۵", "مشهد", [{ seller: "فروشندهٔ نمونه ب", sellerId: 2, items: [{ title: "میز ناهارخوری شش‌نفره نمونه", qty: 1, unitRial: "98500000" }], shippingRial: "2500000", mode: "full", commissionBp: 800, commissionSource: "seller_override", payment: "paid", fulfillment: "completed", shipping: "in_transit" }]),
  mk("S-1006", "2026-11-24T07:00:00Z", "مشتری نمونه ۶", "تبریز", [{ seller: "فروشندهٔ نمونه ج", sellerId: 3, items: [{ title: "تخت‌خواب دونفره نمونه", qty: 1, unitRial: "120000000" }], shippingRial: "3000000", mode: "full", commissionBp: 0, commissionSource: "seller_override", payment: "failed", fulfillment: "cancelled", shipping: "not_shipped" }]),
  mk("S-1007", "2026-11-25T12:40:00Z", "مشتری نمونه ۷", "تهران", [{ seller: "فروشندهٔ نمونه الف", sellerId: 1, items: [{ title: "کتابخانهٔ پنج‌طبقه نمونه", qty: 1, unitRial: "42000005" }], shippingRial: "1500000", mode: "full", commissionBp: 1000, commissionSource: "platform_default", payment: "paid", fulfillment: "new", shipping: "not_shipped" }]),
  mk("S-1008", "2026-11-26T10:15:00Z", "مشتری نمونه ۸", "کرج", [{ seller: "فروشندهٔ نمونه ب", sellerId: 2, items: [{ title: "میز ناهارخوری شش‌نفره نمونه", qty: 2, unitRial: "98500000" }], shippingRial: "2500000", mode: "deposit", commissionBp: 800, commissionSource: "seller_override", payment: "awaiting", fulfillment: "new", shipping: "not_shipped" }]),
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
  // وضعیت‌های سه‌گانه جدا نگه داشته می‌شوند؛ برای ستون، «بدترین/اولین» زیرسفارش نمایش داده می‌شود.
  return { id: o.id, createdAt: o.createdAt, customer: o.customer, city: o.city, sellers: [...new Set(o.subOrders.map((s) => s.seller))].join("، "), total: t.total.toString(), commission: t.commission.toString(), payment: o.subOrders[0]!.payment, fulfillment: o.subOrders[0]!.fulfillment, shipping: o.subOrders[0]!.shipping, count: o.subOrders.length };
});

export const sellers = [
  { id: "1", name: "فروشندهٔ نمونه الف", city: "تهران", status: "active", deposit: "no", commission: "پیش‌فرض", subscription: "فعال", products: 2 },
  { id: "2", name: "فروشندهٔ نمونه ب", city: "اصفهان", status: "active", deposit: "yes", commission: "اختصاصی ۸٪", subscription: "فعال", products: 1 },
  { id: "3", name: "فروشندهٔ نمونه ج", city: "شیراز", status: "active", deposit: "no", commission: "اختصاصی ۰٪", subscription: "منقضی", products: 1 },
  { id: "4", name: "فروشندهٔ نمونه د", city: "مشهد", status: "pending", deposit: "no", commission: "پیش‌فرض", subscription: "—", products: 0 },
];
export const sellerStatus: StatusMap = { active: { label: "فعال", tone: "success" }, pending: { label: "در انتظار تأیید", tone: "warning" }, suspended: { label: "تعلیق", tone: "danger" } };
export const depositMap: StatusMap = { yes: { label: "فعال", tone: "info" }, no: { label: "غیرفعال", tone: "neutral" } };

export const adminProducts = [
  { id: "sample-sofa-1", title: "کاناپه سه‌نفره نمونه", seller: "فروشندهٔ نمونه الف", category: "مبل و کاناپه", price: "185000000", stock: 7, status: "published" },
  { id: "sample-table-1", title: "میز ناهارخوری شش‌نفره نمونه", seller: "فروشندهٔ نمونه ب", category: "میز", price: "98500000", stock: 5, status: "published" },
  { id: "sample-shelf-1", title: "کتابخانهٔ پنج‌طبقه نمونه", seller: "فروشندهٔ نمونه الف", category: "کتابخانه و قفسه", price: "42000005", stock: 9, status: "published" },
  { id: "sample-bed-1", title: "تخت‌خواب دونفره نمونه", seller: "فروشندهٔ نمونه ج", category: "تخت‌خواب", price: "120000000", stock: 3, status: "review" },
  { id: "sample-draft-1", title: "پیش‌نویس: میز تحریر نمونه", seller: "فروشندهٔ نمونه ب", category: "میز", price: "36000000", stock: 0, status: "draft" },
];
export const productStatus: StatusMap = { published: { label: "منتشرشده", tone: "success" }, review: { label: "در انتظار بازبینی", tone: "warning" }, draft: { label: "پیش‌نویس", tone: "neutral" } };

export const auditLog = [
  { id: "a1", at: "2026-11-26T10:20:00Z", actor: "مدیر نمونه", action: "settings.update", target: "platform.timezone", detail: "تأیید منطقهٔ زمانی Asia/Tehran" },
  { id: "a2", at: "2026-11-25T14:02:00Z", actor: "سیستم", action: "reservation.expire", target: "S-1004", detail: "رزرو منقضی و موجودی آزاد شد" },
  { id: "a3", at: "2026-11-24T09:45:00Z", actor: "سیستم", action: "payment.webhook", target: "S-1002", detail: "وب‌هوک تکراری نادیده گرفته شد (ایدمپوتنت)" },
  { id: "a4", at: "2026-11-23T16:30:00Z", actor: "مدیر نمونه", action: "seller.commission_override", target: "فروشندهٔ نمونه ج", detail: "نرخ اختصاصی ۰٪ (صفر ≠ نبود نرخ)" },
  { id: "a5", at: "2026-11-22T08:00:00Z", actor: "مدیر نمونه", action: "seller.approve", target: "فروشندهٔ نمونه ب", detail: "تأیید فروشنده" },
];

export type Setting = { key: string; group: "brand" | "finance" | "payments" | "orders" | "shared"; label: string; type: "text" | "bp" | "json"; state: "undetermined" | "sample" | "confirmed"; value: string; hint: string };
export const settings: Setting[] = [
  { key: "brand.name", group: "brand", label: "نام نهایی برند", type: "text", state: "undetermined", value: "", hint: "تا تعیین نشود، نام موقت Homee نمایش داده می‌شود." },
  { key: "brand.domain", group: "brand", label: "دامنهٔ نهایی", type: "text", state: "undetermined", value: "", hint: "برای canonical و نقشهٔ سایت لازم است." },
  { key: "brand.palette", group: "brand", label: "پالت رنگ نهایی", type: "json", state: "sample", value: "{\"primary\":\"نمونه\"}", hint: "فعلاً توکن‌های نمونه‌اند." },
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

/* داده‌های نمونهٔ بخش‌های وردپرسی پنل (مشتری، کوپن، نظر، رسانه، منو، کاربر، ریدایرکت، ماژول…). واقعی نیستند. */
import { products, posts, pages, coupons as cp, categories, sellers } from "./sample-data";
import { orders, subTotals, type StatusMap } from "./admin-data";

export const customers = (() => {
  const m = new Map<string, { id: string; name: string; city: string; orders: number; spentRial: bigint; last: string }>();
  for (const o of orders) {
    const c = m.get(o.customer) ?? { id: `C-${m.size + 1}`, name: o.customer, city: o.city, orders: 0, spentRial: 0n, last: o.createdAt };
    c.orders += 1; c.last = o.createdAt;
    for (const s of o.subOrders) if (s.payment === "paid" || s.payment === "deposit_paid") c.spentRial += subTotals(s).payNow;
    m.set(o.customer, c);
  }
  return [...m.values()].map((c) => ({ ...c, spent: c.spentRial.toString(), spentRial: undefined }));
})();

export const couponRows = cp.map((c) => ({ id: c.code, code: c.code, type: c.type === "percent" ? "درصدی" : c.type === "shipping" ? "ارسال رایگان" : "مبلغ ثابت", value: c.type === "percent" ? `${c.value}٪` : c.type === "fixed" ? `${c.value}` : "—", min: c.minRial, uses: c.uses, limit: c.limit, expires: c.expires, status: c.status }));
export const couponStatus: StatusMap = { active: { label: "فعال", tone: "success" }, expired: { label: "منقضی", tone: "neutral" } };

export const commentStatus: StatusMap = { approved: { label: "تأییدشده", tone: "success" }, pending: { label: "در انتظار", tone: "warning" }, spam: { label: "هرزنامه", tone: "danger" } };
export const comments = [
  ...products.flatMap((p) => p.reviews.map((r) => ({ id: `${p.slug}:${r.id}`, author: r.author, text: r.text, target: p.title, rating: r.rating, date: r.date, status: r.status, verified: r.verified ? "خریدار" : "—" }))),
  { id: "post:1", author: "بازدیدکنندهٔ نمونه", text: "مطلب مفیدی بود، ممنون.", target: posts[0]!.title, rating: 0, date: "2026-11-18", status: "approved", verified: "—" },
  { id: "post:2", author: "ربات", text: "خرید ارزان به سایت ما سر بزنید http://example.invalid", target: posts[1]!.title, rating: 0, date: "2026-11-19", status: "spam", verified: "—" },
];

export const media = [
  ...products.flatMap((p) => p.images.map((i, k) => ({ id: `${p.slug}-${k + 1}`, file: `${p.slug}-${k + 1}.svg`, src: i.src, alt: i.alt, attached: p.title, type: "تصویر SVG نمونه" }))),
  ...posts.map((p, i) => ({ id: `blog-${i + 1}`, file: `blog-${i + 1}.svg`, src: p.image, alt: p.title, attached: p.title, type: "تصویر SVG نمونه" })),
  { id: "hero", file: "hero.svg", src: "/sample/hero.svg", alt: "تصویر هیرو صفحهٔ اصلی", attached: "صفحهٔ اصلی", type: "تصویر SVG نمونه" },
];

export const menuTree = [
  { id: "m1", title: "مبلمان", url: "/c/furniture", children: [{ id: "m1a", title: "کاناپه و مبل راحتی", url: "/c/sofa" }, { id: "m1b", title: "صندلی", url: "/c/chair" }] },
  { id: "m2", title: "میز", url: "/c/table", children: [{ id: "m2a", title: "میز ناهارخوری", url: "/c/dining-table" }, { id: "m2b", title: "میز تحریر و کار", url: "/c/desk" }] },
  { id: "m3", title: "کتابخانه و قفسه", url: "/c/shelf", children: [] },
  { id: "m4", title: "تخت‌خواب", url: "/c/bed", children: [] },
  { id: "m5", title: "لوازم چوبی", url: "/c/wood", children: [] },
  { id: "m6", title: "مجله", url: "/blog", children: [] },
];
export const footerMenu = [{ title: "دربارهٔ ما", url: "/about" }, { title: "تماس با ما", url: "/contact" }, { title: "ارسال", url: "/shipping" }, { title: "مرجوعی", url: "/returns" }, { title: "پرسش‌های پرتکرار", url: "/faq" }];

export const roles: { key: string; label: string; caps: string }[] = [
  { key: "admin", label: "مدیر کل", caps: "همهٔ بخش‌ها، از جمله تنظیمات مالی و ممیزی" },
  { key: "shop_manager", label: "مدیر فروشگاه", caps: "محصولات، سفارش‌ها، مشتریان، کوپن؛ بدون تنظیمات مالی" },
  { key: "editor", label: "ویرایشگر محتوا", caps: "نوشته‌ها، برگه‌ها، رسانه، سئو" },
  { key: "finance", label: "مالی", caps: "تسویه، دفتر کل، گزارش‌ها؛ بدون ویرایش محتوا" },
  { key: "support", label: "پشتیبانی", caps: "سفارش‌ها (فقط‌خواندنی + یادداشت)، نظرات" },
  { key: "seller", label: "فروشنده", caps: "فقط پنل فروشنده و داده‌های خودش" },
];
export const users = [
  { id: "u1", name: "مدیر نمونه", email: "admin@example.invalid", role: "admin", status: "active", last: "2026-11-27" },
  { id: "u2", name: "ویرایشگر نمونه", email: "editor@example.invalid", role: "editor", status: "active", last: "2026-11-26" },
  { id: "u3", name: "مالی نمونه", email: "finance@example.invalid", role: "finance", status: "active", last: "2026-11-25" },
  { id: "u4", name: "پشتیبان نمونه", email: "support@example.invalid", role: "support", status: "active", last: "2026-11-27" },
  ...sellers.filter((s) => s.kind === "third_party").map((s) => ({ id: `us${s.id}`, name: s.name, email: `seller${s.id}@example.invalid`, role: "seller", status: "active", last: "2026-11-24" })),
];
export const userStatus: StatusMap = { active: { label: "فعال", tone: "success" }, disabled: { label: "غیرفعال", tone: "neutral" } };

export const redirects = [
  { id: "r1", from: "/old-sofa", to: "/c/sofa", code: "301", hits: 18, status: "active" },
  { id: "r2", from: "/shop", to: "/c/furniture", code: "301", hits: 7, status: "active" },
  { id: "r3", from: "/sale-2025", to: "/", code: "302", hits: 2, status: "disabled" },
];
export const redirectStatus: StatusMap = { active: { label: "فعال", tone: "success" }, disabled: { label: "غیرفعال", tone: "neutral" } };
export const notFoundLog = [
  { id: "n1", path: "/p/old-product", hits: 12, last: "2026-11-26", ref: "گوگل" },
  { id: "n2", path: "/category/sofa", hits: 9, last: "2026-11-25", ref: "پیوند خارجی" },
  { id: "n3", path: "/wp-login.php", hits: 31, last: "2026-11-27", ref: "—" },
  { id: "n4", path: "/blog/choose-sofa", hits: 4, last: "2026-11-20", ref: "گوگل" },
];

export const moduleStatus: StatusMap = { sandbox: { label: "آزمایشی (sandbox)", tone: "warning" }, tested: { label: "آزمون‌شده", tone: "success" }, untested: { label: "آزمون‌نشده", tone: "danger" }, off: { label: "غیرفعال", tone: "neutral" } };
export const modules = [
  { id: "pay", name: "درگاه پرداخت", detail: "آداپتر sandbox؛ درگاه واقعی هنوز نوشته/آزمون نشده", status: "sandbox" },
  { id: "sms", name: "پیامک", detail: "آداپتر نمونه؛ هیچ پیامک واقعی ارسال نمی‌شود", status: "sandbox" },
  { id: "ship", name: "ارسال و باربری", detail: "نرخ ثابت نمونه؛ API باربری واقعی آزمون‌نشده", status: "untested" },
  { id: "inv", name: "موجودی و رزرو", detail: "تراکنش و قفل همزمانی؛ ۲۵ سناریو روی MariaDB و MySQL", status: "tested" },
  { id: "ledger", name: "دفتر کل و تسویه", detail: "ثبت دوطرفه و ایدمپوتنت؛ آزمون‌شده در spike", status: "tested" },
  { id: "seo", name: "سئو (هم‌ارز یوست)", detail: "قالب‌ها، JSON-LD، نقشهٔ سایت، ریدایرکت؛ بخش ذخیره نمونه است", status: "sandbox" },
  { id: "analytics", name: "تحلیل بازدید", detail: "فعال نشده", status: "off" },
];

export const ledger = [
  { id: "l1", at: "2026-11-22T15:50:00Z", order: "S-1003", account: "فروشنده ← هنر چوب شیراز", debit: "0", credit: "123000000", note: "فروش (کمیسیون ۰٪)" },
  { id: "l2", at: "2026-11-23T18:25:00Z", order: "S-1005", account: "کمیسیون پلتفرم", debit: "0", credit: "0", note: "مبل‌سرای آرمان ← ثبت کمیسیون اختصاصی" },
  { id: "l3", at: "2026-11-21T11:10:00Z", order: "S-1002", account: "بیعانه ← امانی", debit: "0", credit: "30000000", note: "بیعانهٔ آنلاین (نمونه ۳۰٪)" },
];
export const settlements = [
  { id: "t1", seller: "هنر چوب شیراز", period: "۱۴۰۵-۰۸", gross: "123000000", commission: "0", net: "123000000", status: "ready" },
  { id: "t2", seller: "مبل‌سرای آرمان", period: "۱۴۰۵-۰۸", gross: "101000000", commission: "8000000", net: "93000000", status: "draft" },
];
export const settleStatus: StatusMap = { draft: { label: "پیش‌نویس", tone: "neutral" }, ready: { label: "آمادهٔ پرداخت", tone: "info" }, paid: { label: "پرداخت‌شده", tone: "success" } };

export const catRows = categories.map((c) => ({ id: c.slug, name: c.title, slug: c.slug, parent: categories.find((x) => x.slug === c.parent)?.title ?? "—", count: products.filter((p) => p.categorySlug === c.slug).length, description: c.description }));
export const tagRows = (() => { const m = new Map<string, number>(); products.forEach((p) => p.tags.forEach((t) => m.set(t, (m.get(t) ?? 0) + 1))); posts.forEach((p) => p.tags.forEach((t) => m.set(t, (m.get(t) ?? 0) + 1))); return [...m].map(([name, count]) => ({ id: name, name, slug: name.replace(/\s+/g, "-"), count })); })();
export const attributeRows = [
  { id: "color", name: "رنگ", values: "طوسی، کرم، سبز، گردویی…", used: 6, type: "نمونهٔ رنگی" },
  { id: "material", name: "جنس", values: "راش، گردو، بلوط، MDF", used: 10, type: "متن" },
  { id: "size", name: "ابعاد", values: "—", used: 10, type: "عددی (عرض×عمق×ارتفاع)" },
];
export const postRows = posts.map((p) => ({ id: p.slug, title: p.title, author: p.author, category: p.category, date: p.date, status: p.status, seo: p.seo.focusKeyword && p.seo.metaDescription ? "good" : p.seo.focusKeyword || p.seo.metaDescription ? "ok" : "bad" }));
export const pageRows = pages.map((p) => ({ id: p.slug, title: p.title, slug: `/${p.slug}`, date: p.updatedAt, status: p.status, seo: p.seo.focusKeyword && p.seo.metaDescription ? "good" : p.seo.focusKeyword || p.seo.metaDescription ? "ok" : "bad" }));
export const contentStatus: StatusMap = { published: { label: "منتشرشده", tone: "success" }, draft: { label: "پیش‌نویس", tone: "neutral" } };

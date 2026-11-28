import { kitProducts, kitSellers, kitArticles, kitAuthor } from "@/kit/catalog";

/** دادهٔ نمونهٔ پنل = همان کاتالوگ بستهٔ طراحی (web/src/kit/catalog.ts) تا فروشگاه و پنل یک واقعیت را نشان دهند. همه نمونه است. */
export type Variant = { id: string; label: string; color?: string; priceRial: string; stock: number; sku: string };
export type Review = { id: string; author: string; rating: 1 | 2 | 3 | 4 | 5; date: string; text: string; verified: boolean; status: "approved" | "pending" | "spam" };
export type Faq = { q: string; a: string };
export type Seo = { title?: string; metaDescription?: string; focusKeyword?: string; canonical?: string; noindex?: boolean };
export type Seller = {
  id: number; slug: string; name: string; city: string; kind: "third_party" | "platform"; since: string; rating: number;
  about: string; depositEnabled: boolean; commissionBp: number | null; phone: string; status: "active" | "pending";
};
export type Category = { slug: string; title: string; parent: string | null; description: string; image: string };
export type Product = {
  slug: string; sku: string; title: string; categorySlug: string; sellerId: number; sellerName: string; sellerCity: string;
  priceRial: string; compareAtRial?: string; shippingRial: string; delivery: string; madeToOrder: boolean;
  image: string; images: { src: string; alt: string }[]; material: string; dimensions: { w: number; d: number; h: number }; weightKg: number; warrantyMonths: number;
  variants: Variant[]; shortDescription: string; description: string[]; features: string[]; specs: [string, string][]; faq: Faq[];
  reviews: Review[]; tags: string[]; seo: Seo; status: "published" | "review" | "draft"; createdAt: string; isSample: true; installation: string;
};
export type Post = { slug: string; title: string; excerpt: string; body: string[]; category: string; author: string; date: string; image: string; seo: Seo; status: "published" | "draft"; tags: string[] };
export type Page = { slug: string; title: string; body: string[]; seo: Seo; status: "published" | "draft"; updatedAt: string };

const catImage: Record<string, string> = { sofa: "/kit/images/cream-sofa.jpg", table: "/kit/images/oak-dining-set.jpg", storage: "/kit/images/walnut-bookshelf.jpg", bed: "/kit/images/calm-bedroom.jpg" };
const catDesc: Record<string, string> = { sofa: "کاناپه، مبل راحتی و صندلی راحتی با اسکلت چوب گردو و پارچه‌های بافت‌دار.", table: "میز ناهارخوری، جلو مبلی و کنار مبلی از چوب گردو و بلوط.", storage: "کنسول، دراور و کتابخانهٔ چوبی برای نگهداری مرتب.", bed: "تخت دونفره و سرویس خواب با چوب بلوط و پارچهٔ کرم." };
export const categories: Category[] = [...new Map(kitProducts.map((p) => [p.category, p.categoryName])).entries()].map(([slug, title]) => ({ slug, title, parent: null, description: catDesc[slug] ?? "", image: catImage[slug] ?? "/kit/images/living-room-hero.jpg" }));
/** دستهٔ والد در لیست‌های سطح بالا. */
export const topCategories = categories.filter((c) => !c.parent);
export const childrenOf = (slug: string) => categories.filter((c) => c.parent === slug);
export const categoryBySlug = (s: string) => categories.find((c) => c.slug === s);
export const categoryTrail = (s: string): Category[] => { const c = categoryBySlug(s); return c ? [...(c.parent ? categoryTrail(c.parent) : []), c] : []; };
export const categoryTree = (s: string): string[] => [s, ...childrenOf(s).flatMap((c) => categoryTree(c.slug))];

const sellerExtra: Record<string, Partial<Seller> & { about: string }> = {
  arman: { since: "۱۴۰۱", rating: 4.4, commissionBp: 800, phone: "021-00000002", about: "تولید کاناپه، مبل راحتی و تخت با سفارش رنگ و پارچه. (فروشندهٔ نمونه)" },
  choob: { since: "۱۴۰۲", rating: 4.6, commissionBp: 0, phone: "031-00000001", about: "کارگاه ساخت میز، ناهارخوری و کتابخانه از چوب گردو و بلوط. (فروشندهٔ نمونه)" },
  avang: { since: "۱۴۰۳", rating: 4.8, commissionBp: null, phone: "071-00000003", about: "کنسول، دراور و میز کنار مبلی دست‌ساز. (فروشندهٔ نمونه)" },
  khanehara: { since: "۱۴۰۴", rating: 4.7, commissionBp: null, phone: "021-00000004", about: "کالاهای عرضه‌شده مستقیم توسط خود فروشگاه؛ بدون کمیسیون پلتفرم. (نمونه)" },
};
export const sellers: Seller[] = kitSellers.map((s, i) => ({ id: i + 1, slug: s.id, name: s.name, city: s.city, kind: s.id === "khanehara" ? "platform" : "third_party", depositEnabled: s.deposit, status: "active", since: "۱۴۰۲", rating: 4.5, commissionBp: null, phone: "", about: "", ...sellerExtra[s.id] }));
export const sellerById = (id: number) => sellers.find((s) => s.id === id)!;
export const sellerBySlug = (s: string) => sellers.find((x) => x.slug === s);

const swatch = (c: string) => (c.includes("کرم") ? "#d8cbbb" : c.includes("صورتی") ? "#d6b3a3" : c.includes("بلوط") ? "#b78f62" : c.includes("بژ") ? "#c2aa91" : "#78533e");
export const products: Product[] = kitProducts.map((p, i) => {
  const s = sellers.find((x) => x.slug === p.seller)!; const ks = kitSellers.find((x) => x.id === p.seller)!;
  const colors = p.category === "sofa" || p.category === "bed" ? [p.color, "بژ"] : [p.color];
  const alt = p.title;
  return {
    slug: p.id, sku: p.sku, title: p.title, categorySlug: p.category, sellerId: s.id, sellerName: s.name, sellerCity: s.city, priceRial: p.price, shippingRial: ks.shipping,
    delivery: p.ready ? "آماده ارسال" : "ساخت سفارشی", madeToOrder: !p.ready, image: `/kit/images/${p.image}.jpg`,
    images: p.gallery.map((g, k) => ({ src: `/kit/images/${g}.jpg`, alt: `${alt} — نمای ${k + 1}` })),
    material: p.material, dimensions: { w: p.width, d: p.depth, h: p.height }, weightKg: Math.round((p.width * p.depth * p.height) / 3500), warrantyMonths: 12,
    variants: colors.map((c, k) => ({ id: `v${k + 1}`, label: c, color: swatch(c), priceRial: p.price, stock: k === 0 ? p.stock : Math.max(0, p.stock - 2), sku: `${p.sku}-${k + 1}` })),
    shortDescription: `${p.title} با ${p.material}؛ ابعاد و رنگ را کنار شرایط فروشنده بررسی کن.`,
    description: [`${p.title} با ${p.material} ساخته می‌شود و برای فضایی کاربردی، گرم و هماهنگ با سلیقهٔ تو طراحی شده است.`],
    features: [p.ready ? "آمادهٔ ارسال" : "ساخت با انتخاب رنگ و پارچه", `عرض ${p.width} سانتی‌متر`, p.categoryName],
    specs: [["جنس", p.material], ["ابعاد (سانتی‌متر)", `${p.width}×${p.depth}×${p.height}`], ["رنگ نمونه", p.color], ["گروه", p.categoryName]],
    faq: [{ q: "رنگ یا پارچه را می‌شود تغییر داد؟", a: "برای مدل‌های قابل ساخت، گزینه‌های مجاز را هنگام انتخاب ببین؛ درخواست‌های دیگر با فروشنده هماهنگ می‌شود (نمونه)." }],
    reviews: [], tags: [p.categoryName, p.style === "modern" ? "مدرن" : "مینیمال"], seo: { focusKeyword: p.title, metaDescription: `${p.title} — ${p.material}؛ ${p.categoryName} با ارسال هماهنگ‌شده.` },
    status: "published", createdAt: `2026-11-${String(2 + i).padStart(2, "0")}T09:00:00Z`, isSample: true, installation: "نصب و هماهنگی تحویل با فروشنده (نمونه).",
  };
});
export const published = () => products.filter((p) => p.status === "published");
export const bySlug = (s: string) => products.find((p) => p.slug === s);
export const byCategory = (c: string) => { const t = categoryTree(c); return published().filter((p) => t.includes(p.categorySlug)); };
export const bySeller = (id: number) => published().filter((p) => p.sellerId === id);
export const ratingOf = (p: Product) => { const a = p.reviews.filter((r) => r.status === "approved"); return { count: a.length, avg: a.length ? Math.round((a.reduce((n, r) => n + r.rating, 0) / a.length) * 10) / 10 : 0 }; };
export const related = (p: Product, n = 4) => published().filter((x) => x.slug !== p.slug && (x.categorySlug === p.categorySlug || x.sellerId === p.sellerId)).slice(0, n);
export const minPrice = (p: Product) => p.variants.reduce((m, v) => (BigInt(v.priceRial) < m ? BigInt(v.priceRial) : m), BigInt(p.priceRial)).toString();
export const inStock = (p: Product) => p.variants.some((v) => v.stock > 0);

export const posts: Post[] = kitArticles.map((a, i) => ({ slug: a.id, title: a.title, excerpt: a.excerpt, body: [a.excerpt], category: a.categoryName, author: kitAuthor.name, date: `2026-11-${String(5 + i).padStart(2, "0")}`, image: `/kit/images/${a.image}.jpg`, seo: { metaDescription: a.excerpt }, status: "published", tags: [a.categoryName] }));
export const postBySlug = (s: string) => posts.find((p) => p.slug === s);

export const pages: Page[] = [
  { slug: "about", title: "دربارهٔ ما", body: ["این یک فروشگاه آزمایشی لوازم خانه است که محصولات خود و چند فروشندهٔ دیگر را عرضه می‌کند.", "همهٔ اطلاعات این سایت نمونه است و واقعی نیست."], seo: { focusKeyword: "دربارهٔ ما" }, status: "published", updatedAt: "2026-11-01" },
  { slug: "contact", title: "تماس با ما", body: ["پاسخ‌گویی روزهای کاری ۹ تا ۱۷. (اطلاعات نمونه)", "تلفن: ۰۲۱-۰۰۰۰۰۰۰۰ · ایمیل: info@example.test"], seo: {}, status: "published", updatedAt: "2026-11-01" },
  { slug: "faq", title: "پرسش‌های پرتکرار", body: ["ارسال چقدر طول می‌کشد؟ بسته به کالا ۴ تا ۱۴ روز کاری.", "پرداخت چگونه است؟ پرداخت آنلاین کامل یا بیعانهٔ آنلاین (برای فروشندگانی که فعال کرده‌اند). در این نمونه درگاه واقعی وصل نیست."], seo: {}, status: "published", updatedAt: "2026-11-01" },
  { slug: "shipping", title: "شیوهٔ ارسال", body: ["ارسال کالاهای حجیم با باربری و با هماهنگی انجام می‌شود.", "هزینهٔ ارسال هر فروشنده در سبد جداگانه نمایش داده می‌شود."], seo: {}, status: "published", updatedAt: "2026-11-01" },
  { slug: "returns", title: "شرایط مرجوعی و ضمانت", body: ["متن حقوقی این صفحه نمونه است و باید پیش از انتشار توسط مشاور حقوقی تأیید شود.", "مرجوعی پیش از ارسال ممکن نیست؛ پس از ارسال مطابق شرایط هر کالا بررسی می‌شود."], seo: {}, status: "published", updatedAt: "2026-11-01" },
  { slug: "privacy", title: "حریم خصوصی", body: ["متن نمونه؛ نیازمند تأیید حقوقی پیش از انتشار."], seo: { noindex: false }, status: "published", updatedAt: "2026-11-01" },
  { slug: "terms", title: "قوانین و مقررات", body: ["متن نمونه؛ نیازمند تأیید حقوقی پیش از انتشار."], seo: {}, status: "draft", updatedAt: "2026-11-01" },
];
export const pageBySlug = (s: string) => pages.find((p) => p.slug === s);

export const coupons = [
  { code: "TEST10", type: "percent", value: 10, minRial: "50000000", uses: 4, limit: 100, expires: "2026-12-30", status: "active" },
  { code: "FREESHIP", type: "shipping", value: 0, minRial: "100000000", uses: 1, limit: 50, expires: "2026-12-15", status: "active" },
  { code: "OLD2025", type: "fixed", value: 5000000, minRial: "0", uses: 12, limit: 12, expires: "2025-12-31", status: "expired" },
];

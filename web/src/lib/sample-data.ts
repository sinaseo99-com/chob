/* داده‌های نمونهٔ آزمایشی — واقعی نیستند و نباید به‌عنوان واقعی نمایش داده شوند (isSample در همه‌جا). */
export type Variant = { id: string; label: string; color?: string; priceRial: string; stock: number };
export type Product = {
  slug: string; title: string; categorySlug: string; sellerName: string; sellerCity: string;
  priceRial: string; delivery: string; image: string; images: { src: string; alt: string }[];
  material: string; dimensions: { w: number; d: number; h: number }; warrantyMonths: number;
  variants: Variant[]; description: string; isSample: true;
};
export const categories = [
  { slug: "sofa", title: "مبل و کاناپه" }, { slug: "table", title: "میز" },
  { slug: "shelf", title: "کتابخانه و قفسه" }, { slug: "bed", title: "تخت‌خواب" },
] as const;
const img = (k: string) => `/sample/${k}.svg`;
export const products: Product[] = [
  { slug: "sample-sofa-1", title: "کاناپه سه‌نفره نمونه", categorySlug: "sofa", sellerName: "فروشندهٔ نمونه الف", sellerCity: "تهران",
    priceRial: "185000000", delivery: "ارسال تا ۷ روز کاری", image: img("sofa"),
    images: [{ src: img("sofa"), alt: "نمای روبه‌رو" }, { src: img("table"), alt: "نمای جانبی" }, { src: img("shelf"), alt: "جزئیات پارچه" }],
    material: "چوب راش و پارچهٔ نمونه", dimensions: { w: 210, d: 90, h: 85 }, warrantyMonths: 12,
    variants: [{ id: "v1", label: "طوسی", color: "#8a8f98", priceRial: "185000000", stock: 5 }, { id: "v2", label: "کرم", color: "#e8dcc2", priceRial: "189000000", stock: 2 }, { id: "v3", label: "سبز", color: "#4a6b3a", priceRial: "192000000", stock: 0 }],
    description: "توضیح نمونه برای بررسی چیدمان صفحه. متن واقعی نیست.", isSample: true },
  { slug: "sample-table-1", title: "میز ناهارخوری شش‌نفره نمونه", categorySlug: "table", sellerName: "فروشندهٔ نمونه ب", sellerCity: "اصفهان",
    priceRial: "98500000", delivery: "ارسال تا ۱۰ روز کاری", image: img("table"),
    images: [{ src: img("table"), alt: "نمای کلی" }, { src: img("sofa"), alt: "پایه‌ها" }],
    material: "چوب گردو", dimensions: { w: 180, d: 90, h: 75 }, warrantyMonths: 24,
    variants: [{ id: "v1", label: "گردو", color: "#6b4a2b", priceRial: "98500000", stock: 4 }, { id: "v2", label: "روشن", color: "#c9a878", priceRial: "98500000", stock: 1 }],
    description: "توضیح نمونه.", isSample: true },
  { slug: "sample-shelf-1", title: "کتابخانهٔ پنج‌طبقه نمونه", categorySlug: "shelf", sellerName: "فروشندهٔ نمونه الف", sellerCity: "تهران",
    priceRial: "42000005", delivery: "ارسال تا ۵ روز کاری", image: img("shelf"),
    images: [{ src: img("shelf"), alt: "نمای کلی" }],
    material: "ام‌دی‌اف روکش‌دار", dimensions: { w: 80, d: 30, h: 180 }, warrantyMonths: 6,
    variants: [{ id: "v1", label: "سفید", color: "#f2f2f2", priceRial: "42000005", stock: 9 }],
    description: "توضیح نمونه. قیمت عمداً بخش‌پذیر به ۱۰ نیست تا نمایش ریال بررسی شود.", isSample: true },
  { slug: "sample-bed-1", title: "تخت‌خواب دونفره نمونه", categorySlug: "bed", sellerName: "فروشندهٔ نمونه ج", sellerCity: "شیراز",
    priceRial: "120000000", delivery: "ارسال تا ۱۴ روز کاری (ساخت سفارشی)", image: img("bed"),
    images: [{ src: img("bed"), alt: "نمای کلی" }],
    material: "چوب بلوط", dimensions: { w: 200, d: 160, h: 100 }, warrantyMonths: 18,
    variants: [{ id: "v1", label: "بلوط", color: "#a47c48", priceRial: "120000000", stock: 3 }],
    description: "توضیح نمونه.", isSample: true },
];
export const bySlug = (s: string) => products.find((p) => p.slug === s);
export const byCategory = (c: string) => products.filter((p) => p.categorySlug === c);
export const sellerOrders = [
  { id: "SAMPLE-1001", status: "در انتظار ارسال", total: "185000000" },
  { id: "SAMPLE-1002", status: "ارسال‌شده", total: "98500000" },
];

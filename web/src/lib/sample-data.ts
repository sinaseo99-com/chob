/* داده‌های نمونهٔ آزمایشی — واقعی نیستند. فروشگاه و پنل هر دو از همین منبع می‌خوانند. مبلغ‌ها: رشتهٔ ریال صحیح. */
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

export const categories: Category[] = [
  { slug: "furniture", title: "مبلمان", parent: null, description: "کاناپه، مبل راحتی و صندلی برای اتاق نشیمن و پذیرایی.", image: "/sample/cat-sofa.svg" },
  { slug: "sofa", title: "کاناپه و مبل راحتی", parent: "furniture", description: "کاناپه‌های دونفره و سه‌نفره و مبل‌های راحتی با چوب راش و پارچهٔ مقاوم.", image: "/sample/cat-sofa.svg" },
  { slug: "chair", title: "صندلی", parent: "furniture", description: "صندلی چوبی برای ناهارخوری و کار.", image: "/sample/cat-wood.svg" },
  { slug: "table", title: "میز", parent: null, description: "میز ناهارخوری، جلومبلی و تحریر از چوب طبیعی.", image: "/sample/cat-table.svg" },
  { slug: "dining-table", title: "میز ناهارخوری", parent: "table", description: "میز ناهارخوری چهار تا هشت‌نفره.", image: "/sample/cat-table.svg" },
  { slug: "desk", title: "میز تحریر و کار", parent: "table", description: "میز کار و مطالعه با کشو و فضای کابل.", image: "/sample/cat-table.svg" },
  { slug: "shelf", title: "کتابخانه و قفسه", parent: null, description: "کتابخانه و قفسهٔ دیواری و ایستاده.", image: "/sample/cat-shelf.svg" },
  { slug: "bed", title: "تخت‌خواب و سرویس خواب", parent: null, description: "تخت‌خواب چوبی یک‌ونیم‌نفره و دونفره.", image: "/sample/cat-bed.svg" },
  { slug: "wood", title: "لوازم چوبی", parent: null, description: "لوازم آشپزخانه و دکوری چوبی دست‌ساز.", image: "/sample/cat-wood.svg" },
  { slug: "decor", title: "دکوری", parent: "wood", description: "آینه، قاب و دکور چوبی.", image: "/sample/cat-decor.svg" },
];
/** دستهٔ والد در لیست‌های سطح بالا. */
export const topCategories = categories.filter((c) => !c.parent);
export const childrenOf = (slug: string) => categories.filter((c) => c.parent === slug);
export const categoryBySlug = (s: string) => categories.find((c) => c.slug === s);
export const categoryTrail = (s: string): Category[] => { const c = categoryBySlug(s); return c ? [...(c.parent ? categoryTrail(c.parent) : []), c] : []; };
/** دستهٔ و همهٔ زیردسته‌ها (برای فهرست کالا). */
export const categoryTree = (s: string): string[] => [s, ...childrenOf(s).flatMap((c) => categoryTree(c.slug))];

export const sellers: Seller[] = [
  { id: 1, slug: "karghah-choob-negar", name: "کارگاه چوب‌نگار", city: "اصفهان", kind: "third_party", since: "۱۴۰۲", rating: 4.6, about: "کارگاه خانوادگی ساخت میز و صندلی چوبی با چوب گردو و راش. (فروشندهٔ نمونه)", depositEnabled: false, commissionBp: null, phone: "031-00000001", status: "active" },
  { id: 2, slug: "mobl-sara-arman", name: "مبل‌سرای آرمان", city: "تهران", kind: "third_party", since: "۱۴۰۱", rating: 4.4, about: "تولید کاناپه و مبل راحتی با سفارش رنگ و ابعاد. (فروشندهٔ نمونه)", depositEnabled: true, commissionBp: 800, phone: "021-00000002", status: "active" },
  { id: 3, slug: "honar-choob-shiraz", name: "هنر چوب شیراز", city: "شیراز", kind: "third_party", since: "۱۴۰۳", rating: 4.8, about: "ساخت تخت و میز جلومبلی و لوازم چوبی دست‌ساز. (فروشندهٔ نمونه)", depositEnabled: false, commissionBp: 0, phone: "071-00000003", status: "active" },
  { id: 4, slug: "khane-ara", name: "فروشگاه خودمان", city: "تهران", kind: "platform", since: "۱۴۰۴", rating: 4.7, about: "کالاهای عرضه‌شده مستقیم توسط خود فروشگاه؛ بدون کمیسیون پلتفرم. (نمونه)", depositEnabled: false, commissionBp: null, phone: "021-00000004", status: "active" },
];
export const sellerById = (id: number) => sellers.find((s) => s.id === id)!;
export const sellerBySlug = (s: string) => sellers.find((x) => x.slug === s);

const img = (slug: string, i: number) => `/sample/${slug}-${i}.svg`;
const imgs = (slug: string, t: string) => [{ src: img(slug, 1), alt: `${t} — نمای روبه‌رو` }, { src: img(slug, 2), alt: `${t} — رنگ دیگر` }, { src: img(slug, 3), alt: `${t} — جزئیات` }];
const rev = (id: string, author: string, rating: Review["rating"], date: string, text: string, verified = true, status: Review["status"] = "approved"): Review => ({ id, author, rating, date, text, verified, status });
const faqs = (...p: [string, string][]): Faq[] => p.map(([q, a]) => ({ q, a }));
type Raw = Omit<Product, "image" | "images" | "sellerName" | "sellerCity" | "isSample" | "status" | "createdAt" | "sku" | "tags" | "seo" | "installation"> & Partial<Pick<Product, "status" | "tags" | "seo" | "installation">> & { n: number; alt: string };
const mk = (r: Raw): Product => {
  const s = sellerById(r.sellerId); const { n, alt, ...rest } = r;
  return { status: "published", tags: [], seo: {}, installation: "نصب در محل در تهران با هماهنگی (نمونه).", ...rest, sku: `HA-${1000 + n}`, image: img(r.slug, 1), images: imgs(r.slug, alt), sellerName: s.name, sellerCity: s.city, isSample: true, createdAt: `2026-1${n % 2}-${String(10 + n).padStart(2, "0")}T09:00:00Z` };
};
const colors = (base: string, rows: [string, string, number, string?][]): Variant[] => rows.map(([label, color, stock, price], i) => ({ id: `v${i + 1}`, label, color, priceRial: price ?? base, stock, sku: "" }));

export const products: Product[] = [
  mk({ n: 1, alt: "کاناپه سه‌نفره نیکان", slug: "kanapeh-seh-nafareh-nikan", title: "کاناپه سه‌نفره نیکان", categorySlug: "sofa", sellerId: 2, priceRial: "185000000", compareAtRial: "205000000", shippingRial: "2000000", delivery: "ارسال تا ۷ روز کاری", madeToOrder: false,
    material: "چوب راش و پارچهٔ ضدلک", dimensions: { w: 210, d: 90, h: 85 }, weightKg: 62, warrantyMonths: 12,
    variants: colors("185000000", [["طوسی", "#8a8f98", 5], ["کرم", "#e8dcc2", 2, "189000000"], ["سبز", "#4a6b3a", 0, "192000000"]]),
    shortDescription: "کاناپهٔ سه‌نفره با اسکلت چوب راش و پارچهٔ ضدلک؛ مناسب اتاق نشیمن.", description: ["کاناپهٔ نیکان با اسکلت چوب راش خشک‌شده و فوم با دانسیتهٔ بالا ساخته می‌شود و پس از سال‌ها استفاده هم فرم خود را حفظ می‌کند.", "پارچهٔ ضدلک و قابل‌شست‌وشو دارد و در سه رنگ عرضه می‌شود. ابعاد برای اتاق نشیمن متوسط مناسب است."], features: ["اسکلت چوب راش", "پارچهٔ ضدلک", "پایه‌های چوبی قابل‌جداشدن"],
    specs: [["جنس", "چوب راش و پارچه"], ["ابعاد (سانتی‌متر)", "۲۱۰×۹۰×۸۵"], ["وزن", "۶۲ کیلوگرم"], ["گارانتی", "۱۲ ماه"]], faq: faqs(["پارچه را می‌شود عوض کرد؟", "بله، تا ۱۴ روز پس از ثبت سفارش امکان تغییر پارچه وجود دارد (نمونه)."], ["نصب می‌خواهد؟", "کاناپه مونتاژشده ارسال می‌شود؛ فقط پایه‌ها نصب می‌شود."]),
    reviews: [rev("r1", "کاربر نمونه ۱", 5, "2026-11-10", "راحت و محکم؛ رنگ مطابق عکس بود."), rev("r2", "کاربر نمونه ۲", 4, "2026-11-14", "کیفیت خوب، ارسال کمی دیر شد."), rev("r3", "کاربر نمونه ۳", 3, "2026-11-20", "نظر آزمایشی در انتظار تأیید.", false, "pending")],
    tags: ["کاناپه", "مبل راحتی"], seo: { focusKeyword: "کاناپه سه‌نفره", metaDescription: "کاناپهٔ سه‌نفره نیکان با اسکلت چوب راش و پارچهٔ ضدلک؛ ارسال به سراسر کشور." } }),
  mk({ n: 2, alt: "مبل راحتی تک‌نفره آریو", slug: "mobl-rahati-yek-nafareh-ario", title: "مبل راحتی تک‌نفره آریو", categorySlug: "sofa", sellerId: 2, priceRial: "62000000", shippingRial: "1200000", delivery: "ارسال تا ۵ روز کاری", madeToOrder: false,
    material: "چوب راش، پارچهٔ مخمل", dimensions: { w: 80, d: 85, h: 90 }, weightKg: 22, warrantyMonths: 12,
    variants: colors("62000000", [["مسی", "#a66a3f", 6], ["سبز", "#2f5c4b", 3]]),
    shortDescription: "مبل راحتی تک‌نفره با پارچهٔ مخمل و پایه‌های چوبی.", description: ["مبل تک‌نفرهٔ آریو برای گوشهٔ مطالعه یا کنار پنجره طراحی شده است.", "پشتی به‌اندازهٔ کافی بلند است و نشیمن فوم با دانسیتهٔ بالا دارد."], features: ["مخمل ضدخش", "پایهٔ چوبی"],
    specs: [["جنس", "چوب راش و مخمل"], ["ابعاد (سانتی‌متر)", "۸۰×۸۵×۹۰"], ["گارانتی", "۱۲ ماه"]], faq: faqs(["با کاناپه هم‌سریال می‌شود؟", "رنگ‌ها هماهنگ‌اند؛ سفارش ست جداگانه ثبت می‌شود."]),
    reviews: [rev("r4", "کاربر نمونه ۴", 5, "2026-11-12", "ظاهر عالی و نشیمن راحت.")], tags: ["مبل راحتی"], seo: { focusKeyword: "مبل راحتی تک‌نفره" } }),
  mk({ n: 3, alt: "میز ناهارخوری شش‌نفره گردو", slug: "miz-nahar-khori-shesh-nafareh-gerdu", title: "میز ناهارخوری شش‌نفره گردو", categorySlug: "dining-table", sellerId: 1, priceRial: "98500000", shippingRial: "0", delivery: "ارسال تا ۱۰ روز کاری", madeToOrder: false,
    material: "چوب گردو، پوشش روغن طبیعی", dimensions: { w: 180, d: 90, h: 75 }, weightKg: 58, warrantyMonths: 24,
    variants: colors("98500000", [["گردو تیره", "#6b4a2b", 4], ["روشن", "#c9a878", 1]]),
    shortDescription: "میز ناهارخوری شش‌نفره از چوب گردو با پوشش روغنی.", description: ["صفحهٔ میز از چوب گردوی یکپارچه است و با روغن طبیعی پوشش می‌شود، پس خش‌های سطحی را می‌شود ساده ترمیم کرد.", "پایه‌ها با اتصال نر و ماده بدون پیچ‌های ظاهری ساخته شده‌اند."], features: ["چوب گردو", "پوشش روغن طبیعی", "اتصال بدون پیچ ظاهری"],
    specs: [["جنس", "چوب گردو"], ["ابعاد (سانتی‌متر)", "۱۸۰×۹۰×۷۵"], ["وزن", "۵۸ کیلوگرم"], ["گارانتی", "۲۴ ماه"]], faq: faqs(["روی میز لیوان داغ بگذارم؟", "زیرلیوانی توصیه می‌شود؛ پوشش روغنی در برابر حرارت مستقیم محدودیت دارد."]),
    reviews: [rev("r5", "کاربر نمونه ۵", 5, "2026-11-08", "چوب بسیار باکیفیت، شبیه عکس."), rev("r6", "کاربر نمونه ۶", 5, "2026-11-18", "بسته‌بندی عالی و نصب آسان.")], tags: ["میز ناهارخوری", "گردو"], seo: { focusKeyword: "میز ناهارخوری گردو" } }),
  mk({ n: 4, alt: "میز جلومبلی گرد بلوط", slug: "miz-jolo-mobli-gerd-baloot", title: "میز جلومبلی گرد بلوط", categorySlug: "table", sellerId: 3, priceRial: "18400000", shippingRial: "900000", delivery: "ارسال تا ۶ روز کاری", madeToOrder: false,
    material: "چوب بلوط", dimensions: { w: 80, d: 80, h: 45 }, weightKg: 12, warrantyMonths: 12,
    variants: colors("18400000", [["بلوط", "#c9a878", 7], ["قهوه‌ای", "#7a5230", 3]]),
    shortDescription: "میز جلومبلی گرد با پایه‌های مایل.", description: ["میز گرد برای فضاهای کوچک و رفت‌وآمد راحت مناسب است."], features: ["لبه‌های گرد", "پایه‌های مایل"],
    specs: [["قطر", "۸۰ سانتی‌متر"], ["ارتفاع", "۴۵ سانتی‌متر"]], faq: faqs(["برای مبل‌های بلند مناسب است؟", "ارتفاع ۴۵ برای اغلب کاناپه‌ها مناسب است."]), reviews: [rev("r7", "کاربر نمونه ۷", 4, "2026-11-16", "سبک و زیبا.")], tags: ["میز جلومبلی"], seo: {} }),
  mk({ n: 5, alt: "میز تحریر کتابخانه‌ای", slug: "miz-tahrir-ketabkhaneh-ee", title: "میز تحریر کتابخانه‌ای", categorySlug: "desk", sellerId: 1, priceRial: "36000000", shippingRial: "1500000", delivery: "ارسال تا ۸ روز کاری", madeToOrder: false,
    material: "چوب راش و ام‌دی‌اف روکش‌دار", dimensions: { w: 140, d: 60, h: 76 }, weightKg: 34, warrantyMonths: 12,
    variants: colors("36000000", [["راش", "#c9a878", 3], ["سبز", "#2f5c4b", 2]]),
    shortDescription: "میز تحریر با کشو و طبقهٔ کتاب.", description: ["میز تحریر با دو کشو و محل عبور کابل برای کار و مطالعه."], features: ["دو کشو", "عبور کابل"],
    specs: [["ابعاد", "۱۴۰×۶۰×۷۶"]], faq: [], reviews: [], tags: ["میز کار"], seo: {}, status: "review" }),
  mk({ n: 6, alt: "کتابخانهٔ پنج‌طبقه ساده", slug: "ketabkhaneh-panj-tabagheh-sade", title: "کتابخانهٔ پنج‌طبقه ساده", categorySlug: "shelf", sellerId: 4, priceRial: "42000005", shippingRial: "1500000", delivery: "ارسال تا ۵ روز کاری", madeToOrder: false,
    material: "ام‌دی‌اف روکش‌دار", dimensions: { w: 80, d: 30, h: 180 }, weightKg: 26, warrantyMonths: 6,
    variants: colors("42000005", [["سفید", "#f2f2f2", 9], ["گردویی", "#7a5230", 4]]),
    shortDescription: "کتابخانهٔ پنج‌طبقهٔ ایستاده (کالای فروشگاه خودمان).", description: ["این کالا را خود فروشگاه عرضه می‌کند و کمیسیون پلتفرم ندارد.", "قیمت عمداً بخش‌پذیر بر ۱۰ نیست تا نمایش ریال بررسی شود."], features: ["پنج طبقه", "نصب آسان"],
    specs: [["ابعاد", "۸۰×۳۰×۱۸۰"], ["گارانتی", "۶ ماه"]], faq: faqs(["به دیوار وصل می‌شود؟", "بله؛ بست دیواری همراه کالا است."]), reviews: [rev("r8", "کاربر نمونه ۸", 5, "2026-11-19", "مرتب و محکم.")], tags: ["کتابخانه"], seo: { focusKeyword: "کتابخانه پنج‌طبقه" } }),
  mk({ n: 7, alt: "تخت‌خواب دونفره بلوط", slug: "takht-khab-do-nafareh-baloot", title: "تخت‌خواب دونفره بلوط", categorySlug: "bed", sellerId: 3, priceRial: "120000000", shippingRial: "3000000", delivery: "ارسال تا ۱۴ روز کاری (ساخت سفارشی)", madeToOrder: true,
    material: "چوب بلوط", dimensions: { w: 200, d: 160, h: 100 }, weightKg: 70, warrantyMonths: 18,
    variants: colors("120000000", [["بلوط", "#a47c48", 3], ["شیری", "#d8d2c4", 2, "124000000"]]),
    shortDescription: "تخت دونفرهٔ چوب بلوط با تاج یکپارچه؛ ساخت سفارشی.", description: ["این تخت پس از ثبت سفارش ساخته می‌شود؛ زمان ساخت ۱۴ روز کاری است.", "اندازهٔ تشک ۱۶۰×۲۰۰ است."], features: ["ساخت سفارشی", "تاج یکپارچه"],
    specs: [["اندازهٔ تشک", "۱۶۰×۲۰۰"], ["جنس", "چوب بلوط"]], faq: faqs(["امکان تغییر ابعاد هست؟", "بله، با هماهنگی فروشنده و هزینهٔ مازاد (نمونه)."]), reviews: [rev("r9", "کاربر نمونه ۹", 5, "2026-11-22", "ساخت دقیق مطابق سفارش.")], tags: ["تخت", "سفارشی"], seo: { focusKeyword: "تخت دونفره" } }),
  mk({ n: 8, alt: "ست دو صندلی چوبی راش", slug: "sandali-choobi-rash-set-do-tayi", title: "ست دو صندلی چوبی راش", categorySlug: "chair", sellerId: 1, priceRial: "16800000", shippingRial: "1200000", delivery: "ارسال تا ۷ روز کاری", madeToOrder: false,
    material: "چوب راش", dimensions: { w: 45, d: 50, h: 90 }, weightKg: 9, warrantyMonths: 12,
    variants: colors("16800000", [["طبیعی", "#c9a878", 12], ["قهوه‌ای", "#7a5230", 8]]),
    shortDescription: "ست دو صندلی چوب راش با پشتی نرده‌ای.", description: ["قیمت برای ست دوتایی است. چوب راش خشک‌شدهٔ کوره‌ای استفاده شده است."], features: ["ست دوتایی", "چوب راش"],
    specs: [["تعداد در ست", "۲"], ["ارتفاع نشیمن", "۴۵ سانتی‌متر"]], faq: [], reviews: [], tags: ["صندلی"], seo: {} }),
  mk({ n: 9, alt: "ست تخته برش چوبی", slug: "set-takhte-boresh-choobi", title: "ست تخته برش و سینی چوبی", categorySlug: "wood", sellerId: 3, priceRial: "2450000", shippingRial: "400000", delivery: "ارسال تا ۴ روز کاری", madeToOrder: false,
    material: "چوب گردو و راش", dimensions: { w: 40, d: 25, h: 3 }, weightKg: 2, warrantyMonths: 0,
    variants: colors("2450000", [["گردو", "#6b4a2b", 30], ["راش", "#c9a878", 25]]),
    shortDescription: "ست تخته برش و سینی سرو دست‌ساز.", description: ["مناسب سرو پنیر و میوه. با روغن مخصوص چوب نگهداری شود."], features: ["دست‌ساز", "روغن‌خورده"],
    specs: [["ابعاد تخته", "۴۰×۲۵"]], faq: faqs(["می‌توان در ماشین ظرفشویی شست؟", "خیر؛ با دست و آب ولرم."]), reviews: [rev("r10", "کاربر نمونه ۱۰", 4, "2026-11-21", "ظریف و خوش‌دست.")], tags: ["آشپزخانه"], seo: {} }),
  mk({ n: 10, alt: "آینهٔ قاب‌چوبی دکوری", slug: "ayeneh-ghab-choobi-dekori", title: "آینهٔ قاب‌چوبی دکوری", categorySlug: "decor", sellerId: 2, priceRial: "7900000", compareAtRial: "9200000", shippingRial: "600000", delivery: "ارسال تا ۵ روز کاری", madeToOrder: false,
    material: "قاب چوب راش، شیشهٔ نقره‌ای", dimensions: { w: 60, d: 3, h: 90 }, weightKg: 6, warrantyMonths: 6,
    variants: colors("7900000", [["قاب مسی", "#a66a3f", 10], ["قاب طبیعی", "#c9a878", 0]]),
    shortDescription: "آینهٔ بیضی با قاب چوبی برای راهرو و اتاق خواب.", description: ["آینه با بست‌های پشتی و برای نصب عمودی و افقی مناسب است."], features: ["قاب چوبی", "شیشهٔ نقره‌ای"],
    specs: [["ابعاد", "۶۰×۹۰"]], faq: [], reviews: [rev("r11", "کاربر نمونه ۱۱", 5, "2026-11-23", "دقیقاً همان تصویر.")], tags: ["دکوری", "آینه"], seo: {}, status: "draft" }),
];
export const published = () => products.filter((p) => p.status === "published");
export const bySlug = (s: string) => products.find((p) => p.slug === s);
export const byCategory = (c: string) => { const t = categoryTree(c); return published().filter((p) => t.includes(p.categorySlug)); };
export const bySeller = (id: number) => published().filter((p) => p.sellerId === id);
export const ratingOf = (p: Product) => { const a = p.reviews.filter((r) => r.status === "approved"); return { count: a.length, avg: a.length ? Math.round((a.reduce((s, r) => s + r.rating, 0) / a.length) * 10) / 10 : 0 }; };
export const related = (p: Product, n = 4) => published().filter((x) => x.slug !== p.slug && (x.categorySlug === p.categorySlug || x.sellerId === p.sellerId)).slice(0, n);
export const minPrice = (p: Product) => p.variants.reduce((m, v) => (BigInt(v.priceRial) < m ? BigInt(v.priceRial) : m), BigInt(p.priceRial)).toString();
export const inStock = (p: Product) => p.variants.some((v) => v.stock > 0);

export const posts: Post[] = [
  { slug: "rahnama-entekhab-kanapeh", title: "راهنمای انتخاب کاناپه برای اتاق نشیمن", excerpt: "اندازه، پارچه و اسکلت؛ سه چیزی که پیش از خرید کاناپه باید بسنجید.", category: "راهنمای خرید", author: "تحریریه نمونه", date: "2026-11-05", image: "/sample/blog-1.svg", status: "published", tags: ["کاناپه"],
    body: ["پیش از خرید کاناپه، ابتدا ابعاد اتاق و مسیر ورود به خانه را اندازه بگیرید. کاناپهٔ سه‌نفره معمولاً ۲۰۰ تا ۲۲۰ سانتی‌متر عرض دارد.", "پارچه را بر اساس سبک زندگی انتخاب کنید: در خانه‌های دارای کودک یا حیوان خانگی پارچهٔ ضدلک بهتر است.", "اسکلت چوب خشک و فوم پرتراکم مهم‌ترین عوامل ماندگاری‌اند؛ از فروشنده نوع چوب و دانسیتهٔ فوم را بپرسید."],
    seo: { focusKeyword: "انتخاب کاناپه", metaDescription: "چطور کاناپهٔ مناسب اتاق نشیمن را انتخاب کنیم؟ راهنمای اندازه، پارچه و اسکلت." } },
  { slug: "negahdari-az-choob-gerdu", title: "نگهداری از میز و لوازم چوب گردو", excerpt: "روغن‌کاری، پاک‌کردن لکه و دوری از رطوبت.", category: "نگهداری", author: "تحریریه نمونه", date: "2026-11-12", image: "/sample/blog-2.svg", status: "published", tags: ["گردو", "نگهداری"],
    body: ["چوب گردو را هر شش ماه با روغن مخصوص چوب تغذیه کنید تا خشک و ترک‌خورده نشود.", "لکه‌ها را بلافاصله با پارچهٔ نمدار پاک کنید و از مواد شوینده قوی استفاده نکنید.", "میز را از رطوبت زیاد و تابش مستقیم آفتاب دور نگه دارید."], seo: { focusKeyword: "نگهداری چوب گردو" } },
  { slug: "chideman-otagh-neshiman-kochak", title: "چیدمان اتاق نشیمن کوچک", excerpt: "با چند اصل ساده فضا را بزرگ‌تر نشان دهید.", category: "دکوراسیون", author: "تحریریه نمونه", date: "2026-11-19", image: "/sample/blog-3.svg", status: "draft", tags: ["چیدمان"],
    body: ["مبل‌های کم‌عمق و میز جلومبلی گرد جابه‌جایی را راحت‌تر می‌کند.", "از قفسهٔ بلند به‌جای چند قفسهٔ کوتاه استفاده کنید."], seo: {} },
];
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

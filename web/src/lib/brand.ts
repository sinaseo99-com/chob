/* نام آزمایشی فروشگاه؛ بعداً با NEXT_PUBLIC_BRAND_NAME (یا تنظیم brand.name) عوض می‌شود. هیچ‌جای دیگر ثابت‌کد نشده. */
export const brand = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME ?? "خانه‌آرا",
  isPlaceholder: !process.env.NEXT_PUBLIC_BRAND_NAME,
  tagline: "مبلمان و لوازم چوبی خانه",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "http://127.0.0.1:3100",
  /** پروژه محلی/آزمایشی است؛ ایندکس فقط با این پرچم باز می‌شود. */
  /** حالت دمو (کاتالوگ نمونهٔ کیت) فقط با این پرچم صریح روشن می‌شود؛ ربطی به محل استقرار (Vercel یا غیر) ندارد. */
  demoCatalog: process.env.NEXT_PUBLIC_DEMO_CATALOG === "1",
  /** ایندکس فقط با پرچم صریح و هرگز در حالت دمو. */
  allowIndex: process.env.NEXT_PUBLIC_ALLOW_INDEX === "1" && process.env.NEXT_PUBLIC_DEMO_CATALOG !== "1",
};
export const DEMO_DATA_NOTICE = "محیط آزمایشی: محصولات، قیمت‌ها و فروشنده‌ها نمونه‌اند. پرداخت و پیام‌رسانی غیرفعال است.";

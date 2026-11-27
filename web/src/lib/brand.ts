/* نام و رنگ برند هنوز تعیین نشده (تصمیم باز). فقط از env/تنظیم خوانده می‌شود؛ هیچ‌جا ثابت‌کد نشده. */
export const brand = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME ?? "Homee (نام موقت)",
  isPlaceholder: !process.env.NEXT_PUBLIC_BRAND_NAME,
};
export const DEMO_DATA_NOTICE =
  "همهٔ محصولات، قیمت‌ها و فروشنده‌ها نمونهٔ آزمایشی‌اند و واقعی نیستند. پرداخت و پیام‌رسانی غیرفعال است.";

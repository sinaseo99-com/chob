/** نرمال‌سازی متن برای جستجوی سمت‌کاربر: ی/ک عربی، ارقام فارسی/عربی، نیم‌فاصله، حروف کوچک. (جستجوی واقعی فروشگاه در بسته ۴ است.) */
export function normalizeFa(s: string): string {
  return s
    .replace(/[يى]/g, "ی").replace(/ك/g, "ک")
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[‌‏‎]/g, " ").replace(/[ً-ْـ]/g, "")
    .replace(/\s+/g, " ").trim().toLowerCase();
}
const dtf = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Tehran" });
const dtft = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tehran" });
/** فقط نمایش؛ ذخیره‌سازی همیشه UTC است. */
export const formatDate = (iso: string) => dtf.format(new Date(iso));
export const formatDateTime = (iso: string) => dtft.format(new Date(iso));

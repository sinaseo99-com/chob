import { settings } from "@/lib/admin-data";
import { brand } from "@/lib/brand";
export const metadata = { title: "سلامت سایت" };
export default function Health() {
  const items: [string, "good" | "ok" | "bad", string][] = [
    ["ایندکس‌کردن", brand.allowIndex ? "bad" : "good", brand.allowIndex ? "باز است؛ مطمئن شوید انتشار واقعی است." : "بسته است (محیط آزمایشی)."],
    ["تنظیمات تعیین‌نشده", settings.some((s) => s.state === "undetermined") ? "ok" : "good", `${settings.filter((s) => s.state === "undetermined").length} مورد تعیین‌نشده؛ ببینید «آمادگی انتشار».`],
    ["نام برند", brand.isPlaceholder ? "ok" : "good", brand.isPlaceholder ? "نام آزمایشی «خانه‌آرا» است." : "از متغیر محیطی خوانده می‌شود."],
    ["درگاه پرداخت و پیامک", "ok", "فقط sandbox؛ واقعی آزمون‌نشده."],
    ["رمز و کلید در مخزن", "good", "هیچ رازی در کد/مخزن نیست؛ از .env.local خوانده می‌شود."],
  ];
  const t = { good: "خوب", ok: "قابل‌بهبود", bad: "جدی" };
  return (<><h1>سلامت سایت</h1><ul className="plain">{items.map(([n, s, d]) => <li key={n}><span className={`seo-dot seo-${s}`} role="img" aria-label={t[s]} /> <strong>{n}</strong> — {d}</li>)}</ul></>);
}

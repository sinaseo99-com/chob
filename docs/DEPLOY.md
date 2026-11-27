# راهنمای بالا آوردن (آزمایشی)
نسخهٔ فعلی فقط پوستهٔ `web` (Next.js 16، Node ≥ 22) با داده‌های نمونه است؛ دیتابیس و API هنوز به آن وصل نیستند.
## Vercel (برای مشاهده)
1. مخزن را Import کنید؛ **Root Directory = `web`**؛ Framework = Next.js (خودکار).
2. متغیرها: `NEXT_PUBLIC_BRAND_NAME` (اختیاری)، `NEXT_PUBLIC_SITE_URL` (آدرس Vercel). `NEXT_PUBLIC_ALLOW_INDEX` را **نگذارید**.
3. Deploy. توجه: پلن رایگان Hobby برای کار تجاری مجاز نیست.
## VPS
`corepack enable && pnpm install --frozen-lockfile && pnpm --filter homee-web build && pnpm --filter homee-web start` پشت nginx و pm2. برای نسخهٔ واقعی: MariaDB ≥ 10.6 یا MySQL ≥ 8.0.16 و ترجیحاً سرور داخل ایران برای درگاه/پیامک.
## هشدار
هیچ راز یا کلیدی در مخزن نیست؛ مقدار واقعی فقط در متغیرهای محیطی سرور.

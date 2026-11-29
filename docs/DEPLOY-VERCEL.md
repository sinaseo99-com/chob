# استقرار API روی Vercel (آماده‌سازی؛ اتصال خارجی هنوز برقرار نیست)

## وضعیت صادقانه
| بخش | وضعیت |
|---|---|
| ورودی هم‌مبدأ `/api/*` (Next route با Fastify `inject`) | پیاده‌سازی‌شده + آزموده محلی (OTP→نشست→me→logout روی ۱۲۷.۰.۰.۱:۳۱۰۰ بدون سرور API جدا) |
| cron انقضای رزرو (`web/vercel.json`، روزانه ۰۳:۰۰ UTC) | پیاده‌سازی‌شده؛ روی Vercel آزموده نشده. زمان‌بندی روزانه با طرح Hobby سازگار است؛ فاصلهٔ کوتاه‌تر نیازمند طرح بالاتر است و انقضای واقعی در مسیرهای حساس هم کنترل می‌شود |
| پایگاه‌داده MySQL/MariaDB بیرونی | **مسدود**: Vercel دیتابیس MySQL ندارد؛ نیازمند `DATABASE_URL` میزبان بیرونی قابل‌دسترس از اینترنت |
| ذخیرهٔ عمومی (لوگو/رسانه) روی Vercel Blob | آداپتر نوشته و تست واحد شده؛ **آزموده نشده** (توکن Blob موجود نیست) |
| ذخیرهٔ خصوصی مدارک | **مسدود**: Blob عمومی برای مدارک مجاز نیست (۵۰۳)؛ نیازمند آداپتر خصوصی تأییدشده |

## ساخت
- دمو (پیش‌فرض، فعلاً روی Vercel): `pnpm --filter homee-web build`
- API هم‌مبدأ: `pnpm --filter homee-web build:embedded` (webpack؛ چون کد API پسوند `.js` را به `.ts` می‌نگارد). فایل `route.embedded.ts` فقط با `EMBEDDED_API=1` به‌عنوان route شناخته می‌شود.

## حداقل متغیرهای محیطی (مقادیر هرگز در مخزن نیستند)
`EMBEDDED_API=1`، `APP_ENV=staging|production`، `DATABASE_URL`، `AUTH_SECRET` (≥۳۲ نویسه)، `ALLOWED_ORIGINS` (دامنهٔ سایت)، `CRON_SECRET` (Vercel آن را به‌صورت Bearer می‌فرستد)، `TRUST_PROXY=1`، `DB_POOL_MAX` (پیش‌فرض ۳)، اختیاری `BLOB_READ_WRITE_TOKEN`. در production آداپترهای sandbox (`PAYMENT_ADAPTER`, `SMS_ADAPTER`) مجاز نیستند؛ برای staging آزمایشی sandbox می‌ماند.

## دسترسی‌ها
کاربر DB فقط به همان schema؛ مهاجرت‌ها با حساب جدا (`pnpm db:migrate`) اجرا می‌شوند، نه با کاربر زمان اجرا.

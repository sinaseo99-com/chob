# راهنمای اجرا، استقرار، پشتیبان‌گیری و APIهای اصلی

## اجرای محلی (آزمایشی؛ هیچ پرداخت/پیامک واقعی انجام نمی‌شود)
1. `corepack enable && pnpm install --frozen-lockfile` (ریشه و `web`).
2. پایگاه‌داده: `DB_FLAVOR=mariadb bash scripts/dev-db.sh start` (پورت ۳۳۰۶۱) یا `DB_FLAVOR=mysql …` (۳۳۰۶۲). در صورت خطای init، `/tmp` باید `chmod 1777` باشد.
3. مهاجرت: `pnpm db:migrate` (اجرا) · `pnpm db:migrate:status` · `pnpm db:migrate:down` (یک گام بازگشت). `MIGRATE_URL` اتصال مهاجرت را جدا می‌کند. در production فقط با `ALLOW_PROD_MIGRATE=yes`.
4. داده نمونه: `pnpm db:seed`. API: `pnpm dev:api` (پورت `API_PORT`، پیش‌فرض ۴۰۰۰). وب: `pnpm --filter homee-web dev`.
5. ورود آزمایشی: `OTP_FIXED_CODE` فقط در development/test مجاز است؛ در staging/production رد می‌شود.

## متغیرهای محیطی (فقط نام؛ مقدار هرگز در مخزن نیست)
`APP_ENV`، `DATABASE_URL`، `API_PORT`، `AUTH_SECRET` (≥۳۲ نویسه)، `PII_KEY` (۶۴ هگز)، `ALLOWED_ORIGINS`، `TRUST_PROXY`، `SESSION_TTL_HOURS`، `OTP_TTL_SECONDS`، `OTP_RESEND_SECONDS`، `OTP_MAX_PER_MOBILE`، `OTP_MAX_PER_IP`، `OTP_MAX_ATTEMPTS`، `OTP_FIXED_CODE` (فقط توسعه/آزمون)، `PAYMENT_ADAPTER` و `SMS_ADAPTER` (پیش‌فرض `sandbox`)، `STORAGE_DIR`، `CRON_SECRET`، `DB_POOL_MAX`، `DB_SSL`، `EMBEDDED_API`، `NEXT_PUBLIC_SITE_URL`، `NEXT_PUBLIC_BRAND_NAME`، `NEXT_PUBLIC_DEMO_CATALOG`، `NEXT_PUBLIC_ALLOW_INDEX` (نگذارید)، توکن Blob (در صورت استفاده از ذخیره‌ساز Vercel) و کلیدهای S3 برای مدارک خصوصی.

## ساخت و آزمون
`pnpm typecheck` · `pnpm web:typecheck` · `pnpm test` (با `ADMIN_DATABASE_URL=mysql://root@127.0.0.1:<port>/` برای هر دو DB) · `pnpm --filter homee-web build` و `build:embedded` · e2e در `web/`: `e2e`، `e2e:cms`، `e2e:panels`، `e2e:orders`، `e2e:sell`، `e2e:robots`، `e2e:embedded` (پورت‌های ۳۱۹۹/۳۱۹۸ و ۴۰۰۰ آزاد باشند؛ `API_PORT` هنگام build در خروجی ثابت می‌شود).

## استقرار
دمو روی Vercel: `docs/DEPLOY-VERCEL.md` و `docs/DEPLOY.md`. دموی فعلی بدون API/DB/ذخیره‌ساز واقعی است و همیشه `noindex`. نبودن DB یا ذخیره‌ساز بیرونی فقط اتصال مربوط را مسدود می‌کند؛ نه پرداخت واقعی دارد، نه پیامک واقعی.

## پشتیبان‌گیری و بازیابی
- پایگاه‌داده: `mysqldump --single-transaction --routines --events --hex-blob <db> | gzip > backup-<تاریخ>.sql.gz`؛ بازیابی روی پایگاه خالی: `gunzip -c backup.sql.gz | mysql <db>` سپس `pnpm db:migrate:status` برای تطبیق نسخهٔ مهاجرت.
- جدول‌های مالی/ممیزی/نسخه‌های تنظیمات فقط‌افزودنی‌اند؛ بازیابی جزئی آن‌ها ممنوع است.
- فایل‌ها: پوشهٔ `STORAGE_DIR` (مدارک خصوصی) یا باکت S3/Blob را جدا از DB نسخه‌پشتیبان بگیرید و کلیدها را در مخزن نگذارید.
- پیش از هر مهاجرت در production: پشتیبان کامل + اجرای `down` روی نسخهٔ staging.

## APIهای اصلی (مسیرها از `src/**/routes.ts`)
- احراز هویت: `POST /api/auth/otp/request`، `/api/auth/otp/verify`، `GET /api/auth/me`.
- فروشگاه/مشتری: `/api/catalog`، `/api/cart/items`، `POST /api/orders`، `GET /api/orders/:id` (فیلدهای `due` و `netPaid`)، `POST /api/orders/:id/payments`، مرجوعی و پیگیری، `/api/me/addresses`.
- فروشنده: `/api/seller/:id/profile` (GET/PATCH)، `/addresses`، `/logo`، `/api/files/seller-logo/:id`، `/api/panel/products`، `/api/panel/coupons`، `/api/seller/settlements`.
- مدیر: `/api/admin/users` · `POST /api/admin/users/:id/status` · `POST /api/admin/users/:id/role` · `/api/admin/roles` · `/api/admin/customers` · `/api/admin/settings` (`PUT /:key` با `expectedVersion`) · `/api/admin/audit` · `/api/admin/content/*` (پیش‌نمایش: `GET /api/admin/content/:kind/:id/preview`، با `cache-control: no-store` و `x-robots-tag: noindex, nofollow`) · `/api/admin/finance/*` · `/api/admin/seo/redirects` · `/api/admin/media`.
- قراردادها: پول `BigInt` ریال و سروری؛ هر عملیات مالی idempotent (`idempotencyKey`)؛ خطاها `{error:{code,message}}`.

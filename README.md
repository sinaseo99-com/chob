# Homee (نام موقت) — بازارگاه لوازم خانه

بازارگاه چندفروشندهٔ لوازم خانه (شروع از مبلمان و محصولات چوبی). پروژه از صفر، محلی و آزمایشی است؛ **هیچ پرداخت یا پیام واقعی ارسال نمی‌شود**.
نام برند، رنگ، نرخ کمیسیون، قیمت اشتراک و شرایط بیعانه هنوز تعیین نشده‌اند و به‌صورت تنظیم قابل پیکربندی نگه‌داری می‌شوند (جدول‌های `config_*`).

**وضعیت:** بسته ۰ (تعریف دامنه و پایه فنی) انجام شده و منتظر بازبینی است. فروشگاه/پنل رابط‌کاربری هنوز وجود ندارد (بسته ۱ به بعد).
اسناد: `docs/PROJECT_CONTEXT.md` (شروع از اینجا) · `docs/ARCHITECTURE.md` · `docs/DECISIONS.md` · `docs/REQUIREMENTS_STATUS.md` · `docs/PHASE_REPORTS/`.

## پیش‌نیاز
Node.js ≥ 22.12، pnpm ≥ 10، یکی از دو پایگاه داده: **MariaDB ≥ ۱۰٫۶** (آزموده‌شده: 10.11.14) یا **MySQL ≥ ۸٫۰٫۱۶** (آزموده‌شده: 8.0.46)، با باینری‌های `mariadbd`/`mysqld` روی دستگاه.
(بدون Docker؛ سرور محلی در `.data/` ساخته می‌شود و در git نیست. انتخاب با `DB_FLAVOR=mariadb|mysql`.)

## اجرا
```bash
pnpm install
pnpm db:start            # MariaDB محلی روی 127.0.0.1:33061 (یا DB_FLAVOR=mysql روی 33062) و ساخت homee_dev
pnpm db:migrate          # اعمال مهاجرت‌ها      (pnpm db:migrate:status | db:migrate:down)
pnpm start:api           # API روی http://127.0.0.1:4000
curl localhost:4000/health
curl localhost:4000/health/db
curl localhost:4000/ops/launch-readiness   # فهرست تنظیم‌های تعیین‌نشده که مانع انتشارند
```
تنظیمات نمونه: `.env.example` (اسرار را در `.env` بگذارید؛ در git نیست). پیش‌فرض‌ها بدون `.env` هم برای توسعهٔ محلی کار می‌کنند.
اگر با کاربر root اجرا می‌کنید، `scripts/dev-db.sh` سرور را با `--user=root` راه می‌اندازد (فقط برای توسعهٔ محلی).

## آزمون و بررسی
```bash
pnpm typecheck            # tsc --noEmit
pnpm test                 # vitest: پایه، مهاجرت‌ها، API، نیازمندی‌ها، نمونه فنی سناریوهای دشوار (نیازمند db:start)
pnpm requirements:check   # تطابق docs/REQUIREMENTS_STATUS.md با JSON منبع (۱۹۹ شناسه)
pnpm requirements:status  # بازتولید آن فایل
```
آزمون‌ها برای هر مجموعه یک پایگاه داده موقت `homee_t_*` می‌سازند و پس از اجرا حذف می‌کنند؛ به `homee_dev` دست نمی‌زنند.

## ساختار
```
db/migrations/        مهاجرت‌های SQL نسخه‌دار (up/down)
src/shared/           پول (ریال bigint)، پیکربندی محیط
src/db/               pool، اجرای مهاجرت، CLI
src/api/              API (فعلاً فقط سلامت و آمادگی انتشار)
spikes/engine-eval/   نمونهٔ فنی سناریوهای دشوار (جدا از کد محصول؛ جدول‌های جدا با پیشوند spike_)
scripts/              dev-db.sh، تولید وضعیت نیازمندی‌ها
docs/source/          سند تحقیق v1.1، JSON نیازمندی‌ها، دستور کار
```

## محدودیت‌های فعلی (بسته ۰)
- جدول‌های `spike.*` طرح نهایی نیستند.
- `FakeGateway` تنها آداپتر پرداخت است؛ هیچ درگاه/پیامک واقعی آزموده نشده.
- Next.js/فروشگاه/پنل‌ها، جستجو، صفحه‌ساز، بلاگ هنوز ساخته نشده‌اند.

## اپ وب (بسته ۱)
```bash
pnpm install
pnpm web:build && pnpm web:start     # http://127.0.0.1:3100  (یا pnpm web:dev)
pnpm web:typecheck
pnpm web:e2e                          # آزمون Chrome واقعی؛ نیازمند /usr/bin/google-chrome
```
همهٔ داده‌های وب نمونه‌اند و با بنر/نشان مشخص شده‌اند. نام برند با `NEXT_PUBLIC_BRAND_NAME` عوض می‌شود؛ رنگ‌ها فقط در `web/src/styles/tokens.css`.

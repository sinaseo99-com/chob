# پیشنهاد ادغام با فایل‌های محافظت‌شده

فایل‌های `docs/REQUIREMENTS_STATUS.md`، `scripts/gen-requirements-status.ts` و `scripts/requirements-evidence.json` دست نخورده‌اند. برای ادغام، پس از اجازهٔ صریح:

1. در `gen-requirements-status.ts` شمارش خلاصه را از `summarize()` فایل `scripts/gen-requirements-matrix.ts` بگیرید؛ مقدار ثابت «اتصال بیرونی: صفر» و فرمول «هر چه آزموده نیست = ناقص» حذف شود.
2. دستهٔ هر ردیف از `docs/matrix/evidence.json` (کلید `category`) خوانده شود نه از `status` فارسی قدیمی؛ سه ردیف بدون وضعیت (DSN-03، DSN-05، DSN-10) اکنون صریحاً دسته دارند.
3. خطای tsc در خط ۵۷ ستون ۴۹ (`Object is possibly 'undefined'`) با بررسی `?.` یا `!` رفع شود.
4. مسیرهای ناموجود شواهد قدیمی (مثل `web/src/components/ProductCard.tsx`) در ماتریس جدید حذف و ردیف‌ها «ساخته‌شدهٔ پذیرش‌نشده» شده‌اند؛ اعتبارسنجی `--check` وجود مسیرها را بررسی می‌کند.
5. قاعده: «آزموده» فقط با آزمون ثبت‌شده و بدون نقص باقی‌مانده؛ API یا صفحهٔ فقط‌خواندنی کل نیازمندی را کامل نمی‌کند.

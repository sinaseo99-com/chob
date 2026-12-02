# گزارش فاز: اصلاح تناقض‌های ممیزی و تکمیل پنل‌ها (۲۰۲۶-۱۲-۰۲)

مبنای ممیزی: `91f932e`. نتیجهٔ اجرای آزمون‌ها (SHA، شناسهٔ اجرا، لاگ‌ها) برای هر کامیت نهایی در گزارش تحویل و بستهٔ لاگ ثبت می‌شود، نه در این فایل، تا خود گزارش SHA را عوض نکند.

## انجام‌شده (با محل کد و آزمون)
| مورد | محل | آزمون |
|---|---|---|
| مقدار خالی گزینه‌های فرم‌های ادمین (مثل «بدون دسته») | `web/public/panels/live-admin.js`؛ اعتبارسنجی سرور دست‌نخورده | `web/e2e/admin-cms.ts` بخش «گزینه‌های خالی فرم‌ها» |
| مانده سفارش چندمرسوله (۱۰۰۰/۳۰۰) و جداسازی مبلغ اولیه/پرداخت/بازپرداخت/تعدیل/تعهد باقی‌مانده | `src/payments/plan.ts`، `src/orders/service.ts`، `src/orders/remaining.ts` | `tests/order-remainder.test.ts`، `web/e2e/customer-orders.ts` |
| دو سیاست زمانی مستقل با snapshot (مهلت مانده؛ نگه‌داشت تسویه) | `src/settings/service.ts` (`getSettingRef`)، `src/payments/settlement.ts`، `db/migrations/0021_accepted_terms.*` | `tests/policy-terms.test.ts` (ثبت سفارش ← تغییر تنظیم ← اولین پرداخت) |
| گزارش مشتریان با `paid_rial`/`refunded_rial`/خالص و `deposit_paid` | `src/reports/admin-lists.ts` | `tests/customer-report.test.ts` (بیعانه، پرداخت کامل، بازپرداخت جزئی/کامل) |
| پیگیری و مرجوعی مشتری؛ نمایش فیزیکی/رزروشده/قابل‌فروش | `web/public/kit/shop-api.js`، `web/public/panels/app.js` | `web/e2e/customer-orders.ts`، `web/e2e/panels.ts` |
| پروفایل/تنظیمات/لوگو/نشانی فروشنده | `web/public/panels/live-admin.js`، `src/sellers/admin-ops.ts`، `src/iam/routes.ts` | `web/e2e/panels.ts` |
| کاربران و نقش‌ها: مسدود/فعال‌سازی و اعطا/لغو مدیر با دلیل، ممیزی، محافظ آخرین مدیر | `src/iam/admin-users.ts`، `src/content/routes.ts` | `tests/admin-users.test.ts`، `web/e2e/panels.ts` |
| اشتراک فروشنده (فقط‌خواندنی، sandbox؛ فروش غیرفعال) | `live-admin.js`؛ `SUBSCRIPTION_INFRA` | `web/e2e/panels.ts` (رد فعال‌سازی ۴۰۹) |
| پیش‌نمایش محتوا: فقط مدیر، noindex، no-store | `src/content/revisions.ts`، `src/content/routes.ts` | `tests/admin-users.test.ts` (سرآیندها و ۴۰۳/۴۰۱) |

## انجام‌نشده (صادقانه)
- گالری چندتصویری آپلودی محصول، پیام‌های فروشنده، صفحه‌های تنظیمات SEO/ظاهر/ماژول/ورود-خروج داده: بک‌اند ندارند و با `data-unwired` برچسب خورده‌اند.
- زیرساخت اشتراک (طرح، صورتحساب دوره‌ای، لغو/تمدید) و هر فروش واقعی اشتراک؛ درصد/مبلغ کمیسیون، بیعانه و اشتراک «پیشنهادی» می‌مانند.
- پرداخت، انتقال بانکی و پیامک واقعی: انجام نشد و آداپتورها `sandbox`‌اند. DB و ذخیره‌ساز بیرونی روی Vercel متصل نیست؛ دمو فقط نمایشی است.

## پیشرفت (از ماتریس، نه تخمین)
فرمول: پیشرفت آزموده‌شده = ردیف‌های «آزموده‌شده» ÷ کل ۱۹۹ نیازمندی؛ پیشرفت ساخته‌شده یا آزموده = (آزموده + ساخته) ÷ ۱۹۹. مبنا: خلاصهٔ تولیدشدهٔ `docs/REQUIREMENTS_STATUS.md` محلی (۲۰۲۶-۱۲-۰۱): آزموده ۵۸، ساخته ۵۳، نیازمند اتصال بیرونی ۱۲، تکمیل‌نشده ۷۶ ⇒ آزموده ۲۹٪ و آزموده+ساخته ۵۶٪. این ماتریس و `scripts/requirements-evidence.json` تغییرات محلیِ کاربرند و در این کامیت‌ها دست نخوردند؛ ردیف‌هایی که شواهد امروز آن‌ها را عوض می‌کند و باید با `pnpm requirements:status` بازتولید شوند: PAY-08، PAY-10، FIN-06، SEC-02، SEL-03، SUB-01 (وضعیت «تکمیل‌نشده» می‌ماند). هیچ ردیفی هم‌زمان «تکمیل‌نشده» و «کامل» نیست.

## روش اعتبارسنجی بازتولیدپذیر
کلون تازه از SHA هدف ← `pnpm install --frozen-lockfile` (ریشه و web) ← `tsc` ریشه و web ← vitest با `ADMIN_DATABASE_URL` برای MariaDB (۳۳۰۶۱) و MySQL (۳۳۰۶۲) ← مهاجرت `up`→`down`×۲۱→`up` روی هر دو ← `pnpm --filter homee-web build` و `build:embedded` ← e2e: `e2e`، `e2e:cms`، `e2e:panels`، `e2e:orders`، `e2e:sell`، `e2e:robots`، `e2e:embedded`. داده: `seedDev`/`seedCatalog`/`seedContent` (نمونه‌ای؛ واقعی نیست). محدودیت محیط worktree با symlink فقط Turbopack را می‌شکند؛ برای همین کلون با نصب مستقل استفاده شد. هیچ آزمونی حذف، تضعیف یا skip نشد.

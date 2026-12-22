# وضعیت اتصال صفحه‌های پنل (به‌روزشده ۲۰۲۶-۱۲-۰۲)
«وصل‌شده» یعنی داده از API/DB خوانده/نوشته می‌شود و آزمون (vitest یا e2e) دارد. «وصل‌نشده» یعنی برچسب صادقانهٔ `data-unwired` دارد (این برچسب تکمیل نیست). هیچ صفحه‌ای هم‌زمان در دو ردیف نیست.

| وضعیت | صفحه‌ها | شواهد |
|---|---|---|
| وصل‌شده (ادمین) | posts، pages (+تاریخچه/پیش‌نمایش noindex و no-store)، comments، media، seo/redirects، seo/404، appearance/menus، coupons، products(+categories/tags/attributes)، orders(+مبلغ باقی‌مانده)، finance/*، sellers، settings (نسخه‌دار)، readiness، reports، audit، tools/health | `web/e2e/admin-cms.ts` (59)، `web/e2e/panels.ts` (67)، `tests/content.test.ts`، `tests/admin-users.test.ts` |
| وصل‌شده (ادمین، خواندن+عملیات) | users (مسدود/فعال‌سازی و اعطا/لغو نقش مدیر با دلیل و ممیزی)، users/roles (شمار واقعی نقش‌ها، فقط‌خواندنی)، customers (+جزئیات؛ ستون‌های «پرداخت‌شدهٔ ناخالص / بازپرداخت / خالص دریافتی») | `src/iam/admin-users.ts`، `tests/admin-users.test.ts`، `tests/customer-report.test.ts`، panels e2e |
| وصل‌شده (فروشنده) | orders، products، inventory (فیزیکی/رزروشده/قابل‌فروش)، finance، settlements، coupons، **profile** (نام/شهر/ارسال/لوگو/نشانی‌ها)، **settings** (شرایط مالی فقط‌خواندنی + نشست‌ها)، **subscription** (فقط‌خواندنی؛ فروش اشتراک غیرفعال) | panels e2e |
| وصل‌شده (مشتری) | پیگیری سفارش، مبلغ باقی‌مانده/خالص پرداختی، درخواست مرجوعی | `web/e2e/customer-orders.ts` (19)، `tests/order-remainder.test.ts` |
| وصل‌نشده (صریح؛ برچسب `data-unwired`) | admin: modules، seo (صفحهٔ شاخص)، settings/(general/writing/reading/discussion/media/permalinks)، tools/import-export (نسخهٔ مدیر؛ نسخهٔ فروشنده `/panel/import-export` وصل است) | `web/public/panels/live-admin.js` (WIRED_ELSEWHERE) |
| انجام‌نشده | اتصال هر تصویر گالری به «تنوع» محصول؛ ماژول‌های پروژه (`admin/modules`) و تنظیمات عمومی/نوشتن/خواندن/نقد/رسانه/پیوند یکتا؛ ذخیره‌سازی S3 واقعی | `docs/matrix/evidence.json` (CAT-09، DSN-03) |

اشتراک: زیرساخت sandbox ساخته و آزموده است (طرح، صورتحساب، لغو/تمدید با job محافظت‌شده، snapshot قیمت/دوره/شرایط)؛ `PUT /api/admin/settings/subscription_sales_enabled` با `on` همچنان ۴۰۹ `infrastructure_missing` می‌دهد (آزموده) تا پرداخت واقعی و تأیید مالک آماده شود. درصدها/مبلغ‌های کمیسیون، بیعانه و اشتراک «پیشنهادی» می‌مانند.

## ماژول‌های پلتفرم (migration 0024) — گالری، پیام، سئو/ظاهر، درون‌ریزی، اشتراک
فایل UI: `web/public/panels/live-platform.js` (بعد از live-admin.js). مسیرها: گالری روی `*/products/edit?id=`; `/panel/messages`; `/admin/seo/{general,appearance,social,robots,sitemap,bulk}`; `/admin/appearance/customize`; `/panel/import-export` و `/admin/subscriptions` (extra.ts)؛ `/panel/subscription` فقط‌خواندنی قبلی را عوض کرد.
API: `src/platform/*`. پیام مشتری: شروع از صفحهٔ محصول/فروشنده (`AskSeller`) و ادامه در `/account/messages` (`MessagesView`)؛ ارسال/پاسخ idempotent با `clientKey`، صفحه‌بندی، دو مشتری/دو فروشنده آزموده. تنظیمات سئو/ظاهر روی HTML اولیه (عنوان/توضیح/OG/لوگو/رنگ/اعلان/پاورقی/بخش‌های خانه)، robots.txt و sitemap.xml اعمال می‌شود (`web/src/lib/site-config.ts`، `web/src/kit/menus.ts`)؛ noindex محیط آزمایشی/دمو قابل دورزدن نیست. اشتراک فقط sandbox.

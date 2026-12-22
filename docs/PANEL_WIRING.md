# وضعیت اتصال صفحه‌های پنل (به‌روزشده ۲۰۲۶-۱۲-۰۲)
«وصل‌شده» یعنی داده از API/DB خوانده/نوشته می‌شود و آزمون (vitest یا e2e) دارد. «وصل‌نشده» یعنی برچسب صادقانهٔ `data-unwired` دارد (این برچسب تکمیل نیست). هیچ صفحه‌ای هم‌زمان در دو ردیف نیست.

| وضعیت | صفحه‌ها | شواهد |
|---|---|---|
| وصل‌شده (ادمین) | posts، pages (+تاریخچه/پیش‌نمایش noindex و no-store)، comments، media، seo/redirects، seo/404، appearance/menus، coupons، products(+categories/tags/attributes)، orders(+مبلغ باقی‌مانده)، finance/*، sellers، settings (نسخه‌دار)، readiness، reports، audit، tools/health | `web/e2e/admin-cms.ts` (59)، `web/e2e/panels.ts` (67)، `tests/content.test.ts`، `tests/admin-users.test.ts` |
| وصل‌شده (ادمین، خواندن+عملیات) | users (مسدود/فعال‌سازی و اعطا/لغو نقش مدیر با دلیل و ممیزی)، users/roles (شمار واقعی نقش‌ها، فقط‌خواندنی)، customers (+جزئیات؛ ستون‌های «پرداخت‌شدهٔ ناخالص / بازپرداخت / خالص دریافتی») | `src/iam/admin-users.ts`، `tests/admin-users.test.ts`، `tests/customer-report.test.ts`، panels e2e |
| وصل‌شده (فروشنده) | orders، products، inventory (فیزیکی/رزروشده/قابل‌فروش)، finance، settlements، coupons، **profile** (نام/شهر/ارسال/لوگو/نشانی‌ها)، **settings** (شرایط مالی فقط‌خواندنی + نشست‌ها)، **subscription** (فقط‌خواندنی؛ فروش اشتراک غیرفعال) | panels e2e |
| وصل‌شده (مشتری) | پیگیری سفارش، مبلغ باقی‌مانده/خالص پرداختی، درخواست مرجوعی | `web/e2e/customer-orders.ts` (19)، `tests/order-remainder.test.ts` |
| وصل‌نشده (بک‌اند ندارد؛ ساخته نشده) | admin: appearance/customize، modules، seo (index/general/appearance/social/sitemap/robots/bulk)، settings/(general/writing/reading/discussion/media/permalinks)، tools/import-export — panel: messages | برچسب `data-unwired` |
| انجام‌نشده | گالری چندتصویری آپلودی محصول (فعلاً فقط نام‌های ثابت `ImageName`)؛ پیام‌های فروشنده؛ صفحه‌های تنظیمات SEO/ظاهر/ماژول/ورود-خروج داده | `src/catalog/service.ts`؛ برچسب `data-unwired` |

اشتراک: زیرساخت (طرح، صورتحساب دوره‌ای، لغو/تمدید) ساخته نشده؛ `PUT /api/admin/settings/subscription_sales_enabled` با `on` پاسخ ۴۰۹ `infrastructure_missing` می‌دهد (آزموده). درصدها/مبلغ‌های کمیسیون، بیعانه و اشتراک «پیشنهادی» می‌مانند تا مالک تأیید کند.

## ماژول‌های پلتفرم (migration 0024) — گالری، پیام، سئو/ظاهر، درون‌ریزی، اشتراک
فایل UI: `web/public/panels/live-platform.js` (بعد از live-admin.js). مسیرها: گالری روی `*/products/edit?id=`; `/panel/messages`; `/admin/seo/{general,appearance,social,robots,sitemap,bulk}`; `/admin/appearance/customize`; `/panel/import-export` و `/admin/subscriptions` (extra.ts)؛ `/panel/subscription` فقط‌خواندنی قبلی را عوض کرد.
API: `src/platform/*`. پیام سمت مشتری فقط API دارد (UI فروشگاه نه). تنظیمات ظاهر/سئو هنوز روی کیت ایستای فروشگاه اعمال نمی‌شود. اشتراک فقط sandbox.

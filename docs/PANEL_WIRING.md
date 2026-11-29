# وضعیت اتصال صفحه‌های پنل (۲۰۲۶-۱۱-۲۹)
«وصل‌شده» یعنی داده از API/DB خوانده/نوشته می‌شود و آزمون دارد. «وصل‌نشده» یعنی برچسب صادقانهٔ «به سرور وصل نیست» دارد (این برچسب تکمیل نیست).

| وضعیت | صفحه‌ها |
|---|---|
| وصل‌شده (ادمین) | posts، pages (+تاریخچه/پیش‌نمایش)، comments، media، seo/redirects، seo/404، appearance/menus، coupons، products(+categories/tags/attributes/ویژگی هر محصول)، orders(+مبلغ باقی‌مانده)، finance/*، sellers، settings، readiness، reports، audit، users، customers(+detail)، tools/health |
| وصل‌شده (فروشنده) | orders، products، inventory، finance، settlements، coupons (فقط فروشگاه خود) |
| فقط‌خواندنی وصل‌شده | audit، users، customers، tools/health (بدون ویرایش) |
| وصل‌نشده | admin: appearance/customize، modules، seo (index/general/appearance/social/sitemap/robots/bulk)، settings/(general/writing/reading/discussion/media/permalinks)، tools/import-export، users/roles — panel: messages، profile، settings، subscription (اشتراک تا وجود زیرساخت فعال نمی‌شود) |

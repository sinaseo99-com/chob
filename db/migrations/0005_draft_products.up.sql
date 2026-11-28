-- محصول ناقص می‌تواند پیش‌نویس (یا بایگانی) باشد؛ «در انتظار» و «منتشرشده» همچنان قیمت مثبت می‌خواهند (قاعده در پایگاه داده).
ALTER TABLE catalog_products DROP CONSTRAINT chk_catalog_products_price;
--//
ALTER TABLE catalog_products ADD CONSTRAINT chk_catalog_products_price_v2 CHECK (price_rial >= 0 AND price_rial <= 999999999999999 AND (price_rial > 0 OR status IN ('draft','archived')));

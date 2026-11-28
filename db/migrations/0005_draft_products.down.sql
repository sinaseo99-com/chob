UPDATE catalog_products SET price_rial = 1 WHERE price_rial = 0;
--//
ALTER TABLE catalog_products DROP CONSTRAINT chk_catalog_products_price_v2;
--//
ALTER TABLE catalog_products ADD CONSTRAINT chk_catalog_products_price CHECK (price_rial > 0 AND price_rial <= 999999999999999);

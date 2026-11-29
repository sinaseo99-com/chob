DROP TABLE catalog_attribute_values;
--//
DROP TABLE catalog_product_tags;
--//
ALTER TABLE catalog_products DROP KEY ix_catalog_products_brand, DROP COLUMN brand_id;
--//
DROP TABLE catalog_attributes;
--//
DROP TABLE catalog_tags;
--//
DROP TABLE catalog_brands;
--//
ALTER TABLE catalog_categories DROP KEY ix_catalog_categories_parent, DROP COLUMN parent_id, DROP COLUMN status;

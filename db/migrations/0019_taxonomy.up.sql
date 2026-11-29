-- طبقه‌بندی واقعی: دسته/زیردسته (parent_id)، برند، برچسب و ویژگی با مقدار برای هر محصول؛ منبع فیلترهای عمومی.
ALTER TABLE catalog_categories ADD COLUMN parent_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL, ADD COLUMN status VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'active', ADD KEY ix_catalog_categories_parent (parent_id);
--//
CREATE TABLE catalog_brands (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  slug VARCHAR(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title VARCHAR(100) NOT NULL,
  status VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'active',
  position INT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_catalog_brands_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE catalog_tags (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  slug VARCHAR(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title VARCHAR(100) NOT NULL,
  UNIQUE KEY uq_catalog_tags_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE catalog_attributes (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  slug VARCHAR(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title VARCHAR(100) NOT NULL,
  filterable TINYINT(1) NOT NULL DEFAULT 1,
  position INT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_catalog_attributes_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
ALTER TABLE catalog_products ADD COLUMN brand_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL, ADD KEY ix_catalog_products_brand (brand_id);
--//
CREATE TABLE catalog_product_tags (
  product_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tag_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (product_id, tag_id),
  KEY ix_product_tags_tag (tag_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE catalog_attribute_values (
  product_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  attribute_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  value VARCHAR(100) NOT NULL,
  PRIMARY KEY (product_id, attribute_id),
  KEY ix_attr_values_attr (attribute_id, value)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

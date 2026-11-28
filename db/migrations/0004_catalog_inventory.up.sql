-- بستهٔ ۲ / مرحله ۲: کاتالوگ سروری مشترک (catalog_) و موجودی (inventory_).
-- قرارداد: InnoDB، utf8mb4، DATETIME(6) به UTC، شناسه CHAR(36) سمت برنامه، پول BIGINT ریال (هرگز شناور).
-- slug عمومی (آدرس /p/<slug>) پس از ساخت ثابت است. extra: فیلدهای فرم محصول که ستون جدا ندارند (گارانتی، زمان تحویل، …) تا هیچ ورودی بی‌صدا گم نشود.
CREATE TABLE catalog_categories (
  id       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  slug     VARCHAR(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title    VARCHAR(100) NOT NULL,
  position INT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_catalog_categories_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE catalog_products (
  id              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  seller_id       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  slug            VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title           VARCHAR(200) NOT NULL,
  category_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status          VARCHAR(10) NOT NULL DEFAULT 'draft',
  price_rial      BIGINT NOT NULL,
  image           VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'cream-sofa',
  gallery         TEXT NOT NULL,
  material        VARCHAR(160) NOT NULL DEFAULT '',
  color           VARCHAR(80) NOT NULL DEFAULT '',
  style           VARCHAR(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'modern',
  width_cm        INT NOT NULL DEFAULT 0,
  height_cm       INT NOT NULL DEFAULT 0,
  depth_cm        INT NOT NULL DEFAULT 0,
  ready           TINYINT(1) NOT NULL DEFAULT 1,
  description     TEXT NOT NULL,
  seo_title       VARCHAR(200) NOT NULL DEFAULT '',
  seo_description VARCHAR(400) NOT NULL DEFAULT '',
  seo_keyword     VARCHAR(100) NOT NULL DEFAULT '',
  extra           TEXT NOT NULL,
  is_sample       TINYINT(1) NOT NULL DEFAULT 0,
  idempotency_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  version         INT NOT NULL DEFAULT 1,
  created_by      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  created_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  published_at    DATETIME(6) NULL,
  UNIQUE KEY uq_catalog_products_slug (slug),
  UNIQUE KEY uq_catalog_products_idem (seller_id, idempotency_key),
  KEY ix_catalog_products_pub (status, seller_id),
  CONSTRAINT fk_catalog_products_seller FOREIGN KEY (seller_id) REFERENCES sellers_sellers(id),
  CONSTRAINT fk_catalog_products_category FOREIGN KEY (category_id) REFERENCES catalog_categories(id),
  CONSTRAINT chk_catalog_products_status CHECK (status IN ('draft','pending','published','archived')),
  CONSTRAINT chk_catalog_products_price CHECK (price_rial > 0 AND price_rial <= 999999999999999),
  CONSTRAINT chk_catalog_products_dims CHECK (width_cm >= 0 AND height_cm >= 0 AND depth_cm >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- تنوع: SKU فقط اینجاست و در محدودهٔ هر فروشنده یکتاست. price_rial=NULL یعنی قیمت پایهٔ محصول.
-- is_default: تنوع پیش‌فرض (فیلدهای اصلی SKU/موجودی/قیمت فرم محصول).
CREATE TABLE catalog_variants (
  id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  product_id  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seller_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sku         VARCHAR(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  name        VARCHAR(100) NOT NULL,
  price_rial  BIGINT NULL,
  position    INT NOT NULL DEFAULT 0,
  is_default  TINYINT(1) NOT NULL DEFAULT 0,
  status      VARCHAR(10) NOT NULL DEFAULT 'active',
  UNIQUE KEY uq_catalog_variants_sku (seller_id, sku),
  KEY ix_catalog_variants_product (product_id, position),
  CONSTRAINT fk_catalog_variants_product FOREIGN KEY (product_id) REFERENCES catalog_products(id),
  CONSTRAINT fk_catalog_variants_seller FOREIGN KEY (seller_id) REFERENCES sellers_sellers(id),
  CONSTRAINT chk_catalog_variants_status CHECK (status IN ('active','disabled')),
  CONSTRAINT chk_catalog_variants_price CHECK (price_rial IS NULL OR (price_rial > 0 AND price_rial <= 999999999999999))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- موجودی: on_hand موجود فیزیکی، reserved رزرو سفارش‌های در جریان. قیدها مانع منفی‌شدن و رزرو بیش از موجودی‌اند.
CREATE TABLE inventory_stock (
  variant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  on_hand    INT NOT NULL DEFAULT 0,
  reserved   INT NOT NULL DEFAULT 0,
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  CONSTRAINT fk_inventory_stock_variant FOREIGN KEY (variant_id) REFERENCES catalog_variants(id),
  CONSTRAINT chk_inventory_stock_nonneg CHECK (on_hand >= 0 AND reserved >= 0),
  CONSTRAINT chk_inventory_stock_reserved CHECK (reserved <= on_hand),
  CONSTRAINT chk_inventory_stock_max CHECK (on_hand <= 1000000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- دفتر حرکت موجودی (فقط‌افزودنی): هر تغییر on_hand/reserved یک ردیف با دلیل و مرجع.
CREATE TABLE inventory_movements (
  id          BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  variant_id  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind        VARCHAR(12) NOT NULL,
  delta       INT NOT NULL,
  on_hand_after INT NOT NULL,
  reserved_after INT NOT NULL,
  reason      VARCHAR(120) NOT NULL DEFAULT '',
  ref         VARCHAR(80) NULL,
  actor_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY ix_inventory_movements_variant (variant_id, id),
  CONSTRAINT fk_inventory_movements_variant FOREIGN KEY (variant_id) REFERENCES catalog_variants(id),
  CONSTRAINT chk_inventory_movements_kind CHECK (kind IN ('adjust','reserve','release','fulfil','initial'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TRIGGER trg_inv_mov_no_update BEFORE UPDATE ON inventory_movements FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'دفتر موجودی فقط‌افزودنی است';
--//
CREATE TRIGGER trg_inv_mov_no_delete BEFORE DELETE ON inventory_movements FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'دفتر موجودی فقط‌افزودنی است';

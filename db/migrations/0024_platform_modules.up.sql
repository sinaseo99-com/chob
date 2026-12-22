-- گالری چندتصویری محصول: ترتیب و alt هر تصویر؛ فایل در media_files (ذخیرهٔ شیء) می‌ماند.
CREATE TABLE catalog_product_images (
  id         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  product_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  media_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  position   INT NOT NULL,
  alt        VARCHAR(200) NOT NULL DEFAULT '',
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_cpi_media (media_id),
  KEY ix_cpi_product (product_id, position),
  CONSTRAINT fk_cpi_product FOREIGN KEY (product_id) REFERENCES catalog_products(id),
  CONSTRAINT fk_cpi_media FOREIGN KEY (media_id) REFERENCES media_files(id),
  CONSTRAINT chk_cpi_pos CHECK (position >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- پیام‌های مشتری ↔ فروشنده (هر گفتگو بین یک مشتری و یک فروشنده؛ وضعیت خوانده‌شدن جدا برای هر طرف)
CREATE TABLE msg_conversations (
  id               CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  seller_id        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  customer_id      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  product_id       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  subject          VARCHAR(150) NOT NULL,
  status           VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'open',
  seller_unread    INT NOT NULL DEFAULT 0,
  customer_unread  INT NOT NULL DEFAULT 0,
  last_message_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  created_at       DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY ix_msgc_seller (seller_id, last_message_at),
  KEY ix_msgc_customer (customer_id, last_message_at),
  CONSTRAINT fk_msgc_seller FOREIGN KEY (seller_id) REFERENCES sellers_sellers(id),
  CONSTRAINT fk_msgc_customer FOREIGN KEY (customer_id) REFERENCES iam_users(id),
  CONSTRAINT chk_msgc_status CHECK (status IN ('open','closed')),
  CONSTRAINT chk_msgc_unread CHECK (seller_unread >= 0 AND customer_unread >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE msg_messages (
  id              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  conversation_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sender_id       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sender_side     VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  body            VARCHAR(2000) NOT NULL,
  read_at         DATETIME(6) NULL,
  created_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY ix_msgm_conv (conversation_id, created_at),
  CONSTRAINT fk_msgm_conv FOREIGN KEY (conversation_id) REFERENCES msg_conversations(id),
  CONSTRAINT chk_msgm_side CHECK (sender_side IN ('seller','customer'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- تنظیمات ساخت‌یافتهٔ سایت (سئو، ظاهر): یک سند JSON نسخه‌دار برای هر کلید
CREATE TABLE site_config (
  ckey       VARCHAR(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  cvalue     LONGTEXT NOT NULL,
  version    INT NOT NULL DEFAULT 1,
  updated_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  CONSTRAINT chk_site_config_key CHECK (ckey IN ('seo','appearance'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- درون‌ریزی/برون‌بری با پیش‌نمایش اثر: پیش‌نمایش ذخیره می‌شود و اعمال فقط همان نتیجهٔ ذخیره‌شده را اجرا می‌کند
CREATE TABLE imp_jobs (
  id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  seller_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind        VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status      VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'previewed',
  plan        LONGTEXT NOT NULL,
  errors      LONGTEXT NOT NULL,
  applied_n   INT NOT NULL DEFAULT 0,
  created_by  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  applied_at  DATETIME(6) NULL,
  KEY ix_imp_seller (seller_id, created_at),
  CONSTRAINT fk_imp_seller FOREIGN KEY (seller_id) REFERENCES sellers_sellers(id),
  CONSTRAINT chk_imp_status CHECK (status IN ('previewed','applied','failed'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- زیرساخت اشتراک (فقط sandbox): طرح، اشتراک فروشنده و صورتحساب دوره‌ای. پرداخت واقعی وجود ندارد؛ مبلغ‌ها «پیشنهادی»اند و فروش با تنظیم subscription_sales_enabled خاموش است.
CREATE TABLE sub_plans (
  id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  code        VARCHAR(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title       VARCHAR(100) NOT NULL,
  price_rial  BIGINT NOT NULL,
  period_days INT NOT NULL,
  features    VARCHAR(1000) NOT NULL DEFAULT '',
  status      VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'proposed',
  created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_sub_plans_code (code),
  CONSTRAINT chk_sub_plans_price CHECK (price_rial >= 0 AND price_rial <= 999999999999),
  CONSTRAINT chk_sub_plans_period CHECK (period_days BETWEEN 1 AND 3660),
  CONSTRAINT chk_sub_plans_status CHECK (status IN ('proposed','active','archived'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE sub_subscriptions (
  id           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  seller_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  plan_id      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status       VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'active',
  period_start DATETIME(6) NOT NULL,
  period_end   DATETIME(6) NOT NULL,
  auto_renew   TINYINT(1) NOT NULL DEFAULT 1,
  cancelled_at DATETIME(6) NULL,
  active_flag  TINYINT(1) GENERATED ALWAYS AS (CASE WHEN status = 'active' THEN 1 ELSE NULL END) STORED,
  created_at   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_sub_one_active (seller_id, active_flag),
  KEY ix_sub_end (status, period_end),
  CONSTRAINT fk_sub_seller FOREIGN KEY (seller_id) REFERENCES sellers_sellers(id),
  CONSTRAINT fk_sub_plan FOREIGN KEY (plan_id) REFERENCES sub_plans(id),
  CONSTRAINT chk_sub_status CHECK (status IN ('active','cancelled','expired'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE sub_invoices (
  id              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  subscription_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seller_id       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount_rial     BIGINT NOT NULL,
  period_start    DATETIME(6) NOT NULL,
  period_end      DATETIME(6) NOT NULL,
  due_at          DATETIME(6) NOT NULL,
  status          VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'open',
  paid_at         DATETIME(6) NULL,
  created_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_sub_invoice_period (subscription_id, period_start),
  KEY ix_sub_invoice_seller (seller_id, created_at),
  CONSTRAINT fk_sub_invoice_sub FOREIGN KEY (subscription_id) REFERENCES sub_subscriptions(id),
  CONSTRAINT chk_sub_invoice_status CHECK (status IN ('open','paid','void')),
  CONSTRAINT chk_sub_invoice_amount CHECK (amount_rial >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

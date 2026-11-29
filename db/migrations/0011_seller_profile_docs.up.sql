-- مدرک جایگزین‌شده (پس از تغییر مدرک مؤثر) و شخص تماس فروشنده
ALTER TABLE seller_application_documents DROP CONSTRAINT chk_seller_app_doc_status;
--//
ALTER TABLE seller_application_documents ADD CONSTRAINT chk_seller_app_doc_status CHECK (status IN ('uploaded','accepted','needs_fix','superseded'));
--//
CREATE TABLE seller_contacts (
  seller_id  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  name       VARCHAR(100) NOT NULL,
  role_title VARCHAR(60) NULL,
  mobile     VARCHAR(11) CHARACTER SET ascii COLLATE ascii_bin NULL,
  email      VARCHAR(120) NULL,
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  CONSTRAINT fk_seller_contact FOREIGN KEY (seller_id) REFERENCES sellers_sellers(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- بستهٔ جدید: درخواست همکاری فروشنده (جرنی ثبت‌نام). مالکیت فقط از نشست؛ هیچ نقش فروش/تسویه‌ای از ثبت‌نام ساخته نمی‌شود.
-- بخش‌های حساس (هویت، بانک) در سرور با AES-256-GCM مهر می‌شوند؛ مدارک فقط در storage خصوصی با شناسهٔ شیء (نه URL عمومی).
CREATE TABLE seller_applications (
  id           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status       VARCHAR(20) NOT NULL DEFAULT 'draft',
  entity_type  VARCHAR(10) NULL,
  version      INT NOT NULL DEFAULT 1,
  store_slug   VARCHAR(60) CHARACTER SET ascii COLLATE ascii_bin NULL,
  public_message TEXT NULL,
  seller_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  awaiting_final_terms TINYINT NOT NULL DEFAULT 0,
  submitted_at DATETIME(6) NULL,
  decided_at   DATETIME(6) NULL,
  created_at   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  active_key   VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin AS (IF(status IN ('draft','submitted','under_review','changes_requested','resubmitted'), CONCAT(RTRIM(user_id),''), NULL)) VIRTUAL,
  UNIQUE KEY uq_seller_app_active (active_key),
  UNIQUE KEY uq_seller_app_slug (store_slug),
  KEY ix_seller_app_status (status, submitted_at),
  CONSTRAINT fk_seller_app_user FOREIGN KEY (user_id) REFERENCES iam_users(id),
  CONSTRAINT fk_seller_app_seller FOREIGN KEY (seller_id) REFERENCES sellers_sellers(id),
  CONSTRAINT chk_seller_app_status CHECK (status IN ('draft','submitted','under_review','changes_requested','resubmitted','approved','rejected','withdrawn')),
  CONSTRAINT chk_seller_app_entity CHECK (entity_type IS NULL OR entity_type IN ('personal','company'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE seller_application_sections (
  application_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  section        VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  payload        MEDIUMTEXT NOT NULL,
  sealed         TINYINT NOT NULL DEFAULT 0,
  updated_at     DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (application_id, section),
  CONSTRAINT fk_seller_app_sec FOREIGN KEY (application_id) REFERENCES seller_applications(id),
  CONSTRAINT chk_seller_app_sec CHECK (section IN ('account','identity','store','locations','bank','operations'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE seller_application_documents (
  id             CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  application_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  doc_type       VARCHAR(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  object_key     VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sha256         CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  size_bytes     INT NOT NULL,
  mime           VARCHAR(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status         VARCHAR(12) NOT NULL DEFAULT 'uploaded',
  review_reason  VARCHAR(300) NULL,
  public_consent TINYINT NOT NULL DEFAULT 0,
  created_at     DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY ix_seller_app_doc (application_id, doc_type),
  CONSTRAINT fk_seller_app_doc FOREIGN KEY (application_id) REFERENCES seller_applications(id),
  CONSTRAINT chk_seller_app_doc_status CHECK (status IN ('uploaded','accepted','needs_fix')),
  CONSTRAINT chk_seller_app_doc_size CHECK (size_bytes BETWEEN 1 AND 10485760)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE seller_application_events (
  id             BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  application_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  actor_id       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  action         VARCHAR(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  from_status    VARCHAR(20) NULL,
  to_status      VARCHAR(20) NULL,
  public_message TEXT NULL,
  internal_note  TEXT NULL,
  created_at     DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY ix_seller_app_ev (application_id, id),
  CONSTRAINT fk_seller_app_ev FOREIGN KEY (application_id) REFERENCES seller_applications(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TRIGGER trg_seller_app_ev_no_update BEFORE UPDATE ON seller_application_events FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'seller_application_events is append-only'; END;
--//
CREATE TRIGGER trg_seller_app_ev_no_delete BEFORE DELETE ON seller_application_events FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'seller_application_events is append-only'; END;
--//
CREATE TABLE seller_terms_versions (
  id         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  version    INT NOT NULL,
  status     VARCHAR(10) NOT NULL DEFAULT 'proposed',
  title      VARCHAR(150) NOT NULL,
  body       MEDIUMTEXT NOT NULL,
  body_hash  CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_seller_terms_ver (version),
  CONSTRAINT chk_seller_terms_status CHECK (status IN ('proposed','published'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE seller_terms_acceptances (
  application_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  terms_version_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  body_hash        CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  marketing_consent TINYINT NOT NULL DEFAULT 0,
  accepted_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (application_id, terms_version_id),
  CONSTRAINT fk_seller_acc_app FOREIGN KEY (application_id) REFERENCES seller_applications(id),
  CONSTRAINT fk_seller_acc_ver FOREIGN KEY (terms_version_id) REFERENCES seller_terms_versions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

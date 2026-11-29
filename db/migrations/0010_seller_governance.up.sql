-- نسخه‌بندی فروشنده، دروازهٔ فعال‌سازی، پیش‌نمایش گروهی، قرارداد تغییرناپذیر، نشانی‌ها و مشخصات کسب‌وکار
ALTER TABLE sellers_sellers
  ADD COLUMN version INT NOT NULL DEFAULT 1,
  ADD COLUMN subscription_starts_at DATETIME(6) NULL,
  ADD COLUMN subscription_ends_at DATETIME(6) NULL,
  ADD COLUMN settlement_enabled TINYINT NOT NULL DEFAULT 0,
  ADD COLUMN onboarding_required TINYINT NOT NULL DEFAULT 0,
  ADD COLUMN logo_key VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN logo_mime VARCHAR(30) CHARACTER SET ascii COLLATE ascii_bin NULL;
--//
-- فروشندگانی که پیش از این دروازه ساخته شده‌اند (seed/دستی) بدون پرونده‌اند؛ برای آن‌ها تسویه همان وضع قبلی را دارد
UPDATE sellers_sellers SET settlement_enabled = 1 WHERE status = 'active';
--//
CREATE TABLE seller_verifications (
  id         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  seller_id  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind       VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  method     VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status     VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reference  VARCHAR(120) NULL,
  reason     VARCHAR(300) NULL,
  actor_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  superseded_at DATETIME(6) NULL,
  superseded_reason VARCHAR(120) NULL,
  KEY ix_seller_verif (seller_id, kind, superseded_at),
  CONSTRAINT fk_seller_verif_seller FOREIGN KEY (seller_id) REFERENCES sellers_sellers(id),
  CONSTRAINT chk_seller_verif_kind CHECK (kind IN ('identity','bank')),
  CONSTRAINT chk_seller_verif_method CHECK (method IN ('manual','official_inquiry')),
  CONSTRAINT chk_seller_verif_status CHECK (status IN ('approved','rejected'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE seller_bulk_previews (
  id           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  actor_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  changes      TEXT NOT NULL,
  snapshot     MEDIUMTEXT NOT NULL,
  defaults_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  effective_at DATETIME(6) NOT NULL,
  created_at   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  expires_at   DATETIME(6) NOT NULL,
  applied_at   DATETIME(6) NULL,
  result       MEDIUMTEXT NULL,
  KEY ix_seller_bulk_prev_actor (actor_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
ALTER TABLE seller_application_documents
  ADD COLUMN reviewed_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN reviewed_at DATETIME(6) NULL;
--//
ALTER TABLE seller_terms_versions
  ADD COLUMN created_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN owner_approved_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN owner_approved_at DATETIME(6) NULL,
  ADD COLUMN published_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN published_at DATETIME(6) NULL;
--//
ALTER TABLE seller_terms_versions DROP CONSTRAINT chk_seller_terms_status;
--//
ALTER TABLE seller_terms_versions ADD CONSTRAINT chk_seller_terms_status CHECK (status IN ('proposed','approved','published','superseded'));
--//
CREATE TRIGGER trg_seller_terms_immutable BEFORE UPDATE ON seller_terms_versions FOR EACH ROW
BEGIN
  IF OLD.status IN ('published','superseded') AND (NEW.body <> OLD.body OR NEW.body_hash <> OLD.body_hash OR NEW.version <> OLD.version OR NEW.title <> OLD.title) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'published terms are immutable';
  END IF;
  IF OLD.status = 'superseded' AND NEW.status <> 'superseded' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'superseded terms cannot be revived';
  END IF;
END
--//
CREATE TRIGGER trg_seller_terms_no_delete BEFORE DELETE ON seller_terms_versions FOR EACH ROW
BEGIN
  IF OLD.status IN ('published','superseded') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'published terms cannot be deleted'; END IF;
END
--//
CREATE TRIGGER trg_seller_acc_no_update BEFORE UPDATE ON seller_terms_acceptances FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'acceptance evidence is append-only'; END
--//
CREATE TRIGGER trg_seller_acc_no_delete BEFORE DELETE ON seller_terms_acceptances FOR EACH ROW
BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'acceptance evidence is append-only'; END
--//
CREATE TABLE seller_addresses (
  seller_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind      VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  province  VARCHAR(60) NOT NULL,
  city      VARCHAR(60) NOT NULL,
  address   VARCHAR(400) NOT NULL,
  postal_code VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NULL,
  contact_name   VARCHAR(100) NULL,
  contact_mobile VARCHAR(11) CHARACTER SET ascii COLLATE ascii_bin NULL,
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (seller_id, kind),
  CONSTRAINT fk_seller_addr FOREIGN KEY (seller_id) REFERENCES sellers_sellers(id),
  CONSTRAINT chk_seller_addr_kind CHECK (kind IN ('origin','warehouse','returns'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE business_profile (
  id          TINYINT NOT NULL PRIMARY KEY,
  brand_name  VARCHAR(100) NULL,
  legal_name  VARCHAR(150) NULL,
  contact_phone VARCHAR(30) NULL,
  contact_email VARCHAR(120) NULL,
  address     VARCHAR(400) NULL,
  version     INT NOT NULL DEFAULT 1,
  updated_by  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  updated_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  CONSTRAINT chk_business_single CHECK (id = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
INSERT INTO business_profile(id) VALUES (1);

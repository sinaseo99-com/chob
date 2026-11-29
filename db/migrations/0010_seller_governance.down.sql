DROP TABLE business_profile;
--//
DROP TABLE seller_addresses;
--//
DROP TRIGGER trg_seller_acc_no_delete;
--//
DROP TRIGGER trg_seller_acc_no_update;
--//
DROP TRIGGER trg_seller_terms_no_delete;
--//
DROP TRIGGER trg_seller_terms_immutable;
--//
UPDATE seller_terms_versions SET status = 'proposed' WHERE status = 'approved';
--//
ALTER TABLE seller_terms_versions DROP CONSTRAINT chk_seller_terms_status;
--//
ALTER TABLE seller_terms_versions ADD CONSTRAINT chk_seller_terms_status CHECK (status IN ('proposed','published'));
--//
ALTER TABLE seller_terms_versions DROP COLUMN published_at, DROP COLUMN published_by, DROP COLUMN owner_approved_at, DROP COLUMN owner_approved_by, DROP COLUMN created_by;
--//
ALTER TABLE seller_application_documents DROP COLUMN reviewed_at, DROP COLUMN reviewed_by;
--//
DROP TABLE seller_bulk_previews;
--//
DROP TABLE seller_verifications;
--//
ALTER TABLE sellers_sellers DROP COLUMN logo_mime, DROP COLUMN logo_key, DROP COLUMN onboarding_required, DROP COLUMN settlement_enabled, DROP COLUMN subscription_ends_at, DROP COLUMN subscription_starts_at, DROP COLUMN version;

DROP TABLE IF EXISTS seller_contacts;
--//
UPDATE seller_application_documents SET status = 'needs_fix' WHERE status = 'superseded';
--//
ALTER TABLE seller_application_documents DROP CONSTRAINT chk_seller_app_doc_status;
--//
ALTER TABLE seller_application_documents ADD CONSTRAINT chk_seller_app_doc_status CHECK (status IN ('uploaded','accepted','needs_fix'));

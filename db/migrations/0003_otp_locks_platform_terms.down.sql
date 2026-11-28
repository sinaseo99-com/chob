ALTER TABLE sellers_sellers DROP CONSTRAINT chk_sellers_platform_terms_v2;
--//
ALTER TABLE sellers_sellers ADD CONSTRAINT chk_sellers_platform_terms CHECK (kind <> 'platform' OR (commission_bp = 0 AND subscription_state = 'exempt'));
--//
DROP TABLE IF EXISTS iam_rate_locks;

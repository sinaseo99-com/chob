DELETE FROM site_config WHERE ckey NOT IN ('seo','appearance');
--//
ALTER TABLE site_config DROP CONSTRAINT chk_site_config_key;
--//
ALTER TABLE site_config ADD CONSTRAINT chk_site_config_key CHECK (ckey IN ('seo','appearance'));

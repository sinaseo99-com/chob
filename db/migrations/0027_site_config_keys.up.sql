-- کلیدهای تازهٔ تنظیمات سایت: همگانی، گفت‌وگو، رسانه
ALTER TABLE site_config DROP CONSTRAINT chk_site_config_key;
--//
ALTER TABLE site_config ADD CONSTRAINT chk_site_config_key CHECK (ckey IN ('seo','appearance','general','discussion','media'));

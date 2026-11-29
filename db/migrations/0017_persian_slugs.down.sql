-- بازگردانی: نامک‌های غیرِ ASCII نمی‌توانند در ستون ascii بمانند. نامک مقاله/صفحه/نویسنده به «x-<شناسه>» تغییر می‌کند (محتوا حفظ می‌شود)
-- و ردیف‌های مشتقِ ریدایرکت/۴۰۴ با مسیر غیرِ ASCII حذف می‌شوند.
UPDATE content_articles SET slug = CONCAT('x-', LEFT(id, 8)) WHERE CHAR_LENGTH(slug) <> LENGTH(slug);
--//
UPDATE content_pages SET slug = CONCAT('x-', LEFT(id, 8)) WHERE CHAR_LENGTH(slug) <> LENGTH(slug);
--//
UPDATE content_authors SET slug = CONCAT('x-', LEFT(id, 8)) WHERE CHAR_LENGTH(slug) <> LENGTH(slug);
--//
DELETE FROM seo_redirects WHERE CHAR_LENGTH(from_path) <> LENGTH(from_path);
--//
DELETE FROM seo_404 WHERE CHAR_LENGTH(path) <> LENGTH(path);
--//
ALTER TABLE content_authors MODIFY slug VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL;
--//
ALTER TABLE content_articles MODIFY slug VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL;
--//
ALTER TABLE content_pages MODIFY slug VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL;
--//
ALTER TABLE seo_redirects MODIFY from_path VARCHAR(300) CHARACTER SET ascii COLLATE ascii_bin NOT NULL;
--//
ALTER TABLE seo_404 MODIFY path VARCHAR(300) CHARACTER SET ascii COLLATE ascii_bin NOT NULL;

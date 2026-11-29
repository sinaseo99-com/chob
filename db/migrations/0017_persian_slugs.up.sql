-- نامک و مسیرهای فارسی: ستون‌های ascii به utf8mb4_bin (مقایسهٔ دقیق؛ بدون نادیده‌گرفتن نیم‌فاصله) تبدیل می‌شوند.
-- طول ستون‌ها با سقف API (۱۰۰ نویسه) هم‌خوان می‌شود.
ALTER TABLE content_authors MODIFY slug VARCHAR(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;
--//
ALTER TABLE content_articles MODIFY slug VARCHAR(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;
--//
ALTER TABLE content_pages MODIFY slug VARCHAR(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;
--//
ALTER TABLE seo_redirects MODIFY from_path VARCHAR(300) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;
--//
ALTER TABLE seo_404 MODIFY path VARCHAR(300) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;

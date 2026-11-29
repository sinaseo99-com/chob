CREATE TABLE content_revisions (
  id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  kind        VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  ref_id      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  version     INT NOT NULL,
  snapshot    LONGTEXT NOT NULL,
  created_by  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_content_revisions (kind, ref_id, version),
  CONSTRAINT chk_content_revisions_kind CHECK (kind IN ('article','page'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
INSERT INTO content_revisions(id, kind, ref_id, version, snapshot, created_by)
SELECT UUID(), 'article', id, version, JSON_OBJECT('slug', slug, 'title', title, 'excerpt', excerpt, 'body', body, 'authorId', author_id, 'category', category, 'status', status, 'seoTitle', seo_title, 'seoDescription', seo_description, 'noindex', noindex = 1, 'canonical', canonical, 'coverMediaId', cover_media_id), created_by FROM content_articles;
--//
INSERT INTO content_revisions(id, kind, ref_id, version, snapshot, created_by)
SELECT UUID(), 'page', id, version, JSON_OBJECT('slug', slug, 'title', title, 'blocks', JSON_EXTRACT(blocks, '$'), 'status', status, 'seoTitle', seo_title, 'seoDescription', seo_description, 'noindex', noindex = 1), created_by FROM content_pages;

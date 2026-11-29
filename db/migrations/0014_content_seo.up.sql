-- بستهٔ ۶: محتوا (نویسنده/مقاله/صفحه با بلوک)، نظرات، منو/فوتر، ریدایرکت و پایش ۴۰۴، رسانه و پیام‌های تماس. همه سروری و نسخه‌دار.
CREATE TABLE content_authors (
  id         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  slug       VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  name       VARCHAR(120) NOT NULL,
  bio        VARCHAR(1000) NOT NULL DEFAULT '',
  status     VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'active',
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_content_authors_slug (slug),
  CONSTRAINT chk_content_authors_status CHECK (status IN ('active','hidden'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE content_articles (
  id              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  slug            VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title           VARCHAR(200) NOT NULL,
  excerpt         VARCHAR(500) NOT NULL DEFAULT '',
  body            MEDIUMTEXT NOT NULL,
  author_id       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  category        VARCHAR(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'general',
  status          VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'draft',
  publish_at      DATETIME(6) NULL,
  published_at    DATETIME(6) NULL,
  seo_title       VARCHAR(160) NOT NULL DEFAULT '',
  seo_description VARCHAR(320) NOT NULL DEFAULT '',
  noindex         TINYINT(1) NOT NULL DEFAULT 0,
  canonical       VARCHAR(300) NULL,
  cover_media_id  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  version         INT NOT NULL DEFAULT 1,
  created_by      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_content_articles_slug (slug),
  KEY ix_content_articles_pub (status, publish_at),
  CONSTRAINT fk_content_articles_author FOREIGN KEY (author_id) REFERENCES content_authors(id),
  CONSTRAINT chk_content_articles_status CHECK (status IN ('draft','scheduled','published','archived') AND (status <> 'scheduled' OR publish_at IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE content_pages (
  id              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  slug            VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title           VARCHAR(200) NOT NULL,
  blocks          MEDIUMTEXT NOT NULL,
  status          VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'draft',
  publish_at      DATETIME(6) NULL,
  seo_title       VARCHAR(160) NOT NULL DEFAULT '',
  seo_description VARCHAR(320) NOT NULL DEFAULT '',
  noindex         TINYINT(1) NOT NULL DEFAULT 0,
  version         INT NOT NULL DEFAULT 1,
  created_by      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_content_pages_slug (slug),
  CONSTRAINT chk_content_pages_status CHECK (status IN ('draft','scheduled','published','archived') AND (status <> 'scheduled' OR publish_at IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE content_comments (
  id           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  article_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  author_name  VARCHAR(100) NOT NULL,
  body         VARCHAR(1000) NOT NULL,
  status       VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'pending',
  created_at   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  moderated_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  moderated_at DATETIME(6) NULL,
  KEY ix_content_comments_article (article_id, status, created_at),
  KEY ix_content_comments_user (user_id, created_at),
  CONSTRAINT fk_content_comments_article FOREIGN KEY (article_id) REFERENCES content_articles(id),
  CONSTRAINT chk_content_comments_status CHECK (status IN ('pending','approved','rejected'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE content_menus (
  location   VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  items      MEDIUMTEXT NOT NULL,
  version    INT NOT NULL DEFAULT 1,
  updated_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  CONSTRAINT chk_content_menus_location CHECK (location IN ('header','mega','mobile','footer'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE seo_redirects (
  id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  from_path   VARCHAR(300) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  to_path     VARCHAR(500) NOT NULL,
  status_code INT NOT NULL DEFAULT 301,
  active      TINYINT(1) NOT NULL DEFAULT 1,
  hits        BIGINT NOT NULL DEFAULT 0,
  created_by  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_seo_redirects_from (from_path),
  CONSTRAINT chk_seo_redirects_code CHECK (status_code IN (301,302,307,308))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE seo_404 (
  path       VARCHAR(300) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  hits       BIGINT NOT NULL DEFAULT 1,
  status     VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'open',
  first_seen DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  last_seen  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY ix_seo_404_hits (status, hits),
  CONSTRAINT chk_seo_404_status CHECK (status IN ('open','ignored','redirected'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE media_files (
  id            CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  storage_key   VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  mime          VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  size_bytes    INT NOT NULL,
  alt           VARCHAR(200) NOT NULL DEFAULT '',
  original_name VARCHAR(160) NOT NULL DEFAULT '',
  uploaded_by   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at    DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_media_files_key (storage_key),
  CONSTRAINT chk_media_files_mime CHECK (mime IN ('image/png','image/jpeg','image/webp') AND size_bytes > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE contact_messages (
  id         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  name       VARCHAR(100) NOT NULL,
  mobile     VARCHAR(11) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  subject    VARCHAR(150) NOT NULL,
  body       VARCHAR(2000) NOT NULL,
  status     VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'new',
  note       VARCHAR(500) NULL,
  handled_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  handled_at DATETIME(6) NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY ix_contact_messages_status (status, created_at),
  KEY ix_contact_messages_mobile (mobile, created_at),
  CONSTRAINT chk_contact_messages_status CHECK (status IN ('new','read','answered','spam'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

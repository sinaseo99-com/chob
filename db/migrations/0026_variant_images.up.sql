-- تصویر گالری می‌تواند به یک «تنوع» همان محصول وصل شود؛ variant_id تهی = تصویر عمومی محصول.
ALTER TABLE catalog_product_images ADD COLUMN variant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER product_id,
  ADD KEY ix_cpi_variant (variant_id),
  ADD CONSTRAINT fk_cpi_variant FOREIGN KEY (variant_id) REFERENCES catalog_variants(id) ON DELETE SET NULL;

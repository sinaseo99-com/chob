/**
 * دادهٔ نمونهٔ محلی (فقط development/test): مدیر، ۴ فروشنده، ۳ مالک فروشنده، ۲ مشتری با نشانی.
 * شماره‌ها ساختگی‌اند و هیچ پیامکی به آن‌ها نمی‌رود. در staging/production اجرا نمی‌شود.
 */
import { randomUUID, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createStock } from "../inventory/stock.js";
import { createPool, tx, type Pool } from "../db/pool.js";
import { loadConfig, isDevLike } from "../shared/config.js";

export const SEED_MOBILES = { admin: "09120000001", armanOwner: "09120000011", choobOwner: "09120000012", avangOwner: "09120000013", customer1: "09120000021", customer2: "09120000022" } as const;

export async function seedDev(pool: Pool) {
  await tx(pool, async (q) => {
    const user = async (mobile: string, name: string, roles: string[]) => {
      const ex = (await q.query<{ id: string }>("SELECT id FROM iam_users WHERE mobile = $1", [mobile])).rows[0];
      if (ex) return ex.id;
      const id = randomUUID();
      await q.query("INSERT INTO iam_users(id, mobile, display_name) VALUES ($1,$2,$3)", [id, mobile, name]);
      for (const r of roles) await q.query("INSERT INTO iam_user_roles(user_id, role) VALUES ($1,$2)", [id, r]);
      return id;
    };
    const seller = async (s: { slug: string; name: string; city: string; kind?: string; commission: number | null; deposit: boolean; depositBp?: number | null; sub: string; shipping: number }) => {
      const ex = (await q.query<{ id: string }>("SELECT id FROM sellers_sellers WHERE slug = $1", [s.slug])).rows[0];
      if (ex) return ex.id;
      const id = randomUUID();
      await q.query("INSERT INTO sellers_sellers(id, slug, name, city, kind, commission_bp, deposit_enabled, deposit_bp, subscription_state, shipping_rial) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [id, s.slug, s.name, s.city, s.kind ?? "third_party", s.commission, s.deposit, s.depositBp ?? null, s.sub, BigInt(s.shipping)]);
      return id;
    };
    const member = (sid: string, uid: string) => q.query("INSERT IGNORE INTO sellers_members(seller_id, user_id, member_role) VALUES ($1,$2,'owner')", [sid, uid]);
    await user(SEED_MOBILES.admin, "مدیر خانه‌آرا", ["admin", "customer"]);
    const arman = await seller({ slug: "arman", name: "مبلمان آرام", city: "تهران", commission: 800, deposit: true, sub: "active", shipping: 4500000 });
    const choob = await seller({ slug: "choob", name: "خانه چوب", city: "اصفهان", commission: 0, deposit: false, sub: "active", shipping: 3800000 });
    const avang = await seller({ slug: "avang", name: "کارگاه آونگ", city: "شیراز", commission: null, deposit: true, sub: "expired", shipping: 4200000 });
    await seller({ slug: "own", name: "فروشگاه خانه‌آرا", city: "تهران", kind: "platform", commission: 0, deposit: false, sub: "exempt", shipping: 3500000 });
    await q.query("UPDATE sellers_sellers SET settlement_enabled = 1 WHERE slug IN ('arman','choob') AND onboarding_required = 0"); // نمونهٔ قدیمی: مجوز تسویه صریحاً روشن (نه ضمنی)
    await member(arman, await user(SEED_MOBILES.armanOwner, "مالک مبلمان آرام", ["customer"]));
    await member(choob, await user(SEED_MOBILES.choobOwner, "مالک خانه چوب", ["customer"]));
    await member(avang, await user(SEED_MOBILES.avangOwner, "مالک کارگاه آونگ", ["customer"]));
    for (const [m, name, city] of [[SEED_MOBILES.customer1, "مشتری نمونه ۱", "تهران"], [SEED_MOBILES.customer2, "مشتری نمونه ۲", "اصفهان"]] as const) {
      const uid = await user(m, name, ["customer"]);
      if (!(await q.query("SELECT 1 FROM customers_addresses WHERE user_id = $1", [uid])).rowCount)
        await q.query("INSERT INTO customers_addresses(id, user_id, label, recipient, mobile, city, address, postal_code) VALUES ($1,$2,'خانه',$3,$4,$5,'نشانی نمونه برای آزمایش، پلاک ۱، واحد ۲','1234567890')", [randomUUID(), uid, name, m, city]);
    }
    // پیش‌فرض‌های پلتفرم: «نمونه» (state=sample)؛ آمادگی انتشار آن‌ها را همچنان مانع می‌داند
    for (const [key, bp] of [["revenue.commission.default_bp", 1000], ["payments.deposit.default_bp", 3000]] as const)
      if (!(await q.query("SELECT 1 FROM config_setting_values WHERE setting_key = $1", [key])).rowCount)
        await q.query("INSERT INTO config_setting_values(id, setting_key, value, state, set_by, reason) VALUES (UUID(), $1, $2, 'sample', 'seed:dev', 'مقدار نمونهٔ محلی')", [key, String(bp)]);
    // مبنای محاسبه و مدت رزرو: نمونه (تأیید تجاری نشده)
    for (const [key, v] of [["revenue.commission.base", '"items"'], ["payments.deposit.base", '"total"'], ["orders.reservation.hold_minutes", "60"]] as const)
      if (!(await q.query("SELECT 1 FROM config_setting_values WHERE setting_key = $1", [key])).rowCount)
        await q.query("INSERT INTO config_setting_values(id, setting_key, value, state, set_by, reason) VALUES (UUID(), $1, $2, 'sample', 'seed:dev', 'مقدار نمونهٔ محلی')", [key, v]);
  });
}

/** متن «نمونه» شرایط همکاری: فقط dev/test و همیشه proposed؛ متن حقوقی نیست و پذیرش آن ممکن نیست تا مدیر نسخهٔ نهایی منتشر کند. */
export async function seedSellerTermsSample(pool: Pool) {
  const have = await pool.query("SELECT 1 AS x FROM seller_terms_versions LIMIT 1"); if (have.rows.length) return;
  const body = "متن نمونهٔ آزمایشی شرایط همکاری؛ قرارداد یا متن حقوقی واقعی نیست و باید توسط مالک جایگزین و منتشر شود.";
  await pool.query("INSERT INTO seller_terms_versions(id, version, status, title, body, body_hash) VALUES ($1,1,'proposed','شرایط همکاری (نمونهٔ پیشنهادی)',$2,$3)", [randomUUID(), body, createHash("sha256").update(body).digest("hex")]);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const cfg = loadConfig();
  if (!isDevLike(cfg)) { console.error("seed فقط در development/test مجاز است"); process.exit(2); }
  const pool = createPool(cfg.DATABASE_URL, 2);
  await seedDev(pool); await seedCatalog(pool); await seedSellerTermsSample(pool); await pool.end();
  console.log("دادهٔ نمونهٔ محلی ساخته شد:", cfg.DATABASE_URL);
}

interface SampleProduct { id: string; title: string; category: string; seller: string; price: string; image: string; gallery: string[]; ready: boolean; material: string; color: string; style: string; width: number; height: number; depth: number; stock: number; sku: string; status: string; description: string; seoTitle: string; seoDescription: string; seoKeyword: string }

/** کاتالوگ نمونه (is_sample=1) از دادهٔ بستهٔ طراحی. فقط dev/test؛ idempotent. محصول نمونهٔ منتشرشده مانع آمادگی انتشار می‌شود. */
export async function seedCatalog(pool: Pool) {
  const data = JSON.parse(readFileSync(join(import.meta.dirname, "sample-catalog.json"), "utf8")) as { categories: { slug: string; title: string }[]; products: SampleProduct[] };
  await tx(pool, async (q) => {
    let pos = 0;
    for (const c of data.categories) await q.query("INSERT IGNORE INTO catalog_categories(id, slug, title, position) VALUES ($1,$2,$3,$4)", [randomUUID(), c.slug, c.title, pos++]);
    for (const p of data.products) {
      if ((await q.query("SELECT 1 FROM catalog_products WHERE slug = $1", [p.id])).rowCount) continue;
      const seller = (await q.query<{ id: string }>("SELECT id FROM sellers_sellers WHERE slug = $1", [p.seller])).rows[0]!;
      const cat = (await q.query<{ id: string }>("SELECT id FROM catalog_categories WHERE slug = $1", [p.category])).rows[0]!;
      const id = randomUUID();
      await q.query(`INSERT INTO catalog_products(id, seller_id, slug, title, category_id, status, price_rial, image, gallery, material, color, style, width_cm, height_cm, depth_cm, ready, description, seo_title, seo_description, seo_keyword, extra, is_sample, published_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,'{}',1, ${p.status === "published" ? "UTC_TIMESTAMP(6)" : "NULL"})`,
        [id, seller.id, p.id, p.title, cat.id, p.status, BigInt(p.price), p.image, JSON.stringify(p.gallery), p.material, p.color, p.style, p.width, p.height, p.depth, p.ready, p.description ?? "", p.seoTitle ?? "", p.seoDescription ?? "", p.seoKeyword ?? ""]);
      const vid = randomUUID();
      await q.query("INSERT INTO catalog_variants(id, product_id, seller_id, sku, name, position, is_default) VALUES ($1,$2,$3,$4,'پیش‌فرض',0,1)", [vid, id, seller.id, p.sku]);
      await createStock(q, vid, p.stock, { reason: "دادهٔ نمونه", ref: `seed:${p.id}` });
    }
  });
}

/** محتوای نمونهٔ توسعه: نویسنده و راهنماهای خرید (عنوان/خلاصهٔ آن‌ها از بستهٔ طراحی). متن کامل فقط برای «sofa-guide» است؛
 *  بقیه فقط خلاصه دارند و باید از پنل ویرایش شوند. محتوای واقعی نیست و فقط در seed توسعه/آزمون اجرا می‌شود. */
/** طبقه‌بندی نمونه فقط از دادهٔ خود محصولات: ویژگی «جنس» از ستون material و برچسب «آماده ارسال» از ready؛ برند ساخته نمی‌شود (برندی در دادهٔ محصول نیست). */
export async function seedTaxonomy(pool: Pool) {
  const ensure = async (table: string, slug: string, title: string, extra = "") => { const r = (await pool.query<{ id: string }>(`SELECT id FROM ${table} WHERE slug = $1`, [slug])).rows[0]; if (r) return r.id; const id = randomUUID(); await pool.query(`INSERT INTO ${table}(id, slug, title${extra ? ", " + extra.split("=")[0] : ""}) VALUES ($1,$2,$3${extra ? ", " + extra.split("=")[1] : ""})`, [id, slug, title]); return id; };
  const attr = await ensure("catalog_attributes", "material", "جنس"), tag = await ensure("catalog_tags", "ready", "آماده ارسال");
  for (const p of (await pool.query<{ id: string; material: string; ready: number }>("SELECT id, material, ready FROM catalog_products WHERE status = 'published'")).rows) {
    const m = String(p.material ?? "").trim().split(/[،,]/)[0]?.trim(); if (m) await pool.query("INSERT IGNORE INTO catalog_attribute_values(product_id, attribute_id, value) VALUES ($1,$2,$3)", [p.id, attr, m.slice(0, 100)]);
    if (p.ready) await pool.query("INSERT IGNORE INTO catalog_product_tags(product_id, tag_id) VALUES ($1,$2)", [p.id, tag]);
  }
}
export async function seedContent(pool: Pool) {
  await seedTaxonomy(pool);
  const guides = (JSON.parse(readFileSync(join(import.meta.dirname, "sample-articles.json"), "utf8")) as { id: string; title: string; category: string; excerpt: string }[]).map((g) => ({ ...g, slug: g.id }));
  const creator = (await pool.query<{ id: string }>("SELECT id FROM iam_users ORDER BY created_at, id LIMIT 1")).rows[0]!.id;
  const full = readFileSync(join(import.meta.dirname, "sample-guide-sofa.txt"), "utf8");
  const ex = (await pool.query<{ id: string }>("SELECT id FROM content_authors WHERE slug = 'sara-rad'")).rows[0];
  const authorId = ex?.id ?? randomUUID();
  if (!ex) await pool.query("INSERT INTO content_authors(id, slug, name, bio, status) VALUES ($1,'sara-rad','سارا راد','نویسندهٔ چیدمان و راهنمای خرید (نمونهٔ آزمایشی)','active')", [authorId]);
  for (const g of guides) {
    await pool.query("INSERT IGNORE INTO content_articles(id, slug, title, excerpt, body, author_id, category, status, published_at, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,'published',CURRENT_TIMESTAMP(6),$8)", [randomUUID(), g.slug, g.title, g.excerpt, g.slug === "sofa-guide" ? full : g.excerpt, authorId, g.category, creator]);
  }
  // صفحه‌های حقوقی/راهنما: متن نمونهٔ توسعه (نیازمند تأیید حقوقی؛ واقعی نیست)
  const pagesData = JSON.parse(readFileSync(join(import.meta.dirname, "sample-pages.json"), "utf8")) as { slug: string; title: string; body: string; status: string }[];
  for (const g of pagesData) await pool.query("INSERT IGNORE INTO content_pages(id, slug, title, blocks, status, created_by) VALUES ($1,$2,$3,$4,$5,$6)", [randomUUID(), g.slug, g.title, JSON.stringify([{ type: "text", heading: "", body: g.body }]), g.status, creator]);
  // منوها از همین صفحه‌ها و دسته‌های موجود
  const link = (label: string, href: string) => ({ label, href });
  const menus = { header: [link("مبلمان", "/category?cat=sofa"), link("میز و صندلی", "/category?cat=table"), link("سرویس خواب", "/category?cat=bed"), link("کمد و کتابخانه", "/category?cat=storage"), link("مجله", "/blog")], mobile: [link("همه محصولات", "/category"), link("مجله", "/blog"), link("پیگیری سفارش", "/order")], footer: [link("پرسش‌های پرتکرار", "/faq"), link("شیوهٔ ارسال", "/shipping"), link("شرایط مرجوعی", "/returns"), link("حریم خصوصی", "/privacy"), link("دربارهٔ ما", "/about"), link("تماس با ما", "/contact")] };
  for (const [loc, items] of Object.entries(menus)) await pool.query("INSERT IGNORE INTO content_menus(location, items, version, updated_by) VALUES ($1,$2,1,$3)", [loc, JSON.stringify(items), creator]);
}

import { createHash, randomUUID } from "node:crypto";
import { makeStore } from "../storage/adapter.js";
import { z } from "zod";
import { tx, type Queryable } from "../db/pool.js";
import { invalidateDependent } from "../sellers/activation.js";
import { audit, HttpError, type Deps, type Principal } from "../iam/service.js";
import { hmac } from "../iam/crypto.js";
import { seal, unseal } from "./seal.js";
import { DOC_TYPES, REQUIRED_DOCS, SECTIONS, SECTION_DRAFT, SENSITIVE, mask, missingFields, type SectionName } from "./validate.js";

type Row = Record<string, any>;
const ACTIVE = ["draft", "submitted", "under_review", "changes_requested", "resubmitted"];
const EDITABLE = ["draft", "changes_requested"];
const STEP_OF: Record<SectionName, number> = { account: 1, identity: 2, store: 3, locations: 4, bank: 5, operations: 7 };

/* ───── ذخیرهٔ خصوصی مدارک (آداپتر دیسک؛ تولید باید storage پایدار با دسترسی خصوصی باشد) ───── */
const storeOf = (d: Deps) => makeStore(d.cfg);
function sniff(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.subarray(0, 5).toString("latin1") === "%PDF-") return { mime: "application/pdf", ext: "pdf" };
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" };
  return null; // SVG/HTML/اجرایی و هر نوع دیگر پذیرفته نمی‌شود (نوع واقعی از محتوا، نه از پسوند)
}

/* ───── خواندن ───── */
async function latestApp(q: Queryable, userId: string): Promise<Row | null> {
  return (await q.query<Row>("SELECT * FROM seller_applications WHERE user_id = $1 ORDER BY (status IN ('draft','submitted','under_review','changes_requested','resubmitted')) DESC, created_at DESC LIMIT 1", [userId])).rows[0] ?? null;
}
async function readSections(d: Deps, q: Queryable, appId: string): Promise<Record<string, Row>> {
  const out: Record<string, Row> = {};
  for (const r of (await q.query<Row>("SELECT section, payload, sealed FROM seller_application_sections WHERE application_id = $1", [appId])).rows)
    out[r.section] = r.sealed ? unseal(d.cfg, r.payload) : JSON.parse(r.payload);
  return out;
}
async function currentTerms(q: Queryable) { return (await q.query<Row>("SELECT id, version, status, title, body, body_hash FROM seller_terms_versions WHERE status IN ('published','proposed','approved') ORDER BY (status = 'published') DESC, version DESC LIMIT 1")).rows[0] ?? null; }

function maskSections(secs: Record<string, Row>) {
  const o: Record<string, Row> = JSON.parse(JSON.stringify(secs));
  if (o.identity) { o.identity.nationalId = mask.nationalId(o.identity.nationalId); o.identity.representativeNationalId = mask.nationalId(o.identity.representativeNationalId); }
  if (o.bank) { o.bank.iban = mask.iban(o.bank.iban); o.bank.accountNo = mask.account(o.bank.accountNo); o.bank.cardNo = mask.card(o.bank.cardNo); }
  return o;
}

export async function appDto(d: Deps, q: Queryable, a: Row, opts: { reveal?: boolean } = {}) {
  const secs = await readSections(d, q, a.id);
  const docs = (await q.query<Row>("SELECT id, doc_type, status, review_reason, size_bytes, mime, public_consent, created_at FROM seller_application_documents WHERE application_id = $1 AND status <> 'superseded' ORDER BY created_at", [a.id])).rows;
  const terms = await currentTerms(q);
  const acc = terms ? (await q.query<Row>("SELECT marketing_consent, accepted_at FROM seller_terms_acceptances WHERE application_id = $1 AND terms_version_id = $2", [a.id, terms.id])).rows[0] : null;
  const events = (await q.query<Row>("SELECT action, from_status, to_status, public_message, created_at FROM seller_application_events WHERE application_id = $1 ORDER BY id", [a.id])).rows;
  const entity = a.entity_type ?? (secs.identity?.entityType as string | undefined) ?? null;
  const missing: Record<string, string[]> = {};
  for (const s of SECTIONS) { const m = missingFields(s, secs[s] ?? {}, entity); if (m.length) missing[s] = m; }
  const docTypesHave = new Set(docs.map((x) => x.doc_type));
  const missingDocs = REQUIRED_DOCS(entity).filter((t) => !docTypesHave.has(t));
  const termsOk = terms ? (terms.status === "published" ? !!acc : true) : true;
  return {
    id: a.id, status: a.status, version: a.version, sellerId: a.seller_id ?? null, entityType: entity, publicMessage: a.public_message, submittedAt: a.submitted_at, decidedAt: a.decided_at, awaitingFinalTerms: !!a.awaiting_final_terms,
    editable: EDITABLE.includes(a.status), sections: opts.reveal ? secs : maskSections(secs), missing, documents: docs.map((x) => ({ id: x.id, type: x.doc_type, status: x.status, reason: x.review_reason, size: x.size_bytes, mime: x.mime, publicConsent: !!x.public_consent, createdAt: x.created_at })),
    missingDocuments: missingDocs, terms: terms ? { id: terms.id, version: terms.version, status: terms.status, title: terms.title, body: terms.body, bodyHash: terms.body_hash, final: terms.status === "published", accepted: !!acc, acceptedAt: acc?.accepted_at ?? null, marketingConsent: !!acc?.marketing_consent } : null,
    canSubmit: EDITABLE.includes(a.status) && Object.keys(missing).length === 0 && missingDocs.length === 0 && termsOk,
    history: events.map((e) => ({ action: e.action, to: e.to_status, message: e.public_message, at: e.created_at })),
  };
}

export async function myApplication(d: Deps, p: Principal) {
  const a = await latestApp(d.pool, p.userId); return { application: a ? await appDto(d, d.pool, a) : null };
}

async function myActive(q: Queryable, p: Principal, forUpdate = false): Promise<Row> {
  const a = (await q.query<Row>(`SELECT * FROM seller_applications WHERE user_id = $1 AND status IN ('draft','submitted','under_review','changes_requested','resubmitted') LIMIT 1${forUpdate ? " FOR UPDATE" : ""}`, [p.userId])).rows[0];
  if (!a) throw new HttpError(404, "application_not_found", "درخواست فعالی پیدا نشد.");
  return a;
}
/** پس از پذیرش: مالک فروشنده، پرونده‌اش را فقط برای اصلاح هویت/بانک/مدارک می‌گشاید؛ تأییدهای وابسته باطل می‌شود. */
async function myApproved(q: Queryable, p: Principal, sellerId: string, forUpdate = false): Promise<Row> {
  const a = (await q.query<Row>(`SELECT * FROM seller_applications WHERE user_id = $1 AND seller_id = $2 AND status = 'approved' LIMIT 1${forUpdate ? " FOR UPDATE" : ""}`, [p.userId, sellerId])).rows[0];
  if (!a) throw new HttpError(404, "application_not_found", "پروندهٔ پذیرفته‌شده پیدا نشد.");
  return a;
}
const event = (q: Queryable, id: string, actor: string | null, action: string, from: string | null, to: string | null, pub?: string | null, note?: string | null) =>
  q.query("INSERT INTO seller_application_events(application_id, actor_id, action, from_status, to_status, public_message, internal_note) VALUES ($1,$2,$3,$4,$5,$6,$7)", [id, actor, action, from, to, pub ?? null, note ?? null]);

/* ───── عملیات متقاضی ───── */
export async function startApplication(d: Deps, p: Principal) {
  const existing = await tx(d.pool, async (q) => {
    const a = (await q.query<Row>("SELECT * FROM seller_applications WHERE user_id = $1 AND status IN ('draft','submitted','under_review','changes_requested','resubmitted') LIMIT 1 FOR UPDATE", [p.userId])).rows[0];
    if (a) return a;
    // فروشندهٔ پذیرفته‌شده با ورود دوباره، پیش‌نویس تازه نمی‌سازد (فروشگاه دوم هنوز مسیر جدا ندارد)
    const ok = (await q.query<Row>("SELECT * FROM seller_applications WHERE user_id = $1 AND status = 'approved' ORDER BY created_at DESC LIMIT 1", [p.userId])).rows[0];
    if (ok) return ok;
    const id = randomUUID(); await q.query("INSERT INTO seller_applications(id, user_id) VALUES ($1,$2)", [id, p.userId]);
    await event(q, id, p.userId, "created", null, "draft"); return (await q.query<Row>("SELECT * FROM seller_applications WHERE id = $1", [id])).rows[0]!;
  });
  return { application: await appDto(d, d.pool, existing) };
}

export async function saveSection(d: Deps, p: Principal, section: string, body: unknown, scope?: { sellerId: string }) {
  if (scope && !["identity", "bank"].includes(section)) throw new HttpError(404, "section_not_found", "این بخش پس از پذیرش از این مسیر قابل ویرایش نیست.");
  if (!(section in SECTION_DRAFT)) throw new HttpError(404, "section_not_found", "این مرحله وجود ندارد.");
  const b = z.object({ data: z.record(z.string(), z.unknown()), expectedVersion: z.number().int().optional() }).strict().parse(body);
  const parsed = SECTION_DRAFT[section as SectionName].parse(b.data) as Row;
  return tx(d.pool, async (q) => {
    const a = scope ? await myApproved(q, p, scope.sellerId, true) : await myActive(q, p, true);
    if (!scope && !EDITABLE.includes(a.status)) throw new HttpError(409, "application_locked", "درخواست در حال بررسی است و فعلاً قابل ویرایش نیست.");
    if (scope && section === "identity" && parsed.entityType && a.entity_type && parsed.entityType !== a.entity_type) throw new HttpError(409, "entity_type_locked", "نوع شخصیت پس از پذیرش قابل تغییر نیست.");
    if (b.expectedVersion !== undefined && b.expectedVersion !== a.version) throw new HttpError(409, "stale_version", "پرونده در جای دیگری تغییر کرده است؛ صفحه را تازه کن.");
    if (!scope && section === "store" && parsed.storeSlug) {
      const dup = (await q.query<Row>("SELECT 1 AS x FROM seller_applications WHERE store_slug = $1 AND id <> $2 UNION SELECT 1 FROM sellers_sellers WHERE slug = $1", [parsed.storeSlug, a.id])).rows[0];
      if (dup) throw new HttpError(409, "slug_taken", "این نامک قبلاً استفاده شده است.");
      await q.query("UPDATE seller_applications SET store_slug = $1 WHERE id = $2", [parsed.storeSlug, a.id]);
    }
    if (!scope && section === "identity" && parsed.entityType) {
      if (a.entity_type && a.entity_type !== parsed.entityType) { // تغییر نوع شخصیت: دادهٔ ناسازگار نماند
        await q.query("DELETE FROM seller_application_sections WHERE application_id = $1 AND section IN ('identity','bank')", [a.id]);
        await q.query("DELETE FROM seller_application_documents WHERE application_id = $1 AND doc_type IN ('identity_document','company_registration','authority_letter','bank_ownership')", [a.id]);
      }
      await q.query("UPDATE seller_applications SET entity_type = $1 WHERE id = $2", [parsed.entityType, a.id]);
    }
    const old = (await q.query<Row>("SELECT payload, sealed FROM seller_application_sections WHERE application_id = $1 AND section = $2", [a.id, section])).rows[0];
    const prev = old ? (old.sealed ? unseal(d.cfg, old.payload) : JSON.parse(old.payload)) : {};
    const merged: Row = { ...prev }; for (const [k, v] of Object.entries(parsed)) { if (v === undefined) continue; if (v === "") delete merged[k]; else merged[k] = v; }
    const sensitive = SENSITIVE.includes(section as SectionName);
    await q.query("INSERT INTO seller_application_sections(application_id, section, payload, sealed) VALUES ($1,$2,$3,$4) ON DUPLICATE KEY UPDATE payload = VALUES(payload), sealed = VALUES(sealed)", [a.id, section, sensitive ? seal(d.cfg, merged) : JSON.stringify(merged), sensitive ? 1 : 0]);
    await q.query("UPDATE seller_applications SET version = version + 1 WHERE id = $1", [a.id]);
    // بدون ثبت مقدار حساس در لاگ؛ فقط نام بخش
    await audit(q, { actor: p.userId, action: "seller_application.section_saved", entity: "seller_application", entityId: a.id, after: { section, fields: Object.keys(parsed) } });
    if (scope) await invalidateDependent(q, p.userId, scope.sellerId, section as "identity" | "bank", "section_edited");
    return { application: await appDto(d, q, (await q.query<Row>("SELECT * FROM seller_applications WHERE id = $1", [a.id])).rows[0]!) };
  });
}

export async function uploadDocument(d: Deps, p: Principal, body: unknown, scope?: { sellerId: string }) {
  const b = z.object({ docType: z.enum(DOC_TYPES), contentBase64: z.string().min(8).max(14_500_000), publicConsent: z.boolean().optional() }).strict().parse(body);
  const buf = Buffer.from(b.contentBase64, "base64");
  if (buf.length < 1 || buf.length > 10 * 1024 * 1024) throw new HttpError(413, "file_too_large", "حجم فایل باید حداکثر ۱۰ مگابایت باشد.");
  const kind = sniff(buf); if (!kind) throw new HttpError(415, "file_type_invalid", "فقط PDF، JPG یا PNG پذیرفته می‌شود.");
  const store = storeOf(d);
  const key = randomUUID() + "." + kind.ext;
  await store.put("private", key, buf, kind.mime);
  try {
    return await tx(d.pool, async (q) => {
      const a = scope ? await myApproved(q, p, scope.sellerId, true) : await myActive(q, p, true);
      if (!scope && !EDITABLE.includes(a.status)) throw new HttpError(409, "application_locked", "درخواست در حال بررسی است.");
      if (Number((await q.query<Row>("SELECT COUNT(*) AS n FROM seller_application_documents WHERE application_id = $1", [a.id])).rows[0]!.n) >= 20) throw new HttpError(409, "too_many_documents", "حداکثر ۲۰ مدرک.");
      await q.query("INSERT INTO seller_application_documents(id, application_id, doc_type, object_key, sha256, size_bytes, mime, public_consent) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", [randomUUID(), a.id, b.docType, key, createHash("sha256").update(buf).digest("hex"), buf.length, kind.mime, b.docType === "workplace_photo" && b.publicConsent ? 1 : 0]);
      if (scope) await q.query("UPDATE seller_application_documents SET status = 'superseded' WHERE application_id = $1 AND doc_type = $2 AND object_key <> $3 AND status <> 'superseded'", [a.id, b.docType, key]);
      await q.query("UPDATE seller_applications SET version = version + 1 WHERE id = $1", [a.id]);
      await audit(q, { actor: p.userId, action: "seller_application.document_uploaded", entity: "seller_application", entityId: a.id, after: { docType: b.docType, size: buf.length } });
      if (scope && REQUIRED_DOCS(a.entity_type).includes(b.docType)) await invalidateDependent(q, p.userId, scope.sellerId, b.docType === "bank_ownership" ? "bank" : "document", "document_replaced:" + b.docType);
      return { application: await appDto(d, q, (await q.query<Row>("SELECT * FROM seller_applications WHERE id = $1", [a.id])).rows[0]!) };
    });
  } catch (e) { await store.del("private", key); throw e; }
}

export async function deleteDocument(d: Deps, p: Principal, docId: string) {
  return tx(d.pool, async (q) => {
    const a = await myActive(q, p, true);
    if (!EDITABLE.includes(a.status)) throw new HttpError(409, "application_locked", "درخواست در حال بررسی است.");
    const doc = (await q.query<Row>("SELECT id, object_key FROM seller_application_documents WHERE id = $1 AND application_id = $2", [docId, a.id])).rows[0];
    if (!doc) throw new HttpError(404, "not_found", "پیدا نشد.");
    await q.query("DELETE FROM seller_application_documents WHERE id = $1", [docId]);
    await storeOf(d).del("private", doc.object_key).catch(() => undefined);
    await q.query("UPDATE seller_applications SET version = version + 1 WHERE id = $1", [a.id]);
    return { application: await appDto(d, q, (await q.query<Row>("SELECT * FROM seller_applications WHERE id = $1", [a.id])).rows[0]!) };
  });
}

/** لینک کوتاه‌عمر (۵ دقیقه): صدور فقط برای مالک مدرک یا مدیر؛ دانلود هم دوباره نشست را بررسی می‌کند. */
export async function documentLink(d: Deps, p: Principal, docId: string) {
  const doc = (await d.pool.query<Row>("SELECT dd.id, a.user_id FROM seller_application_documents dd JOIN seller_applications a ON a.id = dd.application_id WHERE dd.id = $1", [docId])).rows[0];
  if (!doc || (doc.user_id !== p.userId && !p.isAdmin)) throw new HttpError(404, "not_found", "پیدا نشد.");
  const exp = Date.now() + 5 * 60_000; const sig = hmac(d.secret, "seller-doc", `${docId}.${exp}.${p.userId}`);
  if (p.isAdmin && doc.user_id !== p.userId) await audit(d.pool, { actor: p.userId, action: "seller_application.document_link", entity: "seller_application_document", entityId: docId });
  return { url: `/api/files/seller-docs/${docId}?exp=${exp}&sig=${sig}`, expiresAt: new Date(exp).toISOString() };
}
export async function documentFile(d: Deps, p: Principal, docId: string, exp: number, sig: string) {
  if (!Number.isFinite(exp) || exp < Date.now() || hmac(d.secret, "seller-doc", `${docId}.${exp}.${p.userId}`) !== sig) throw new HttpError(403, "link_invalid", "پیوند منقضی یا نامعتبر است.");
  const doc = (await d.pool.query<Row>("SELECT dd.object_key, dd.mime, a.user_id FROM seller_application_documents dd JOIN seller_applications a ON a.id = dd.application_id WHERE dd.id = $1", [docId])).rows[0];
  if (!doc || (doc.user_id !== p.userId && !p.isAdmin)) throw new HttpError(404, "not_found", "پیدا نشد.");
  return { mime: doc.mime as string, data: await storeOf(d).get("private", doc.object_key) };
}

export async function acceptTerms(d: Deps, p: Principal, body: unknown, scope?: { sellerId: string }) {
  const b = z.object({ versionId: z.string().min(1), bodyHash: z.string().regex(/^[0-9a-f]{64}$/), acceptTerms: z.literal(true), acceptPrivacy: z.literal(true), marketingConsent: z.boolean().optional() }).strict().parse(body);
  return tx(d.pool, async (q) => {
    const a = scope ? await myApproved(q, p, scope.sellerId, true) : await myActive(q, p, true);
    if (!scope && !EDITABLE.includes(a.status)) throw new HttpError(409, "application_locked", "درخواست در حال بررسی است.");
    const t = (await q.query<Row>("SELECT id, status, body_hash FROM seller_terms_versions WHERE id = $1", [b.versionId])).rows[0];
    if (!t) throw new HttpError(404, "terms_not_found", "نسخهٔ شرایط پیدا نشد.");
    if (t.status !== "published") throw new HttpError(409, t.status === "superseded" ? "terms_changed" : "terms_not_final", t.status === "superseded" ? "نسخهٔ جدیدتری منتشر شده؛ آن را ببین و بپذیر." : "این متن هنوز نسخهٔ نهایی نیست و قابل پذیرش نیست.");
    const cur = await currentTerms(q); if (cur && cur.id !== t.id) throw new HttpError(409, "terms_changed", "نسخهٔ جدیدتری منتشر شده؛ آن را ببین و بپذیر.");
    if (b.bodyHash !== t.body_hash) throw new HttpError(409, "terms_changed", "متنی که دیده‌اید با متن فعلی یکی نیست؛ دوباره ببینید و بپذیرید.");
    // شواهد پذیرش فقط‌افزودنی است: پذیرش تکراری همان نسخه هیچ ردیف/رویداد تازه‌ای نمی‌سازد
    const had = (await q.query<Row>("SELECT 1 AS x FROM seller_terms_acceptances WHERE application_id = $1 AND terms_version_id = $2", [a.id, t.id])).rows[0];
    if (had) return { application: await appDto(d, q, a) };
    await q.query("INSERT INTO seller_terms_acceptances(application_id, terms_version_id, user_id, body_hash, marketing_consent) VALUES ($1,$2,$3,$4,$5)", [a.id, t.id, p.userId, t.body_hash, b.marketingConsent ? 1 : 0]);
    await event(q, a.id, p.userId, "terms_accepted", a.status, a.status);
    return { application: await appDto(d, q, a) };
  });
}

export async function submitApplication(d: Deps, p: Principal, body: unknown) {
  z.object({ confirmAccuracy: z.literal(true), confirmReview: z.literal(true) }).strict().parse(body);
  return tx(d.pool, async (q) => {
    const a = await myActive(q, p, true);
    if (!EDITABLE.includes(a.status)) return { application: await appDto(d, q, a), replayed: true }; // دوبار کلیک/retry: پروندهٔ تکراری نمی‌سازد
    const dto = await appDto(d, q, a);
    if (!dto.canSubmit) throw new HttpError(422, "application_incomplete", "پرونده کامل نیست.", { missing: dto.missing, missingDocuments: dto.missingDocuments, termsAccepted: dto.terms?.accepted ?? null });
    const to = a.status === "changes_requested" ? "resubmitted" : "submitted";
    await q.query("UPDATE seller_applications SET status = $1, submitted_at = UTC_TIMESTAMP(6), awaiting_final_terms = $2, version = version + 1 WHERE id = $3", [to, dto.terms && dto.terms.status === "published" ? 0 : 1, a.id]);
    await event(q, a.id, p.userId, "submitted", a.status, to);
    return { application: await appDto(d, q, (await q.query<Row>("SELECT * FROM seller_applications WHERE id = $1", [a.id])).rows[0]!), replayed: false };
  });
}

export async function withdrawApplication(d: Deps, p: Principal) {
  return tx(d.pool, async (q) => {
    const a = await myActive(q, p, true);
    await q.query("UPDATE seller_applications SET status = 'withdrawn', store_slug = NULL, decided_at = UTC_TIMESTAMP(6), version = version + 1 WHERE id = $1", [a.id]);
    await event(q, a.id, p.userId, "withdrawn", a.status, "withdrawn");
    return { application: await appDto(d, q, (await q.query<Row>("SELECT * FROM seller_applications WHERE id = $1", [a.id])).rows[0]!) };
  });
}

/* ───── مدیر ───── */
const needAdmin = (p: Principal) => { if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید."); };
export async function adminList(d: Deps, p: Principal, query: Record<string, string | undefined>) {
  needAdmin(p);
  const num = (min: number, max: number, def: number) => z.preprocess((v) => (v === undefined || v === "" ? def : typeof v === "string" && /^\d{1,6}$/.test(v) ? Number(v) : NaN), z.number().int().min(min).max(max));
  const qq = z.object({ q: z.string().max(100).optional(), status: z.enum(["submitted", "under_review", "changes_requested", "resubmitted", "approved", "rejected", "withdrawn"]).optional(), page: num(1, 100000, 1), size: num(1, 100, 20) }).strict().parse(query);
  const page = qq.page, size = qq.size;
  const where: string[] = ["a.status <> 'draft'"], params: unknown[] = [];
  if (query.status) { params.push(query.status); where.push(`a.status = $${params.length}`); }
  if (query.q) { params.push(`%${String(query.q).replace(/[%_\\]/g, "")}%`); where.push(`(u.mobile LIKE $${params.length} OR a.store_slug LIKE $${params.length})`); }
  const w = where.join(" AND ");
  const total = Number((await d.pool.query<Row>(`SELECT COUNT(*) AS n FROM seller_applications a JOIN iam_users u ON u.id = a.user_id WHERE ${w}`, params)).rows[0]!.n);
  const rows = (await d.pool.query<Row>(`SELECT a.id, a.status, a.entity_type, a.store_slug, a.submitted_at, a.awaiting_final_terms, u.mobile FROM seller_applications a JOIN iam_users u ON u.id = a.user_id WHERE ${w} ORDER BY a.submitted_at DESC, a.created_at DESC LIMIT ${size} OFFSET ${(page - 1) * size}`, params)).rows;
  return { total, page, size, items: rows.map((r) => ({ id: r.id, status: r.status, entityType: r.entity_type, storeSlug: r.store_slug, submittedAt: r.submitted_at, awaitingFinalTerms: !!r.awaiting_final_terms, mobile: r.mobile.slice(0, 4) + "•••" + r.mobile.slice(-4) })) };
}
export async function adminDetail(d: Deps, p: Principal, id: string, reveal?: { reason: string }) {
  needAdmin(p);
  const a = (await d.pool.query<Row>("SELECT * FROM seller_applications WHERE id = $1", [id])).rows[0];
  if (!a) throw new HttpError(404, "not_found", "پیدا نشد.");
  if (reveal) {
    if (reveal.reason.trim().length < 5) throw new HttpError(400, "reason_required", "دلیل مشاهدهٔ کامل لازم است.");
    await audit(d.pool, { actor: p.userId, action: "seller_application.reveal_sensitive", entity: "seller_application", entityId: id, reason: reveal.reason.trim() });
  }
  const dto = await appDto(d, d.pool, a, { reveal: !!reveal });
  const notes = (await d.pool.query<Row>("SELECT action, from_status, to_status, public_message, internal_note, created_at FROM seller_application_events WHERE application_id = $1 ORDER BY id", [id])).rows;
  return { application: { ...dto, history: notes.map((e) => ({ action: e.action, from: e.from_status, to: e.to_status, message: e.public_message, internalNote: e.internal_note, at: e.created_at })) } };
}
export async function adminDecision(d: Deps, p: Principal, id: string, body: unknown) {
  needAdmin(p);
  const b = z.object({ action: z.enum(["start_review", "request_changes", "approve", "reject"]), publicMessage: z.string().trim().max(1000).optional(), internalNote: z.string().trim().max(2000).optional(), expectedVersion: z.number().int() }).strict().parse(body);
  if (["request_changes", "reject"].includes(b.action) && !b.publicMessage) throw new HttpError(400, "reason_required", "دلیل عمومی برای متقاضی لازم است.");
  return tx(d.pool, async (q) => {
    const a = (await q.query<Row>("SELECT * FROM seller_applications WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!a) throw new HttpError(404, "not_found", "پیدا نشد.");
    if (a.version !== b.expectedVersion) throw new HttpError(409, "stale_version", "پرونده در این فاصله تغییر کرده؛ صفحه را تازه کن.");
    const from = a.status as string;
    const ok: Record<string, string[]> = { start_review: ["submitted", "resubmitted"], request_changes: ["under_review"], approve: ["under_review"], reject: ["under_review", "submitted", "resubmitted"] };
    if (!ok[b.action]!.includes(from)) throw new HttpError(409, "bad_transition", "این اقدام در وضعیت فعلی پرونده مجاز نیست.");
    const to = { start_review: "under_review", request_changes: "changes_requested", approve: "approved", reject: "rejected" }[b.action]!;
    let sellerId: string | null = null;
    if (b.action === "approve") {
      const dto = await appDto(d, q, a);
      if (Object.keys(dto.missing).length || dto.missingDocuments.length) throw new HttpError(422, "application_incomplete", "پرونده کامل نیست.");
      const secs = await readSections(d, q, a.id); const st = secs.store ?? {}, loc = secs.locations ?? {};
      sellerId = randomUUID();
      // پذیرش درخواست ≠ فعال‌سازی فروش: فروشنده suspended و بدون شرایط اختصاصی ساخته می‌شود؛ فعال‌سازی/تسویه/بیعانه عملیات جدا و صریح مدیر است
      await q.query("INSERT INTO sellers_sellers(id, slug, name, city, kind, status, onboarding_required) VALUES ($1,$2,$3,$4,'third_party','suspended',1)", [sellerId, a.store_slug, String(st.storeName), String(loc.city ?? "")]);
      await q.query("INSERT INTO sellers_members(seller_id, user_id, member_role) VALUES ($1,$2,'owner')", [sellerId, a.user_id]);
    }
    await q.query("UPDATE seller_applications SET status = $1, public_message = $2, seller_id = $3, decided_at = IF($1 IN ('approved','rejected'), UTC_TIMESTAMP(6), decided_at), store_slug = IF($1 = 'rejected', NULL, store_slug), version = version + 1 WHERE id = $4", [to, b.publicMessage ?? null, sellerId, id]);
    await event(q, id, p.userId, b.action, from, to, b.publicMessage, b.internalNote);
    await audit(q, { actor: p.userId, action: "seller_application." + b.action, entity: "seller_application", entityId: id, before: { status: from }, after: { status: to, sellerId }, reason: b.internalNote });
    return { application: (await adminDetailTx(d, q, id)) };
  });
}
async function adminDetailTx(d: Deps, q: Queryable, id: string) { const a = (await q.query<Row>("SELECT * FROM seller_applications WHERE id = $1", [id])).rows[0]!; return appDto(d, q, a); }

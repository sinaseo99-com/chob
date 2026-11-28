import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { randomUUID } from "node:crypto";
import { z, ZodError } from "zod";
import { tx } from "../db/pool.js";
import { isDevLike } from "../shared/config.js";
import { platformDefaults, termsView, type SellerRow } from "../sellers/terms.js";
import { audit, HttpError, landingFor, publicUser, requestOtp, resolveSession, revokeSession, verifyOtp, type Deps, type Principal } from "./service.js";
import { normalizeMobile } from "./mobile.js";
import { SandboxSms } from "./sms.js";
import { registerCatalogApi } from "../catalog/routes.js";
import { registerOrdersApi } from "../orders/routes.js";
import { registerApplicationsApi } from "../applications/routes.js";
import { registerSellersAdmin } from "../sellers/bulk.js";

declare module "fastify" { interface FastifyRequest { principal: Principal | null } }

export const COOKIE = "kh_session";
const parseCookie = (h: string | undefined) => { const out: Record<string, string> = {}; for (const part of (h ?? "").split(";")) { const i = part.indexOf("="); if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim(); } return out; };

export function registerApi(app: FastifyInstance, d: Deps) {
  const secure = !isDevLike(d.cfg);
  const origins = new Set(d.cfg.ALLOWED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean));
  const setCookie = (reply: FastifyReply, token: string, maxAge: number) =>
    reply.header("set-cookie", `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`);

  app.decorateRequest("principal", null);

  // مرز اعتماد ۱: هر درخواست تغییردهنده باید از مبدأ مجاز بیاید (علاوه بر SameSite=Lax) و بدنهٔ JSON باشد.
  app.addHook("onRequest", async (req) => {
    if (!req.url.startsWith("/api/")) return;
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const origin = req.headers.origin;
      if (origin ? !origins.has(origin) : req.headers["x-requested-with"] !== "khanehara") throw new HttpError(403, "bad_origin", "درخواست از مبدأ مجاز نیست.");
    }
    req.principal = await resolveSession(d, parseCookie(req.headers.cookie)[COOKIE]);
  });
  app.addHook("onSend", async (req, reply) => { if (req.url.startsWith("/api/")) { reply.header("cache-control", "no-store"); reply.header("x-content-type-options", "nosniff"); } });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) { if (typeof err.extra?.retryAfter === "number") reply.header("retry-after", String(err.extra.retryAfter)); return reply.code(err.status).send({ error: { code: err.code, message: err.message, ...(err.extra ?? {}) } }); }
    if (err instanceof ZodError) return reply.code(400).send({ error: { code: "validation_error", message: "ورودی معتبر نیست.", fields: err.issues.map((i) => i.path.join(".")) } });
    const fe = err as { statusCode?: number; code?: string };
    if (fe.statusCode && fe.statusCode < 500) return reply.code(fe.statusCode).send({ error: { code: fe.code ?? "bad_request", message: "درخواست معتبر نیست." } });
    req.log.error({ err: { message: (err as Error).message, name: (err as Error).name } }, "unhandled");
    return reply.code(500).send({ error: { code: "internal", message: "خطای داخلی؛ دوباره تلاش کن." } });
  });
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: { code: "not_found", message: "پیدا نشد." } }));

  const needUser = (req: FastifyRequest): Principal => { if (!req.principal) throw new HttpError(401, "unauthenticated", "ابتدا وارد شو."); return req.principal; };
  const needAdmin = (req: FastifyRequest) => { const p = needUser(req); if (!p.isAdmin) throw new HttpError(403, "forbidden", "دسترسی ندارید."); return p; };
  /** مالکیت: فروشندهٔ بدون عضویت = ۴۰۳؛ عضو فروشندهٔ دیگر = ۴۰۴ (وجود شناسه فاش نمی‌شود). شناسهٔ فروشنده هرگز از بدنه/نشانی «باور» نمی‌شود، فقط با عضویت نشست تطبیق داده می‌شود. */
  const needSeller = (req: FastifyRequest, sellerId: string) => {
    const p = needUser(req);
    if (!p.sellerIds.length) throw new HttpError(403, "forbidden", "دسترسی ندارید.");
    if (!p.sellerIds.includes(sellerId)) throw new HttpError(404, "not_found", "پیدا نشد.");
    return p;
  };
  const ip = (req: FastifyRequest) => req.ip;

  // ───── ورود/نشست ─────
  const MobileBody = z.object({ mobile: z.string().min(5).max(30) }).strict();
  app.post("/api/auth/otp/request", async (req) => ({ ok: true, ...(await requestOtp(d, { ...MobileBody.parse(req.body), ip: ip(req), requestId: req.id })) }));
  app.post("/api/auth/otp/verify", async (req, reply) => {
    const b = z.object({ mobile: z.string().min(5).max(30), code: z.string().min(5).max(10), name: z.string().max(80).optional() }).strict().parse(req.body);
    const { token, principal } = await verifyOtp(d, { ...b, ip: ip(req), userAgent: req.headers["user-agent"], requestId: req.id });
    setCookie(reply, token, d.cfg.SESSION_TTL_HOURS * 3600);
    return { ok: true, user: publicUser(principal), landing: landingFor(principal) };
  });
  app.get("/api/auth/me", async (req) => (req.principal ? { authenticated: true, user: publicUser(req.principal), landing: landingFor(req.principal), env: d.cfg.APP_ENV } : { authenticated: false, env: d.cfg.APP_ENV }));
  app.post("/api/auth/logout", async (req, reply) => { if (req.principal) await revokeSession(d, req.principal, false, req.id); setCookie(reply, "", 0); return { ok: true }; });
  app.post("/api/auth/logout-all", async (req, reply) => { const p = needUser(req); await revokeSession(d, p, true, req.id); setCookie(reply, "", 0); return { ok: true }; });

  // ───── نشانی‌های مشتری (مالک = کاربر نشست) ─────
  const Addr = z.object({
    label: z.string().trim().min(1).max(60), recipient: z.string().trim().min(2).max(100),
    mobile: z.string().transform((v, ctx) => normalizeMobile(v) ?? (ctx.addIssue({ code: "custom", message: "mobile" }), z.NEVER)),
    city: z.string().trim().min(1).max(60), address: z.string().trim().min(5).max(400),
    postalCode: z.string().transform((v) => v.replace(/[۰-۹]/g, (c) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c)))).pipe(z.string().regex(/^\d{10}$/)),
  }).strict();
  const addrDto = (r: Record<string, unknown>) => ({ id: r.id, label: r.label, recipient: r.recipient, mobile: r.mobile, city: r.city, address: r.address, postalCode: r.postal_code });
  const ID = z.string().uuid();
  app.get("/api/me/addresses", async (req) => { const p = needUser(req); const r = await d.pool.query("SELECT * FROM customers_addresses WHERE user_id = $1 ORDER BY created_at, id", [p.userId]); return { items: r.rows.map(addrDto) }; });
  app.post("/api/me/addresses", async (req, reply) => {
    const p = needUser(req); const b = Addr.parse(req.body); const id = randomUUID();
    const n = await tx(d.pool, async (q) => {
      const c = await q.query<{ n: bigint }>("SELECT COUNT(*) AS n FROM customers_addresses WHERE user_id = $1 FOR UPDATE", [p.userId]);
      if (Number(c.rows[0]!.n) >= 10) throw new HttpError(409, "address_limit", "حداکثر ۱۰ نشانی می‌توانی ذخیره کنی.");
      await q.query("INSERT INTO customers_addresses(id, user_id, label, recipient, mobile, city, address, postal_code) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", [id, p.userId, b.label, b.recipient, b.mobile, b.city, b.address, b.postalCode]);
      return Number(c.rows[0]!.n) + 1;
    });
    void n; reply.code(201); return { item: addrDto({ id, label: b.label, recipient: b.recipient, mobile: b.mobile, city: b.city, address: b.address, postal_code: b.postalCode }) };
  });
  app.patch("/api/me/addresses/:id", async (req) => {
    const p = needUser(req); const id = ID.safeParse((req.params as { id: string }).id); if (!id.success) throw new HttpError(404, "not_found", "پیدا نشد.");
    const b = Addr.partial().parse(req.body); const cols: [string, unknown][] = [["label", b.label], ["recipient", b.recipient], ["mobile", b.mobile], ["city", b.city], ["address", b.address], ["postal_code", b.postalCode]];
    const set = cols.filter(([, v]) => v !== undefined); if (!set.length) throw new HttpError(400, "validation_error", "چیزی برای تغییر نیست.");
    const r = await d.pool.query(`UPDATE customers_addresses SET ${set.map(([c], i) => `${c} = $${i + 3}`).join(", ")} WHERE id = $1 AND user_id = $2`, [id.data, p.userId, ...set.map(([, v]) => v)]);
    if (r.rowCount !== 1) throw new HttpError(404, "not_found", "پیدا نشد.");
    return { item: addrDto((await d.pool.query("SELECT * FROM customers_addresses WHERE id = $1 AND user_id = $2", [id.data, p.userId])).rows[0]!) };
  });
  app.delete("/api/me/addresses/:id", async (req, reply) => {
    const p = needUser(req); const id = ID.safeParse((req.params as { id: string }).id); if (!id.success) throw new HttpError(404, "not_found", "پیدا نشد.");
    const r = await d.pool.query("DELETE FROM customers_addresses WHERE id = $1 AND user_id = $2", [id.data, p.userId]);
    if (r.rowCount !== 1) throw new HttpError(404, "not_found", "پیدا نشد."); return reply.code(204).send();
  });

  // ───── فروشنده (فقط عضو همان فروشنده) ─────
  const loadSeller = async (id: string) => (await d.pool.query<SellerRow>("SELECT id, slug, name, city, kind, status, commission_bp, deposit_enabled, deposit_bp, subscription_state, shipping_rial FROM sellers_sellers WHERE id = $1", [id])).rows[0];
  const sellerDto = async (s: SellerRow) => ({ id: s.id, slug: s.slug, name: s.name, city: s.city, kind: s.kind, status: s.status, shippingRial: String(s.shipping_rial), terms: termsView(s, await platformDefaults(d.pool)) });
  app.get("/api/seller/:sellerId/profile", async (req) => {
    const id = (req.params as { sellerId: string }).sellerId; needSeller(req, id);
    const s = await loadSeller(id); if (!s) throw new HttpError(404, "not_found", "پیدا نشد."); return { seller: await sellerDto(s) };
  });
  app.patch("/api/seller/:sellerId/profile", async (req) => {
    const id = (req.params as { sellerId: string }).sellerId; const p = needSeller(req, id);
    // فقط فیلدهای مجاز؛ کمیسیون/بیعانه/نوع/وضعیت در این بدنه پذیرفته نمی‌شود (strict ⇒ ۴۰۰)
    const b = z.object({ name: z.string().trim().min(2).max(150).optional(), city: z.string().trim().min(1).max(60).optional(), shippingRial: z.string().regex(/^\d{1,13}$/).optional() }).strict().parse(req.body);
    const before = await loadSeller(id); if (!before) throw new HttpError(404, "not_found", "پیدا نشد.");
    await tx(d.pool, async (q) => {
      await q.query("UPDATE sellers_sellers SET name = COALESCE($2, name), city = COALESCE($3, city), shipping_rial = COALESCE($4, shipping_rial) WHERE id = $1", [id, b.name ?? null, b.city ?? null, b.shippingRial === undefined ? null : BigInt(b.shippingRial)]);
      await audit(q, { actor: p.userId, action: "seller.profile_updated", entity: "seller", entityId: id, before: { name: before.name, city: before.city, shippingRial: String(before.shipping_rial) }, after: b, requestId: req.id });
    });
    return { seller: await sellerDto((await loadSeller(id))!) };
  });

  // ───── مدیر ─────
  app.get("/api/admin/sellers", async (req) => {
    needAdmin(req); const defs = await platformDefaults(d.pool);
    const r = await d.pool.query<SellerRow>("SELECT id, slug, name, city, kind, status, commission_bp, deposit_enabled, deposit_bp, subscription_state, shipping_rial FROM sellers_sellers ORDER BY kind DESC, slug");
    return { defaults: defs, items: r.rows.map((s) => ({ id: s.id, slug: s.slug, name: s.name, city: s.city, kind: s.kind, status: s.status, terms: termsView(s, defs), raw: { commissionBp: s.commission_bp, depositEnabled: s.deposit_enabled, depositBp: s.deposit_bp } })) };
  });
  app.get("/api/admin/sellers/:id", async (req) => {
    needAdmin(req); const s = await loadSeller((req.params as { id: string }).id); if (!s) throw new HttpError(404, "not_found", "پیدا نشد."); return { seller: await sellerDto(s) };
  });
  // نام/شهر/ارسال/وضعیت/اشتراک فروشنده توسط مدیر (شرایط مالی جدا و فقط از /terms). فروشگاه خود سایت: وضعیت و اشتراک ثابت است.
  const AdminProfile = z.object({
    name: z.string().trim().min(2).max(150).optional(), city: z.string().trim().min(1).max(60).optional(), shippingRial: z.string().regex(/^\d{1,13}$/).optional(),
    status: z.enum(["active", "suspended"]).optional(), subscription: z.enum(["none", "active", "expired"]).optional(), reason: z.string().trim().max(300).optional(),
  }).strict();
  app.patch("/api/admin/sellers/:id/profile", async (req) => {
    const p = needAdmin(req); const id = (req.params as { id: string }).id; const { reason, ...b } = AdminProfile.parse(req.body);
    if (!Object.keys(b).length) throw new HttpError(400, "validation_error", "چیزی برای تغییر نیست.");
    await tx(d.pool, async (q) => {
      const cur = (await q.query<SellerRow>("SELECT id, slug, name, city, kind, status, commission_bp, deposit_enabled, deposit_bp, subscription_state, shipping_rial FROM sellers_sellers WHERE id = $1 FOR UPDATE", [id])).rows[0];
      if (!cur) throw new HttpError(404, "not_found", "پیدا نشد.");
      if (cur.kind === "platform" && (b.status !== undefined && b.status !== "active" || b.subscription !== undefined)) throw new HttpError(409, "platform_terms_fixed", "وضعیت و اشتراک فروشگاه خود سایت ثابت است و قابل تغییر نیست.");
      await q.query("UPDATE sellers_sellers SET name = COALESCE($2, name), city = COALESCE($3, city), shipping_rial = COALESCE($4, shipping_rial), status = COALESCE($5, status), subscription_state = COALESCE($6, subscription_state) WHERE id = $1",
        [id, b.name ?? null, b.city ?? null, b.shippingRial === undefined ? null : BigInt(b.shippingRial), b.status ?? null, b.subscription ?? null]);
      await audit(q, { actor: p.userId, action: "seller.profile_updated", entity: "seller", entityId: id, before: { name: cur.name, city: cur.city, shippingRial: String(cur.shipping_rial), status: cur.status, subscription: cur.subscription_state }, after: b, reason, requestId: req.id });
    });
    return { seller: await sellerDto((await loadSeller(id))!) };
  });
  const Terms = z.object({
    commission: z.discriminatedUnion("mode", [z.object({ mode: z.literal("default") }).strict(), z.object({ mode: z.literal("custom"), bp: z.number().int().min(0).max(10000) }).strict()]).optional(),
    deposit: z.object({ enabled: z.boolean(), mode: z.enum(["default", "custom"]).optional(), bp: z.number().int().min(1).max(10000).optional() }).strict().optional(),
    reason: z.string().trim().max(300).optional(),
  }).strict();
  app.patch("/api/admin/sellers/:id/terms", async (req) => {
    const p = needAdmin(req); const id = (req.params as { id: string }).id; const b = Terms.parse(req.body);
    if (!b.commission && !b.deposit) throw new HttpError(400, "validation_error", "چیزی برای تغییر نیست.");
    if (b.deposit?.mode === "custom" && b.deposit.bp === undefined) throw new HttpError(400, "validation_error", "درصد اختصاصی بیعانه لازم است.");
    await tx(d.pool, async (q) => {
      const cur = (await q.query<SellerRow>("SELECT id, slug, name, city, kind, status, commission_bp, deposit_enabled, deposit_bp, subscription_state, shipping_rial FROM sellers_sellers WHERE id = $1 FOR UPDATE", [id])).rows[0];
      if (!cur) throw new HttpError(404, "not_found", "پیدا نشد.");
      if (cur.kind === "platform") throw new HttpError(409, "platform_terms_fixed", "فروشگاه خود سایت بدون کمیسیون، اشتراک و بیعانهٔ جدا است و قابل تغییر نیست.");
      let cb = cur.commission_bp, de = cur.deposit_enabled, db = cur.deposit_bp;
      if (b.commission) cb = b.commission.mode === "default" ? null : b.commission.bp; // «پیش‌فرض» ≠ «صفر اختصاصی»
      if (b.deposit) { de = b.deposit.enabled; if (b.deposit.mode === "default") db = null; else if (b.deposit.mode === "custom") db = b.deposit.bp ?? null; }
      await q.query("UPDATE sellers_sellers SET commission_bp = $2, deposit_enabled = $3, deposit_bp = $4 WHERE id = $1", [id, cb, de, db]);
      await audit(q, { actor: p.userId, action: "seller.terms_updated", entity: "seller", entityId: id, before: { commission_bp: cur.commission_bp, deposit_enabled: cur.deposit_enabled, deposit_bp: cur.deposit_bp }, after: { commission_bp: cb, deposit_enabled: de, deposit_bp: db }, reason: b.reason, requestId: req.id });
    });
    return { seller: await sellerDto((await loadSeller(id))!) };
  });

  // ───── ابزار نمونه: فقط development/test ─────
  if (isDevLike(d.cfg) && d.sms instanceof SandboxSms) {
    const sms = d.sms;
    app.get("/api/dev/sms/:mobile", async (req) => { const m = normalizeMobile((req.params as { mobile: string }).mobile); const x = m ? sms.lastFor(m) : null; if (!x) throw new HttpError(404, "not_found", "پیامکی ثبت نشده است."); return { text: x.text, at: x.at }; });
  }
  registerCatalogApi(app, d, { needUser });
  registerOrdersApi(app, d, { needUser });
  registerApplicationsApi(app, d, { needUser });
  registerSellersAdmin(app, d, { needUser });
}

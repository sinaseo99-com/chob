import { z } from "zod";

const FA = "۰۱۲۳۴۵۶۷۸۹", AR = "٠١٢٣٤٥٦٧٨٩";
export const digits = (s: unknown) => String(s ?? "").replace(/[۰-۹]/g, (c) => String(FA.indexOf(c))).replace(/[٠-٩]/g, (c) => String(AR.indexOf(c)));
export const compact = (s: unknown) => digits(s).replace(/[\s\-]/g, "");
/** فقط بررسی ساختار/رقم کنترل؛ به‌هیچ‌وجه استعلام هویت یا مالکیت حساب نیست. */
export const nationalIdOk = (s: unknown) => { const v = compact(s); if (!/^\d{10}$/.test(v) || /^(\d)\1{9}$/.test(v)) return false; const r = [...v.slice(0, 9)].reduce((n, c, i) => n + Number(c) * (10 - i), 0) % 11; return Number(v[9]) === (r < 2 ? r : 11 - r); };
export const cardOk = (s: unknown) => { const v = compact(s); if (!/^\d{16}$/.test(v) || /^(\d)\1{15}$/.test(v)) return false; return [...v].reduce((n, c, i) => { const x = Number(c) * (i % 2 ? 1 : 2); return n + (x > 9 ? x - 9 : x); }, 0) % 10 === 0; };
export const ibanOk = (s: unknown) => { const v = compact(s).toUpperCase(); if (!/^IR\d{24}$/.test(v)) return false; const re = (v.slice(4) + v.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55)); let r = 0; for (const c of re) r = (r * 10 + Number(c)) % 97; return r === 1; };
export const mobileOk = (s: unknown) => /^09\d{9}$/.test(compact(s));
export const landlineOk = (s: unknown) => /^0\d{10}$/.test(compact(s));
export const postalOk = (s: unknown) => { const v = compact(s); return /^\d{10}$/.test(v) && !/^(\d)\1{9}$/.test(v); };

const noMarkup = (s: string) => !/[<>]/.test(s);
const t = (max: number) => z.string().trim().max(max).refine(noMarkup, "نویسهٔ < یا > مجاز نیست");
const opt = <T extends z.ZodTypeAny>(x: T) => z.union([z.literal(""), x]).optional();
const url = z.string().trim().max(200).refine((v) => { try { return ["http:", "https:"].includes(new URL(v).protocol); } catch { return false; } }, "نشانی کامل http/https لازم است");

/** طرح هر بخش برای «ذخیرهٔ پیش‌نویس»: فقط نوع/قالب مقدارهای حاضر سخت‌گیرانه است؛ کامل‌بودن جدا و در ارسال بررسی می‌شود. */
export const SECTION_DRAFT = {
  account: z.object({ email: opt(z.string().trim().max(120).email()) }).strict(),
  identity: z.object({
    entityType: z.enum(["personal", "company"]).optional(), firstName: opt(t(60)), lastName: opt(t(60)), nationalId: opt(z.string().refine(nationalIdOk, "کد ملی معتبر نیست").transform(compact)), birthDate: opt(t(10)),
    companyName: opt(t(150)), companyType: opt(t(60)), companyNationalId: opt(z.string().refine((v) => /^\d{11}$/.test(compact(v)), "شناسهٔ ملی ۱۱ رقم").transform(compact)), registrationNo: opt(t(30)), registrationDate: opt(t(10)), economicCode: opt(t(20)),
    representativeName: opt(t(100)), representativeNationalId: opt(z.string().refine(nationalIdOk, "کد ملی نماینده معتبر نیست").transform(compact)), representativeRole: opt(t(60)), representativeMobile: opt(z.string().refine(mobileOk, "همراه معتبر نیست").transform(compact)),
  }).strict(),
  store: z.object({ storeName: opt(t(100)), storeSlug: opt(z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/, "نامک: ۳ تا ۵۰ حرف لاتین کوچک، عدد و خط تیره")), storeDescription: opt(t(1500)), activityType: opt(t(60)), productCategory: opt(t(100)), website: opt(url), socialPage: opt(url) }).strict(),
  locations: z.object({
    locationType: z.enum(["workshop", "shop", "showroom", "warehouse", "office", "online"]).optional(), province: opt(t(40)), city: opt(t(60)), landline: opt(z.string().refine(landlineOk, "شمارهٔ ثابت معتبر نیست").transform(compact)), landlineReason: opt(t(200)),
    contactMobile: opt(z.string().refine(mobileOk, "همراه معتبر نیست").transform(compact)), postalCode: opt(z.string().refine(postalOk, "کد پستی معتبر نیست").transform(compact)), unit: opt(t(60)), businessAddress: opt(t(400)), workingHours: opt(t(100)),
    sameDispatch: z.boolean().optional(), sameReturns: z.boolean().optional(),
  }).strict(),
  bank: z.object({ bankOwner: opt(t(100)), bankName: opt(t(60)), iban: opt(z.string().refine(ibanOk, "شبا معتبر نیست").transform((v) => compact(v).toUpperCase())), accountNo: opt(z.string().refine((v) => /^\d{5,30}$/.test(compact(v)), "شمارهٔ حساب ۵ تا ۳۰ رقم").transform(compact)), cardNo: opt(z.string().refine(cardOk, "شمارهٔ کارت معتبر نیست").transform(compact)), branch: opt(t(60)), noCard: z.boolean().optional() }).strict(),
  operations: z.object({ preparationDays: z.number().int().min(0).max(365).optional(), customDays: z.number().int().min(0).max(365).nullable().optional(), coverage: opt(t(200)), shippingType: opt(t(60)), shippingPolicy: opt(t(400)), installation: opt(t(100)), warranty: opt(t(500)), returnsContact: opt(t(100)), returnsMobile: opt(z.string().refine(mobileOk, "همراه معتبر نیست").transform(compact)) }).strict(),
} as const;
export type SectionName = keyof typeof SECTION_DRAFT;
export const SECTIONS = Object.keys(SECTION_DRAFT) as SectionName[];
export const SENSITIVE: SectionName[] = ["identity", "bank"];

type D = Record<string, unknown>;
const has = (d: D, ...k: string[]) => k.every((x) => d[x] !== undefined && d[x] !== "" && d[x] !== null);
/** فیلدهای ناقص هر بخش (برای ارسال نهایی و نمایش در بازبینی). */
export function missingFields(section: SectionName, d: D, entity?: string | null): string[] {
  const need = (...k: string[]) => k.filter((x) => !has(d, x));
  switch (section) {
    case "account": return [];
    case "identity": return entity === "company" ? need("companyName", "companyType", "companyNationalId", "registrationNo", "representativeName", "representativeNationalId", "representativeRole", "representativeMobile") : entity === "personal" ? need("firstName", "lastName", "nationalId") : ["entityType"];
    case "store": return need("storeName", "storeSlug", "storeDescription", "activityType", "productCategory");
    case "locations": { const m = need("locationType", "province", "city", "contactMobile", "postalCode", "businessAddress", "workingHours"); if (d.locationType !== "online" && !has(d, "unit")) m.push("unit"); if (!has(d, "landline") && !has(d, "landlineReason") && d.locationType !== "online") m.push("landline"); return m; }
    case "bank": { const m = need("bankOwner", "bankName", "iban", "accountNo"); if (entity !== "company" && !has(d, "cardNo") && d.noCard !== true) m.push("cardNo"); return m; }
    case "operations": return need("preparationDays", "coverage", "shippingType", "shippingPolicy", "installation", "warranty", "returnsContact", "returnsMobile");
  }
}
export const REQUIRED_DOCS = (entity?: string | null) => (entity === "company" ? ["company_registration", "authority_letter"] : ["identity_document"]);
export const DOC_TYPES = ["identity_document", "company_registration", "authority_letter", "activity_license", "workplace_photo", "catalog", "bank_ownership", "representative_identity", "latest_changes"] as const;

export const mask = {
  nationalId: (v: unknown) => { const s = compact(v); return s ? "•••••••" + s.slice(-3) : ""; },
  iban: (v: unknown) => { const s = compact(v); return s ? s.slice(0, 4) + " •••• •••• •••• •••• " + s.slice(-4) : ""; },
  card: (v: unknown) => { const s = compact(v); return s ? "•••• •••• •••• " + s.slice(-4) : ""; },
  account: (v: unknown) => { const s = compact(v); return s ? "••••" + s.slice(-3) : ""; },
};

"use client";
import { useId, useMemo, useState } from "react";
import { analyzeSeo, analyzeReadability, overall, type Check } from "@/lib/seo-analysis";
import { resolveTemplate, seoSettings, type TemplateKey } from "@/lib/seo-config";
import { brand } from "@/lib/brand";

export type SeoValues = { keyword: string; title: string; description: string; slug: string; canonical: string; noindex: boolean; nofollow: boolean; cornerstone: boolean; ogTitle: string; ogDescription: string; ogImage: string; twitterCard: string };
const dot = { good: "سبز", ok: "نارنجی", bad: "قرمز" } as const;
export const Light = ({ s }: { s: "good" | "ok" | "bad" }) => <span className={`seo-dot seo-${s}`} role="img" aria-label={dot[s]} />;
function Bar({ value, min, max, label }: { value: number; min: number; max: number; label: string }) {
  const st = value === 0 ? "bad" : value < min ? "ok" : value <= max ? "good" : "bad"; const pct = Math.min(100, (value / max) * 100);
  return <div className="seo-bar"><div className={`seo-bar-fill seo-${st}`} style={{ inlineSize: `${pct}%` }} /><span className="sr-only">{label}: {value} از {max} (حداقل {min}) — {dot[st]}</span></div>;
}
function List({ items }: { items: Check[] }) {
  return <ul className="seo-checks">{items.map((x) => <li key={x.id}><Light s={x.status} /><span><strong>{x.label}</strong>{x.status !== "good" && <small> — {x.tip}</small>}</span></li>)}</ul>;
}
/** جعبهٔ سئوی محتوا (هم‌ارز متاباکس یوست): پیش‌نمایش گوگل (موبایل/دسکتاپ)، کلیدواژه، تحلیل، خوانایی، شبکه‌های اجتماعی و پیشرفته. */
export function SeoMetabox({ kind, title, excerpt, category, body, initial, onChange }: { kind: TemplateKey; title: string; excerpt: string; category?: string; body: string; initial: SeoValues; onChange: (v: SeoValues) => void }) {
  const uid = useId(); const [tab, setTab] = useState<"seo" | "read" | "social" | "adv">("seo"); const [mobile, setMobile] = useState(true);
  const v = initial; const set = (p: Partial<SeoValues>) => onChange({ ...v, ...p });
  const tpl = seoSettings.templates[kind];
  const vars = { title, excerpt: v.description || excerpt, category: category ?? "" };
  const shownTitle = v.title || resolveTemplate(tpl.title, vars); const shownDesc = v.description || resolveTemplate(tpl.description, vars);
  const seoChecks = useMemo(() => analyzeSeo({ title, seoTitle: shownTitle, metaDescription: v.description, slug: v.slug, keyword: v.keyword, body, imageAlts: [title] }), [title, shownTitle, v.description, v.slug, v.keyword, body]);
  const readChecks = useMemo(() => analyzeReadability(body), [body]);
  const tabs: [typeof tab, string, "good" | "ok" | "bad" | null][] = [["seo", "سئو", overall(seoChecks)], ["read", "خوانایی", overall(readChecks)], ["social", "شبکه‌های اجتماعی", null], ["adv", "پیشرفته", null]];
  return (
    <div className="seo-box">
      <div className="nav-tab-wrapper" role="tablist" aria-label="تنظیمات سئو">
        {tabs.map(([k, l, s]) => <button key={k} type="button" role="tab" id={`${uid}-${k}`} aria-selected={tab === k} aria-controls={`${uid}-p-${k}`} className={`nav-tab${tab === k ? " nav-tab-active" : ""}`} onClick={() => setTab(k)}>{s && <Light s={s} />} {l}</button>)}
      </div>
      <div role="tabpanel" id={`${uid}-p-seo`} aria-labelledby={`${uid}-seo`} hidden={tab !== "seo"}>
        <div className="field"><label htmlFor={`${uid}-kw`}>کلیدواژهٔ کانونی</label><input id={`${uid}-kw`} value={v.keyword} onChange={(e) => set({ keyword: e.target.value })} /></div>
        <fieldset className="seo-preview-switch"><legend className="sr-only">نوع پیش‌نمایش</legend>
          <label><input type="radio" name={`${uid}-pv`} checked={mobile} onChange={() => setMobile(true)} /> موبایل</label> <label><input type="radio" name={`${uid}-pv`} checked={!mobile} onChange={() => setMobile(false)} /> دسکتاپ</label></fieldset>
        <div className={`seo-snippet ${mobile ? "is-mobile" : "is-desktop"}`} aria-label="پیش‌نمایش نتیجهٔ گوگل">
          <div className="seo-snippet-url"><bdi className="ltr">{(brand.siteUrl || "https://example.test").replace(/^https?:\/\//, "")} › {v.slug || "…"}</bdi></div>
          <div className="seo-snippet-title">{shownTitle}</div><div className="seo-snippet-desc">{shownDesc}</div>
        </div>
        <div className="field"><label htmlFor={`${uid}-t`}>عنوان سئو</label><input id={`${uid}-t`} value={v.title} placeholder={resolveTemplate(tpl.title, vars)} onChange={(e) => set({ title: e.target.value })} aria-describedby={`${uid}-tl`} />
          <Bar value={shownTitle.length} min={30} max={60} label="طول عنوان" /><span id={`${uid}-tl`} className="field-hint">{shownTitle.length} از ۶۰ نویسه (متغیرها: %%title%% %%sitename%% %%sep%% …)</span></div>
        <div className="field"><label htmlFor={`${uid}-d`}>توضیح متا</label><textarea id={`${uid}-d`} rows={3} value={v.description} onChange={(e) => set({ description: e.target.value })} aria-describedby={`${uid}-dl`} />
          <Bar value={shownDesc.length} min={120} max={160} label="طول توضیح" /><span id={`${uid}-dl`} className="field-hint">{shownDesc.length} از ۱۶۰ نویسه</span></div>
        <div className="field"><label htmlFor={`${uid}-s`}>نشانی (slug)</label><input id={`${uid}-s`} dir="ltr" value={v.slug} onChange={(e) => set({ slug: e.target.value.toLowerCase().replace(/\s+/g, "-") })} /></div>
        <h3>تحلیل سئو</h3><List items={seoChecks} />
      </div>
      <div role="tabpanel" id={`${uid}-p-read`} aria-labelledby={`${uid}-read`} hidden={tab !== "read"}><h3>تحلیل خوانایی</h3><List items={readChecks} /></div>
      <div role="tabpanel" id={`${uid}-p-social`} aria-labelledby={`${uid}-social`} hidden={tab !== "social"}>
        <div className="field"><label htmlFor={`${uid}-og`}>عنوان در اشتراک‌گذاری (Open Graph)</label><input id={`${uid}-og`} value={v.ogTitle} onChange={(e) => set({ ogTitle: e.target.value })} /></div>
        <div className="field"><label htmlFor={`${uid}-ogd`}>توضیح در اشتراک‌گذاری</label><textarea id={`${uid}-ogd`} rows={2} value={v.ogDescription} onChange={(e) => set({ ogDescription: e.target.value })} /></div>
        <div className="field"><label htmlFor={`${uid}-ogi`}>نشانی تصویر اشتراک‌گذاری</label><input id={`${uid}-ogi`} dir="ltr" value={v.ogImage} onChange={(e) => set({ ogImage: e.target.value })} /></div>
        <div className="field"><label htmlFor={`${uid}-tc`}>نوع کارت توییتر</label><select id={`${uid}-tc`} value={v.twitterCard} onChange={(e) => set({ twitterCard: e.target.value })}><option value="summary_large_image">تصویر بزرگ</option><option value="summary">خلاصه</option></select></div>
        <div className="seo-share" aria-label="پیش‌نمایش اشتراک‌گذاری"><strong>{v.ogTitle || shownTitle}</strong><span>{v.ogDescription || shownDesc}</span></div>
      </div>
      <div role="tabpanel" id={`${uid}-p-adv`} aria-labelledby={`${uid}-adv`} hidden={tab !== "adv"}>
        <label className="check"><input type="checkbox" checked={v.noindex} onChange={(e) => set({ noindex: e.target.checked })} /> این صفحه در نتایج جستجو نمایش داده نشود (noindex)</label>
        <label className="check"><input type="checkbox" checked={v.nofollow} onChange={(e) => set({ nofollow: e.target.checked })} /> پیوندهای این صفحه دنبال نشوند (nofollow)</label>
        <label className="check"><input type="checkbox" checked={v.cornerstone} onChange={(e) => set({ cornerstone: e.target.checked })} /> محتوای سنگ‌بنا (Cornerstone)؛ معیار تحلیل سخت‌گیرانه‌تر</label>
        <div className="field"><label htmlFor={`${uid}-c`}>نشانی canonical</label><input id={`${uid}-c`} dir="ltr" value={v.canonical} onChange={(e) => set({ canonical: e.target.value })} /></div>
      </div>
    </div>
  );
}

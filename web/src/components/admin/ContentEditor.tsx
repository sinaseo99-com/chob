"use client";
import { useId, useState } from "react";
import { Postbox } from "./Postbox";
import { SeoMetabox, type SeoValues } from "./SeoMetabox";
import type { TemplateKey } from "@/lib/seo-config";

export type EditorInit = {
  kind: "product" | "post" | "page"; title: string; slug: string; body: string; excerpt: string; status: string; category: string; tags: string; image: string;
  seo: Partial<SeoValues>; categories: [string, string][]; sellers?: [string, string][]; sellerId?: string;
  product?: { price: string; compareAt: string; sku: string; shipping: string; weight: string; w: string; d: string; h: string; madeToOrder: boolean; delivery: string; installation: string; warranty: string; material: string; variants: { label: string; price: string; stock: string; sku: string }[]; specs: [string, string][] };
};
const emptySeo: SeoValues = { keyword: "", title: "", description: "", slug: "", canonical: "", noindex: false, nofollow: false, cornerstone: false, ogTitle: "", ogDescription: "", ogImage: "", twitterCard: "summary_large_image" };
const isRial = (s: string) => /^\d+$/.test(s.trim());

/** ویرایشگر محتوا/محصول به سبک وردپرس/ووکامرس: ستون اصلی + ستون کناری (انتشار، دسته، تصویر) + جعبهٔ سئو. ذخیره نمونه است. */
export function ContentEditor({ init }: { init: EditorInit }) {
  const uid = useId(); const [f, setF] = useState(init); const [seo, setSeo] = useState<SeoValues>({ ...emptySeo, slug: init.slug, ...init.seo });
  const [pd, setPd] = useState(init.product); const [tab, setTab] = useState("general"); const [err, setErr] = useState<Record<string, string>>({}); const [msg, setMsg] = useState("");
  const kindT: TemplateKey = init.kind === "product" ? "product" : init.kind === "post" ? "post" : "page";
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); const er: Record<string, string> = {};
    if (f.title.trim().length < 3) er.title = "عنوان دست‌کم ۳ نویسه باشد.";
    if (pd) { if (!isRial(pd.price)) er.price = "قیمت را به‌صورت عدد صحیح ریال بنویسید (بدون اعشار و جداکننده)."; if (pd.compareAt && !isRial(pd.compareAt)) er.compareAt = "قیمت قبل از تخفیف عدد صحیح ریال باشد."; if (pd.compareAt && isRial(pd.price) && isRial(pd.compareAt) && BigInt(pd.compareAt) <= BigInt(pd.price)) er.compareAt = "قیمت قبل از تخفیف باید از قیمت فروش بیشتر باشد."; pd.variants.forEach((v, i) => { if (!isRial(v.price)) er[`vp${i}`] = "قیمت تنوع عدد صحیح ریال باشد."; if (!/^\d+$/.test(v.stock)) er[`vs${i}`] = "موجودی عدد صحیح باشد."; }); }
    setErr(er); if (Object.keys(er).length) { setMsg(""); setTimeout(() => document.getElementById(`${uid}-title`)?.focus(), 0); return; }
    setMsg("اعتبارسنجی موفق بود. چیزی ذخیره نشد: ثبت در پایگاه داده، تراکنش موجودی و لاگ ممیزی در بستهٔ ۲ است.");
  };
  const ptabs = [["general", "عمومی"], ["inventory", "موجودی"], ["shipping", "ارسال"], ["attrs", "ویژگی‌ها"], ["vars", "تنوع‌ها"], ["seller", "فروشنده"]];
  return (
    <form onSubmit={submit} noValidate>
      {Object.keys(err).length > 0 && <div className="notice notice-error" role="alert"><p>{Object.keys(err).length} خطا؛ مقدارها حفظ شده‌اند.</p></div>}
      {msg && <div className="notice notice-warning" role="status"><p>{msg}</p></div>}
      <div className="adm-cols main-side">
        <div>
          <div className="field"><label htmlFor={`${uid}-title`}>عنوان</label><input id={`${uid}-title`} className="adm-title-input" value={f.title} onChange={(e) => { setF({ ...f, title: e.target.value }); }} aria-invalid={!!err.title} aria-describedby={err.title ? `${uid}-te` : undefined} />{err.title && <span id={`${uid}-te`} className="field-error">{err.title}</span>}</div>
          <p className="adm-permalink">پیوند یکتا: <bdi className="ltr">/{init.kind === "product" ? "p/" : init.kind === "post" ? "blog/" : ""}{seo.slug || f.slug}</bdi></p>
          <div className="field"><label htmlFor={`${uid}-body`}>{init.kind === "product" ? "توضیحات کامل" : "محتوا"}</label><textarea id={`${uid}-body`} rows={10} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></div>
          {init.kind !== "page" && <div className="field"><label htmlFor={`${uid}-ex`}>{init.kind === "product" ? "توضیح کوتاه" : "چکیده"}</label><textarea id={`${uid}-ex`} rows={3} value={f.excerpt} onChange={(e) => setF({ ...f, excerpt: e.target.value })} /></div>}
          {pd && (
            <Postbox title="اطلاعات محصول">
              <div className="nav-tab-wrapper" role="tablist" aria-label="اطلاعات محصول">{ptabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} aria-controls={`${uid}-pp-${k}`} id={`${uid}-pt-${k}`} className={`nav-tab${tab === k ? " nav-tab-active" : ""}`} onClick={() => setTab(k!)}>{l}</button>)}</div>
              <div role="tabpanel" id={`${uid}-pp-general`} aria-labelledby={`${uid}-pt-general`} hidden={tab !== "general"}>
                <div className="field"><label htmlFor={`${uid}-pr`}>قیمت فروش (ریال)</label><input id={`${uid}-pr`} dir="ltr" inputMode="numeric" value={pd.price} onChange={(e) => setPd({ ...pd, price: e.target.value })} aria-invalid={!!err.price} />{err.price && <span className="field-error">{err.price}</span>}<span className="field-hint">مبلغ به ریال و عدد صحیح؛ ممیز شناور وجود ندارد.</span></div>
                <div className="field"><label htmlFor={`${uid}-cp`}>قیمت قبل از تخفیف (ریال)</label><input id={`${uid}-cp`} dir="ltr" inputMode="numeric" value={pd.compareAt} onChange={(e) => setPd({ ...pd, compareAt: e.target.value })} aria-invalid={!!err.compareAt} />{err.compareAt && <span className="field-error">{err.compareAt}</span>}</div>
                <div className="field"><label htmlFor={`${uid}-mat`}>جنس</label><input id={`${uid}-mat`} value={pd.material} onChange={(e) => setPd({ ...pd, material: e.target.value })} /></div>
              </div>
              <div role="tabpanel" id={`${uid}-pp-inventory`} aria-labelledby={`${uid}-pt-inventory`} hidden={tab !== "inventory"}>
                <div className="field"><label htmlFor={`${uid}-sku`}>کد کالا (SKU)</label><input id={`${uid}-sku`} dir="ltr" value={pd.sku} onChange={(e) => setPd({ ...pd, sku: e.target.value })} /></div>
                <label className="check"><input type="checkbox" checked={pd.madeToOrder} onChange={(e) => setPd({ ...pd, madeToOrder: e.target.checked })} /> سفارشی‌ساز (موجودی فیزیکی ندارد؛ زمان ساخت در تحویل)</label>
                <p className="description">کاهش موجودی در سرور و با قفل تراکنشی انجام می‌شود؛ این فرم فقط مقدار اولیه را نشان می‌دهد.</p>
              </div>
              <div role="tabpanel" id={`${uid}-pp-shipping`} aria-labelledby={`${uid}-pt-shipping`} hidden={tab !== "shipping"}>
                <div className="field"><label htmlFor={`${uid}-sh`}>هزینهٔ ارسال (ریال)</label><input id={`${uid}-sh`} dir="ltr" inputMode="numeric" value={pd.shipping} onChange={(e) => setPd({ ...pd, shipping: e.target.value })} /></div>
                <div className="field"><label htmlFor={`${uid}-wt`}>وزن (کیلوگرم)</label><input id={`${uid}-wt`} dir="ltr" inputMode="numeric" value={pd.weight} onChange={(e) => setPd({ ...pd, weight: e.target.value })} /></div>
                <fieldset className="dim-row"><legend>ابعاد (سانتی‌متر)</legend>
                  {(["w", "d", "h"] as const).map((k) => <label key={k}>{k === "w" ? "عرض" : k === "d" ? "عمق" : "ارتفاع"} <input dir="ltr" inputMode="numeric" value={pd[k]} onChange={(e) => setPd({ ...pd, [k]: e.target.value })} /></label>)}</fieldset>
                <div className="field"><label htmlFor={`${uid}-dl`}>زمان تحویل</label><input id={`${uid}-dl`} value={pd.delivery} onChange={(e) => setPd({ ...pd, delivery: e.target.value })} /></div>
                <div className="field"><label htmlFor={`${uid}-in`}>نصب</label><input id={`${uid}-in`} value={pd.installation} onChange={(e) => setPd({ ...pd, installation: e.target.value })} /></div>
                <div className="field"><label htmlFor={`${uid}-wr`}>گارانتی (ماه)</label><input id={`${uid}-wr`} dir="ltr" inputMode="numeric" value={pd.warranty} onChange={(e) => setPd({ ...pd, warranty: e.target.value })} /></div>
              </div>
              <div role="tabpanel" id={`${uid}-pp-attrs`} aria-labelledby={`${uid}-pt-attrs`} hidden={tab !== "attrs"}>
                <table className="widefat striped"><caption className="sr-only">ویژگی‌های فنی</caption><thead><tr><th scope="col">نام</th><th scope="col">مقدار</th></tr></thead><tbody>{pd.specs.map(([a, b], i) => <tr key={i}><td><input aria-label={`نام ویژگی ${i + 1}`} value={a} onChange={(e) => setPd({ ...pd, specs: pd.specs.map((x, k) => (k === i ? [e.target.value, x[1]] : x)) })} /></td><td><input aria-label={`مقدار ویژگی ${i + 1}`} value={b} onChange={(e) => setPd({ ...pd, specs: pd.specs.map((x, k) => (k === i ? [x[0], e.target.value] : x)) })} /></td></tr>)}</tbody></table>
                <button type="button" className="button" onClick={() => setPd({ ...pd, specs: [...pd.specs, ["", ""]] })}>افزودن ویژگی</button>
              </div>
              <div role="tabpanel" id={`${uid}-pp-vars`} aria-labelledby={`${uid}-pt-vars`} hidden={tab !== "vars"}>
                <div className="adm-table-wrap" role="region" aria-label="تنوع‌ها" tabIndex={0}><table className="widefat striped"><caption className="sr-only">تنوع‌های محصول</caption><thead><tr><th scope="col">عنوان</th><th scope="col">قیمت (ریال)</th><th scope="col">موجودی</th><th scope="col">SKU</th></tr></thead>
                  <tbody>{pd.variants.map((v, i) => <tr key={i}>
                    <td><input aria-label={`عنوان تنوع ${i + 1}`} value={v.label} onChange={(e) => setPd({ ...pd, variants: pd.variants.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)) })} /></td>
                    <td><input aria-label={`قیمت تنوع ${i + 1}`} dir="ltr" inputMode="numeric" value={v.price} aria-invalid={!!err[`vp${i}`]} onChange={(e) => setPd({ ...pd, variants: pd.variants.map((x, k) => (k === i ? { ...x, price: e.target.value } : x)) })} />{err[`vp${i}`] && <span className="field-error">{err[`vp${i}`]}</span>}</td>
                    <td><input aria-label={`موجودی تنوع ${i + 1}`} dir="ltr" inputMode="numeric" value={v.stock} aria-invalid={!!err[`vs${i}`]} onChange={(e) => setPd({ ...pd, variants: pd.variants.map((x, k) => (k === i ? { ...x, stock: e.target.value } : x)) })} />{err[`vs${i}`] && <span className="field-error">{err[`vs${i}`]}</span>}</td>
                    <td><input aria-label={`SKU تنوع ${i + 1}`} dir="ltr" value={v.sku} onChange={(e) => setPd({ ...pd, variants: pd.variants.map((x, k) => (k === i ? { ...x, sku: e.target.value } : x)) })} /></td></tr>)}</tbody></table></div>
                <button type="button" className="button" onClick={() => setPd({ ...pd, variants: [...pd.variants, { label: "", price: pd.price, stock: "0", sku: "" }] })}>افزودن تنوع</button>
              </div>
              <div role="tabpanel" id={`${uid}-pp-seller`} aria-labelledby={`${uid}-pt-seller`} hidden={tab !== "seller"}>
                <div className="field"><label htmlFor={`${uid}-sel`}>فروشنده</label><select id={`${uid}-sel`} value={f.sellerId} onChange={(e) => setF({ ...f, sellerId: e.target.value })}>{init.sellers?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
                <p className="description">نرخ کمیسیون مؤثر هنگام ثبت سفارش روی همان سفارش ثبت می‌شود؛ تغییر بعدی نرخ سفارش‌های قبلی را عوض نمی‌کند.</p>
              </div>
            </Postbox>
          )}
          <Postbox title="سئو (هم‌ارز Yoast)"><SeoMetabox kind={kindT} title={f.title} excerpt={f.excerpt || f.body.slice(0, 160)} category={init.categories.find(([v]) => v === f.category)?.[1] ?? f.category} body={f.body} initial={seo} onChange={setSeo} /></Postbox>
        </div>
        <aside aria-label="تنظیمات انتشار">
          <Postbox title="انتشار">
            <div className="field"><label htmlFor={`${uid}-st`}>وضعیت</label><select id={`${uid}-st`} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="published">منتشرشده</option><option value="draft">پیش‌نویس</option>{init.kind === "product" && <option value="review">در انتظار بازبینی</option>}</select></div>
            <p className="submit"><button type="submit" className="button button-primary">{f.status === "published" ? "به‌روزرسانی" : "ذخیرهٔ پیش‌نویس"}</button></p>
          </Postbox>
          {init.kind !== "page" && <Postbox title="دسته‌بندی"><div className="field"><label htmlFor={`${uid}-ct`}>دسته</label><select id={`${uid}-ct`} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{init.categories.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div></Postbox>}
          {init.kind !== "page" && <Postbox title="برچسب‌ها"><div className="field"><label htmlFor={`${uid}-tg`}>برچسب‌ها (با ویرگول)</label><input id={`${uid}-tg`} value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} /></div></Postbox>}
          <Postbox title="تصویر شاخص">{f.image ? <img src={f.image} alt="" width={240} height={180} className="adm-thumb" /> : <p>تصویری انتخاب نشده.</p>}<p className="description">انتخاب از کتابخانهٔ رسانه در بستهٔ ۲ فعال می‌شود.</p></Postbox>
        </aside>
      </div>
    </form>
  );
}

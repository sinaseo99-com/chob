/* پنل: گالری چندتصویری، پیام‌های فروشنده، تنظیمات سئو/ظاهر، درون‌ریزی/برون‌بری و اشتراک (sandbox).
   همه از API ذخیره می‌شود (بدون localStorage و بدون پیام موفقیت ساختگی). بعد از live-admin.js بارگذاری می‌شود. */
(() => {
  'use strict';
  const PS = window.PanelServer, C = window.PANEL_CONFIG, PL = window.PanelLive;
  if (!PS || PS.demo || !PL || !PL.h) return;
  const { esc, api, toast, dialog, closeDialog, field, formVals, errText, setErr, when, fa } = PL.h;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const route = C.route, q = new URLSearchParams(location.search), SELLER = !!C.seller;
  const main = $('main'); if (!main) return;
  const btn = (label, attrs = '', cls = 'secondary sm') => `<button ${/\btype=/.test(attrs) ? '' : 'type="button" '}class="btn ${cls}" ${attrs}>${label}</button>`;
  const err = () => '<p class="field-error" data-form-error role="alert" hidden></p>';
  const sect = (title, body, attrs = '') => `<section class="card" ${attrs}><div class="card-head"><h2>${title}</h2></div><div class="card-body">${body}</div></section>`;
  const heading = $('.page-heading', main);
  const host = document.createElement('div'); host.dataset.livePlatform = route; host.setAttribute('aria-live', 'polite');
  const mount = () => { let n = heading ? heading.nextElementSibling : null; while (n) { const x = n.nextElementSibling; n.remove(); n = x; } main.append(host); const a = $('.actions', heading || document); if (a) a.innerHTML = ''; };
  const loading = () => { host.innerHTML = '<p class="muted" role="status">در حال بارگذاری از سرور…</p>'; };
  const fail = (r) => { host.innerHTML = `<div class="alert error" role="alert">${esc(errText(r))}</div>`; };
  let adminSid = ''; const impBase = () => (SELLER ? `/api/seller/${mySeller().id}` : `/api/admin/sellers/${adminSid}`);
  const mySeller = () => (PS.sellers || []).find((x) => x.slug === PS.mySeller);
  const b64 = (file) => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.onerror = no; fr.readAsDataURL(file); });
  const toman = (rial) => { try { const v = BigInt(rial); return fa((v / 10n).toString()) + ' تومان'; } catch { return esc(rial); } };

  /* ───── گالری محصول (بخش افزوده به صفحهٔ ویرایش محصول) ───── */
  let galSlug = null;
  document.addEventListener('change', async (e) => {
    const sel = e.target.closest && e.target.closest('select[data-lp-var]'); if (!sel || !galSlug) return;
    sel.disabled = true; const r = await api('PATCH', `/api/panel/products/${encodeURIComponent(galSlug)}/images/${sel.dataset.id}`, { variantId: sel.value || null });
    if (!r.ok) { toast(errText(r)); } else toast('تصویر به تنوع انتخاب‌شده وصل شد.');
    gallery();
  });
  async function gallery() {
    galSlug = q.get('id'); if (!galSlug) return;
    let g = $('[data-gallery]'); if (!g) { g = document.createElement('div'); g.dataset.gallery = '1'; main.append(g); }
    const r = await api('GET', `/api/panel/products/${encodeURIComponent(galSlug)}/images`);
    if (!r.ok) { g.innerHTML = `<div class="alert error" role="alert">${esc(errText(r))}</div>`; return; }
    const imgs = r.data.images; const pr = await api('GET', `/api/panel/products/${encodeURIComponent(galSlug)}`); const vars = pr.ok ? (pr.data.product.variants || []) : [];
    const varSel = (m, i) => vars.length ? `<label class="small">تصویر برای: <select data-lp-var data-id="${m.id}" aria-label="تنوعِ تصویر ${fa(i + 1)}"><option value="">همهٔ تنوع‌ها (عمومی)</option>${vars.map((v) => `<option value="${esc(v.id)}"${m.variantId === v.id ? ' selected' : ''}>${esc(v.name)} · ${esc(v.sku)}</option>`).join('')}</select></label>` : '';
    g.innerHTML = sect('گالری تصاویر محصول', `<form data-lp-form="gimg" novalidate>${field('فایل (JPG/PNG/WebP، حداکثر ۲ مگابایت)', 'file', '', 'file', null, 'accept="image/jpeg,image/png,image/webp" required')}${field('متن جایگزین (alt)', 'alt', '', 'text', null, 'maxlength="200"')}${err()}${btn('افزودن تصویر', 'type="submit"', 'primary')} <span class="hint">حداکثر ${fa(r.data.max)} تصویر؛ ${fa(imgs.length)} ثبت شده.</span></form>`
      + (imgs.length ? `<ol class="g3" data-gallery-list style="list-style:none;padding:0">${imgs.map((m, i) => `<li class="card" style="padding:10px" data-gimg="${m.id}"><img src="${esc(m.url)}" alt="${esc(m.alt)}" style="width:100%;height:140px;object-fit:cover"><p class="small">جایگاه ${fa(i + 1)}</p><form data-lp-form="galt" data-id="${m.id}" class="row">${`<input name="alt" value="${esc(m.alt)}" aria-label="متن جایگزین تصویر ${fa(i + 1)}" maxlength="200">`}${btn('ذخیرهٔ alt', 'type="submit"')}</form>${varSel(m, i)}<div class="row">${btn('↑ بالاتر', `data-lp="gup" data-id="${m.id}"${i === 0 ? ' disabled' : ''}`)}${btn('↓ پایین‌تر', `data-lp="gdown" data-id="${m.id}"${i === imgs.length - 1 ? ' disabled' : ''}`)}${btn('حذف', `data-lp="gdel" data-id="${m.id}"`, 'danger sm')}</div></li>`).join('')}</ol>` : '<p>هنوز تصویری در گالری نیست.</p>'));
    g.dataset.ids = JSON.stringify(imgs.map((m) => m.id));
  }

  /* ───── پیام‌های فروشنده ───── */
  async function messages() {
    mount(); loading(); const me = mySeller(); if (!me) { host.innerHTML = '<div class="alert error" role="alert">فروشندهٔ این حساب پیدا نشد.</div>'; return; }
    const cid = q.get('id');
    if (cid) {
      const r = await api('GET', '/api/messages/' + encodeURIComponent(cid)); if (!r.ok) return fail(r); const c = r.data.conversation;
      host.innerHTML = sect(esc(c.subject), `<p class="small">مشتری: ${esc(c.customerName || '—')} · وضعیت: <span class="pill ${c.status === 'open' ? 'green' : ''}">${c.status === 'open' ? 'باز' : 'بسته'}</span></p><ul data-thread style="list-style:none;padding:0">${r.data.messages.map((m) => `<li class="card" style="padding:10px;margin-bottom:8px;${m.from === 'seller' ? 'background:var(--surface-2,#f6f4f0)' : ''}"><strong>${m.from === 'seller' ? 'شما' : 'مشتری'}</strong> <small class="muted">${when(m.createdAt)}${m.from === 'seller' ? (m.read ? ' · خوانده‌شد' : ' · هنوز خوانده نشده') : ''}</small><p>${esc(m.body)}</p></li>`).join('')}</ul>`
        + (c.status === 'open' ? `<form data-lp-form="mreply" data-id="${esc(c.id)}" novalidate>${field('پاسخ', 'body', '', 'textarea', null, 'required maxlength="2000" rows="4"')}${err()}${btn('ارسال پاسخ', 'type="submit"', 'primary')} ${btn('بستن گفتگو', `data-lp="mclose" data-id="${esc(c.id)}" data-v="1"`)}</form>` : btn('بازکردن دوباره', `data-lp="mclose" data-id="${esc(c.id)}" data-v="0"`)) + '<p><a class="btn secondary" href="/panel/messages">بازگشت به فهرست</a></p>');
      return;
    }
    const r = await api('GET', `/api/seller/${me.id}/messages`); if (!r.ok) return fail(r);
    host.innerHTML = sect('پیام‌های مشتریان', r.data.conversations.length ? `<div class="table-wrap" style="overflow:auto"><table class="data-table" data-messages><thead><tr><th scope="col">موضوع</th><th scope="col">مشتری</th><th scope="col">آخرین پیام</th><th scope="col">وضعیت</th></tr></thead><tbody>${r.data.conversations.map((c) => `<tr><td><a href="/panel/messages?id=${esc(c.id)}">${esc(c.subject)}</a>${c.unread ? ` <span class="pill orange" data-unread>${fa(c.unread)} جدید</span>` : ''}</td><td>${esc(c.customerName || '—')}</td><td>${when(c.lastMessageAt)}</td><td>${c.status === 'open' ? 'باز' : 'بسته'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty-state"><p>هنوز پیامی از مشتری‌ها نرسیده است.</p></div>');
  }

  /* ───── سئو و ظاهر ───── */
  let cfg = null;
  const loadCfg = async (key) => { const r = await api('GET', '/api/admin/site-config/' + key); if (!r.ok) { fail(r); return null; } cfg = r.data; return r.data; };
  const SEOBOX = { 'admin/seo/general': 'general', 'admin/seo/appearance': 'search', 'admin/seo/social': 'social', 'admin/seo/robots': 'robots', 'admin/seo/sitemap': 'sitemap' };
  async function seoPage() {
    mount(); loading(); const d = await loadCfg('seo'); if (!d) return; const v = d.value, kind = SEOBOX[route];
    const media = await api('GET', '/api/admin/media'); const ml = media.ok ? media.data.media : [];
    const parts = {
      general: `${field('نام سایت (برای قالب عنوان)', 'siteName', v.siteName, 'text', null, 'maxlength="60"')}${field('توضیح پیش‌فرض متا', 'defaultDescription', v.defaultDescription, 'textarea', null, 'maxlength="300" rows="3"')}`,
      search: `${field('قالب عنوان (باید %title% داشته باشد؛ %site% = نام سایت)', 'titleTemplate', v.titleTemplate, 'text', null, 'required maxlength="120" dir="ltr"')}<p class="hint">پیش‌نمایش: <span data-title-preview dir="auto"></span></p>`,
      social: `${field('نوع کارت شبکه‌های اجتماعی', 'twitterCard', v.twitterCard, 'select', [['summary', 'کوچک'], ['summary_large_image', 'تصویر بزرگ']])}${field('تصویر پیش‌فرض اشتراک‌گذاری', 'ogImageMediaId', v.ogImageMediaId || '', 'select', [['', '— بدون تصویر —'], ...ml.map((m) => [m.id, m.originalName || m.id.slice(0, 8)])])}`,
      robots: `${field('ایندکس‌شدن', 'indexing', v.indexing, 'select', [['inherit', 'طبق تنظیم محیط (ADR-018)'], ['closed', 'بستن کامل (سخت‌گیرانه‌تر)']])}${field('مسیرهای بسته‌شده (هر خط یک مسیر، با /)', 'disallowPaths', v.disallowPaths.join('\n'), 'textarea', null, 'rows="4" dir="ltr"')}<p class="hint">باز یا بسته‌بودن اصلی سایت فقط با متغیر محیطی NEXT_PUBLIC_ALLOW_INDEX تعیین می‌شود؛ این صفحه فقط می‌تواند سخت‌گیرانه‌تر کند.</p>`,
      sitemap: `<label><input type="checkbox" name="sm_products" ${v.sitemap.products ? 'checked' : ''}> محصولات منتشرشده (به‌جز نمونه)</label><br><label><input type="checkbox" name="sm_articles" ${v.sitemap.articles ? 'checked' : ''}> مقاله‌ها</label><br><label><input type="checkbox" name="sm_pages" ${v.sitemap.pages ? 'checked' : ''}> صفحه‌ها</label>`,
    }[kind];
    const links = kind === 'robots' ? '<p><a href="/api/seo/robots.txt" target="_blank" rel="noopener">مشاهدهٔ robots.txt تولیدشده</a></p>' : kind === 'sitemap' ? '<p><a href="/api/seo/sitemap.xml" target="_blank" rel="noopener">مشاهدهٔ sitemap.xml (در حالت بسته ۴۰۴ است)</a></p>' : '';
    host.innerHTML = sect('تنظیمات سئو', `<form data-lp-form="seo" data-kind="${kind}" data-version="${d.version}" novalidate>${parts}${err()}${btn('ذخیره', 'type="submit"', 'primary')} <span class="hint" data-cfg-version>نسخه ${fa(d.version)}</span></form>${links}`);
    const prev = () => { const f = $('[data-lp-form=seo]'); const t = f.titleTemplate; const p = $('[data-title-preview]'); if (t && p) p.textContent = t.value.replace(/%title%/g, 'کاناپهٔ نمونه').replace(/%site%|%siteName%/g, v.siteName || 'نام سایت'); };
    $('[name=titleTemplate]')?.addEventListener('input', prev); prev();
  }
  async function bulkPage() {
    mount(); host.innerHTML = sect('پر کردن گروهی عنوان سئوی خالی', `<form data-lp-form="bulk" novalidate>${field('نوع محتوا', 'entity', 'products', 'select', [['products', 'محصولات'], ['articles', 'مقاله‌ها'], ['pages', 'صفحه‌ها']])}${err()}${btn('پیش‌نمایش اثر', 'type="submit" data-apply="0"', 'secondary')} ${btn('اعمال روی همه', 'type="submit" data-apply="1"', 'primary')}</form><div data-bulk-out aria-live="polite"></div><p class="hint">فقط عنوان‌های سئوی خالی از روی قالب عنوان پر می‌شوند؛ موارد پرشده دست نمی‌خورند.</p>`);
  }
  async function appearancePage() {
    mount(); loading(); const d = await loadCfg('appearance'); if (!d) return; const v = d.value;
    host.innerHTML = sect('ظاهر و صفحهٔ اصلی', `<form data-lp-form="appearance" data-version="${d.version}" novalidate>${field('رنگ تأکید (#RRGGBB، خالی = پیش‌فرض طراحی)', 'accentColor', v.accentColor || '', 'text', null, 'dir="ltr" maxlength="7" pattern="#[0-9a-fA-F]{6}"')}${field('تراکم', 'density', v.density, 'select', [['comfortable', 'راحت'], ['compact', 'فشرده']])}${field('یادداشت پاورقی', 'footerNote', v.footerNote, 'text', null, 'maxlength="300"')}`
      + `<fieldset><legend>نوار اعلان</legend><label><input type="checkbox" name="annOn" ${v.announcement.enabled ? 'checked' : ''}> فعال</label>${field('متن اعلان', 'annText', v.announcement.text, 'text', null, 'maxlength="200"')}${field('پیوند (با /)', 'annHref', v.announcement.href || '', 'text', null, 'dir="ltr"')}</fieldset>`
      + `<fieldset><legend>بخش‌های صفحهٔ اصلی</legend><label><input type="checkbox" name="hsFeatured" ${v.homeSections.featured ? 'checked' : ''}> محصولات ویژه</label> <label><input type="checkbox" name="hsCategories" ${v.homeSections.categories ? 'checked' : ''}> دسته‌ها</label> <label><input type="checkbox" name="hsBlog" ${v.homeSections.blog ? 'checked' : ''}> بلاگ</label></fieldset>${err()}${btn('ذخیره', 'type="submit"', 'primary')} <span class="hint" data-cfg-version>نسخه ${fa(d.version)}</span></form><p class="hint">این تنظیمات از API عمومی <span dir="ltr">/api/site-config/appearance</span> خوانده می‌شود؛ اعمال روی ظاهر فروشگاه ایستا هنوز وصل نیست (بخش باقی‌مانده).</p>`);
  }

  /* ───── درون‌ریزی/برون‌بری (فروشنده) ───── */
  async function importExport() {
    mount(); let me = mySeller();
    if (!SELLER) { // نسخهٔ مدیر: فروشنده باید صریح انتخاب شود؛ تا انتخاب، هیچ عملیاتی در دسترس نیست
      loading(); const sr = await api('GET', '/api/admin/sellers'); if (!sr.ok) return fail(sr);
      const items = sr.data.items.filter((x) => x.kind !== 'platform'); adminSid = q.get('seller') || '';
      const pick = `<div class="field"><label for="imp-seller">فروشنده (دامنهٔ عملیات)</label><select id="imp-seller" data-imp-seller><option value="">— انتخاب فروشنده —</option>${items.map((x) => `<option value="${esc(x.id)}"${x.id === adminSid ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select><span class="small muted">عملیات فقط روی فروشندهٔ انتخاب‌شده اعمال می‌شود و با نام شما ممیزی می‌شود.</span></div>`;
      if (!items.some((x) => x.id === adminSid)) { host.innerHTML = sect('درون‌ریزی/برون‌بری (مدیر)', pick + '<p class="hint" data-imp-need-seller>برای ادامه یک فروشنده انتخاب کنید.</p>'); $('[data-imp-seller]').addEventListener('change', (e) => { if (e.target.value) location.search = '?seller=' + encodeURIComponent(e.target.value); }); return; }
      me = items.find((x) => x.id === adminSid);
    }
    if (!me) { host.innerHTML = '<div class="alert error" role="alert">فروشندهٔ این حساب پیدا نشد.</div>'; return; }
    host.innerHTML = sect('برون‌بری', `<p>قیمت و موجودی همهٔ تنوع‌های فعال فروشگاه شما به‌صورت CSV.</p>${btn('دریافت CSV', 'data-lp="export"', 'primary')}`)
      + sect('درون‌ریزی قیمت و موجودی', `<form data-lp-form="ipreview" novalidate><p class="small">ستون‌ها: <span dir="ltr">sku, price_rial, on_hand</span> (حداقل sku و یکی از دو دیگر). ابتدا پیش‌نمایش اثر می‌گیرید؛ تا «اعمال» چیزی تغییر نمی‌کند.</p>${field('فایل CSV', 'file', '', 'file', null, 'accept=".csv,text/csv" required')}${err()}${btn('پیش‌نمایش اثر', 'type="submit"', 'primary')}</form><div data-import-out aria-live="polite"></div>`);
  }
  const renderPreview = (j) => {
    const errs = j.errors.length ? `<h3>گزارش خطا (${fa(j.errorCount)})</h3><ul data-import-errors>${j.errors.map((e) => `<li>سطر ${fa(e.line)}${e.sku ? ' · <span dir="ltr">' + esc(e.sku) + '</span>' : ''}: ${esc(e.message)}</li>`).join('')}</ul>` : '';
    const rows = j.changes.length ? `<div class="table-wrap" style="overflow:auto"><table class="data-table"><thead><tr><th scope="col">SKU</th><th scope="col">قیمت</th><th scope="col">موجودی</th></tr></thead><tbody>${j.changes.map((c) => `<tr><td dir="ltr">${esc(c.sku)}</td><td>${c.priceTo ? toman(c.priceFrom) + ' ← ' + toman(c.priceTo) : '—'}</td><td>${c.onHandTo !== null ? fa(c.onHandFrom) + ' ← ' + fa(c.onHandTo) : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<p>هیچ تغییری برای اعمال نیست.</p>';
    return `<h3>پیش‌نمایش اثر</h3><p data-import-summary>${fa(j.totalRows)} سطر · ${fa(j.changed)} تغییر (${fa(j.impact.priceChanges)} قیمت، ${fa(j.impact.stockChanges)} موجودی) · ${fa(j.unchanged)} بدون تغییر · ${fa(j.errorCount)} خطا</p>${rows}${errs}`
      + (j.changed ? `<div class="row mt">${j.errorCount ? btn('اعمال ردیف‌های معتبر (نادیده‌گرفتن خطاها)', `data-lp="iapply" data-id="${j.id}" data-skip="1"`, 'primary') : btn('اعمال تغییرات', `data-lp="iapply" data-id="${j.id}" data-skip="0"`, 'primary')}</div>` : '');
  };

  /* ───── اشتراک (sandbox) ───── */
  const SSTAT = { active: 'فعال', cancelled: 'لغوشده', expired: 'منقضی' }, ISTAT = { open: 'پرداخت‌نشده', paid: 'پرداخت‌شده (sandbox)', void: 'باطل' };
  async function sellerSubscription() {
    mount(); loading(); const me = mySeller(); if (!me) { host.innerHTML = '<div class="alert error" role="alert">فروشندهٔ این حساب پیدا نشد.</div>'; return; }
    const r = await api('GET', `/api/seller/${me.id}/subscription`); if (!r.ok) return fail(r); const s = r.data.subscription;
    host.innerHTML = '<div class="alert" role="status" data-subscription-sandbox>این بخش فقط sandbox است: فروش واقعی اشتراک خاموش است و هیچ پرداخت واقعی انجام نمی‌شود. مبلغ‌ها پیشنهادی‌اند تا مالک تأیید کند.</div>'
      + sect('اشتراک من', s ? `<div class="table-wrap"><table class="data-table"><tbody><tr><th scope="row">طرح</th><td data-subscription-plan>${esc(s.plan.title)} — ${toman(s.plan.priceRial)} / ${fa(s.plan.periodDays)} روز</td></tr><tr><th scope="row">وضعیت</th><td data-subscription-state>${SSTAT[s.status] || s.status}</td></tr><tr><th scope="row">دوره</th><td>${when(s.periodStart)} تا ${when(s.periodEnd)}</td></tr><tr><th scope="row">تمدید خودکار</th><td>${s.autoRenew ? 'روشن' : 'خاموش'}</td></tr></tbody></table></div>${s.status === 'active' && s.autoRenew ? btn('لغو اشتراک', `data-lp="scancel" data-sid="${esc(me.id)}"`, 'danger sm') : ''}` : '<p data-subscription-state>اشتراکی برای این فروشگاه ثبت نشده است. اشتراک را مدیر سکو ثبت می‌کند.</p>')
      + sect('صورتحساب‌ها', r.data.invoices.length ? `<div class="table-wrap"><table class="data-table" data-invoices><thead><tr><th scope="col">دوره</th><th scope="col">مبلغ</th><th scope="col">سررسید</th><th scope="col">وضعیت</th></tr></thead><tbody>${r.data.invoices.map((i) => `<tr><td>${when(i.periodStart)} تا ${when(i.periodEnd)}</td><td>${toman(i.amountRial)}</td><td>${when(i.dueAt)}</td><td>${ISTAT[i.status] || i.status}</td></tr>`).join('')}</tbody></table></div>` : '<p>صورتحسابی نیست.</p>');
  }
  async function adminSubscriptions() {
    mount(); loading(); const [p, s] = await Promise.all([api('GET', '/api/admin/subscription/plans'), Promise.resolve({ sellers: PS.sellers || [] })]); if (!p.ok) return fail(p);
    const sel = s.sellers.filter((x) => x.kind !== 'platform');
    host.innerHTML = '<div class="alert" role="note">فقط sandbox؛ فروش واقعی خاموش است. طرح تا تأیید صریح مدیر «پیشنهادی» می‌ماند و قابل استفاده نیست.</div>'
      + sect('طرح‌ها', (p.data.plans.length ? `<div class="table-wrap"><table class="data-table" data-plans><thead><tr><th scope="col">کد</th><th scope="col">عنوان</th><th scope="col">مبلغ</th><th scope="col">دوره</th><th scope="col">وضعیت</th><th scope="col"><span class="sr-only">عملیات</span></th></tr></thead><tbody>${p.data.plans.map((x) => `<tr><td dir="ltr">${esc(x.code)}</td><td>${esc(x.title)}</td><td>${toman(x.priceRial)}</td><td>${fa(x.periodDays)} روز</td><td>${x.status === 'proposed' ? 'پیشنهادی' : x.status === 'active' ? 'فعال' : 'بایگانی'}</td><td>${x.status !== 'active' ? btn('تأیید و فعال‌سازی', `data-lp="pact" data-id="${x.id}" data-s="active"`) : btn('بایگانی', `data-lp="pact" data-id="${x.id}" data-s="archived"`)}</td></tr>`).join('')}</tbody></table></div>` : '<p>طرحی ثبت نشده است.</p>')
        + `<form data-lp-form="plan" novalidate class="form-grid">${field('کد (لاتین)', 'code', '', 'text', null, 'required dir="ltr" maxlength="30"')}${field('عنوان', 'title', '', 'text', null, 'required maxlength="100"')}${field('مبلغ (تومان)', 'priceToman', '', 'text', null, 'required inputmode="numeric"')}${field('دوره (روز)', 'periodDays', '30', 'text', null, 'required inputmode="numeric"')}${field('امکانات', 'features', '', 'text', null, 'maxlength="1000"')}${err()}${btn('ثبت طرح پیشنهادی', 'type="submit"', 'primary')}</form>`)
      + sect('شروع اشتراک فروشنده (sandbox)', `<form data-lp-form="substart" novalidate>${field('فروشنده', 'sellerId', '', 'select', [['', '— انتخاب —'], ...sel.map((x) => [x.id, x.name])])}${field('کد طرح فعال', 'planCode', '', 'text', null, 'required dir="ltr"')}${err()}${btn('شروع', 'type="submit"', 'primary')}</form><div data-sub-out></div>`);
  }

  /* ───── رویدادها ───── */
  const csvText = (f) => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.onerror = no; fr.readAsText(f, 'utf-8'); });
  document.addEventListener('submit', async (e) => {
    const f = e.target; if (!(f instanceof HTMLFormElement) || !f.dataset.lpForm) return; e.preventDefault(); e.stopImmediatePropagation(); setErr(f, '');
    const bs = $$('button[type=submit]', f); bs.forEach((b) => (b.disabled = true));
    try {
      const k = f.dataset.lpForm, v = formVals(f);
      if (k === 'gimg') { const file = f.file.files[0]; if (!file) return setErr(f, 'فایلی انتخاب نشده است.'); if (file.size > 2 * 1024 * 1024) return setErr(f, 'حجم تصویر باید حداکثر ۲ مگابایت باشد.'); const r = await api('POST', `/api/panel/products/${encodeURIComponent(galSlug)}/images`, { contentBase64: await b64(file), alt: String(v.alt || '').trim(), name: file.name }); if (!r.ok) return setErr(f, errText(r)); toast('تصویر به گالری افزوده شد.'); await gallery(); }
      else if (k === 'galt') { const r = await api('PATCH', `/api/panel/products/${encodeURIComponent(galSlug)}/images/${f.dataset.id}`, { alt: String(v.alt || '').trim() }); toast(r.ok ? 'متن جایگزین ذخیره شد.' : errText(r)); }
      else if (k === 'mreply') { f.dataset.ck = f.dataset.ck || crypto.randomUUID(); const r = await api('POST', `/api/messages/${f.dataset.id}/reply`, { body: String(v.body || '').trim(), clientKey: f.dataset.ck }); if (!r.ok) return setErr(f, errText(r)); toast('پاسخ ارسال شد.'); await messages(); }
      else if (k === 'seo') { const val = JSON.parse(JSON.stringify(cfg.value)); if (f.siteName) val.siteName = f.siteName.value.trim(); if (f.defaultDescription) val.defaultDescription = f.defaultDescription.value.trim(); if (f.titleTemplate) val.titleTemplate = f.titleTemplate.value.trim(); if (f.twitterCard) { val.twitterCard = f.twitterCard.value; val.ogImageMediaId = f.ogImageMediaId.value || null; } if (f.indexing) { val.indexing = f.indexing.value; val.disallowPaths = String(v.disallowPaths || '').split('\n').map((x) => x.trim()).filter(Boolean); } if (f.sm_products) val.sitemap = { products: f.sm_products.checked, articles: f.sm_articles.checked, pages: f.sm_pages.checked };
        const r = await api('PUT', '/api/admin/site-config/seo', { expectedVersion: Number(f.dataset.version), value: val }); if (!r.ok) return setErr(f, errText(r)); toast('تنظیمات سئو ذخیره شد.'); await seoPage(); }
      else if (k === 'appearance') { const val = { accentColor: String(v.accentColor || '').trim() || null, density: v.density, logoMediaId: cfg.value.logoMediaId, footerNote: String(v.footerNote || '').trim(), announcement: { enabled: f.annOn.checked, text: String(v.annText || '').trim(), href: String(v.annHref || '').trim() || null }, homeSections: { featured: f.hsFeatured.checked, categories: f.hsCategories.checked, blog: f.hsBlog.checked } };
        const r = await api('PUT', '/api/admin/site-config/appearance', { expectedVersion: Number(f.dataset.version), value: val }); if (!r.ok) return setErr(f, errText(r)); toast('تنظیمات ظاهر ذخیره شد.'); await appearancePage(); }
      else if (k === 'cfgset') { const key = f.dataset.key; const int = (x, a, b) => { const n = Number(String(x).replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c))); return Number.isInteger(n) && n >= a && n <= b ? n : null; };
        let val; if (key === 'general') val = { tagline: String(v.tagline || '').trim() };
        else if (key === 'media') { const kb = int(v.maxUploadKb, 50, 2048); if (kb === null) return setErr(f, 'حجم باید عددی صحیح بین ۵۰ تا ۲۰۴۸ باشد.'); const t = $$('input[type=checkbox]:checked', f).map((x) => x.value); if (!t.length) return setErr(f, 'دست‌کم یک نوع تصویر باید مجاز بماند.'); val = { maxUploadKb: kb, allowedTypes: t }; }
        else { const n = int(v.maxPerHour, 1, 60); if (n === null) return setErr(f, 'سقف باید عددی صحیح بین ۱ تا ۶۰ باشد.'); val = { commentsEnabled: f.commentsEnabled.checked, maxPerHour: n }; }
        const r = await api('PUT', '/api/admin/site-config/' + key, { expectedVersion: Number(f.dataset.version), value: val }); if (!r.ok) return setErr(f, r.status === 409 ? 'این تنظیم همزمان تغییر کرده است؛ صفحه را تازه کنید.' : errText(r)); toast('تنظیمات ذخیره شد.'); await settingsPage(); }
      else if (k === 'bulk') { const apply = e.submitter?.dataset.apply === '1'; const r = await api('POST', '/api/admin/seo/bulk-fill', { entity: v.entity, apply }); if (!r.ok) return setErr(f, errText(r)); $('[data-bulk-out]').innerHTML = `<p data-bulk-result>${apply ? 'اعمال شد' : 'پیش‌نمایش'}: ${fa(r.data.count)} مورد.</p>` + (r.data.samples.length ? `<ul>${r.data.samples.map((x) => `<li>${esc(x.title)} ← <span dir="auto">${esc(x.seoTitle)}</span></li>`).join('')}</ul>` : ''); if (apply) toast('عنوان‌های سئو پر شد.'); }
      else if (k === 'ipreview') { const file = f.file.files[0]; if (!file) return setErr(f, 'فایلی انتخاب نشده است.'); const r = await api('POST', `${impBase()}/import/preview`, { csv: await csvText(file) }); if (!r.ok) return setErr(f, errText(r)); $('[data-import-out]').innerHTML = renderPreview(r.data); }
      else if (k === 'plan') { const t = String(v.priceToman).replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[,٬\s]/g, ''); if (!/^\d{1,11}$/.test(t)) return setErr(f, 'مبلغ باید عدد صحیح (تومان) باشد.'); const r = await api('POST', '/api/admin/subscription/plans', { code: String(v.code).trim(), title: String(v.title).trim(), priceRial: String(BigInt(t) * 10n), periodDays: Number(v.periodDays), features: String(v.features || '').trim() }); if (!r.ok) return setErr(f, errText(r)); toast('طرح پیشنهادی ثبت شد.'); await adminSubscriptions(); }
      else if (k === 'substart') { if (!v.sellerId) return setErr(f, 'فروشنده را انتخاب کن.'); const r = await api('POST', `/api/admin/sellers/${v.sellerId}/subscription`, { planCode: String(v.planCode).trim() }); if (!r.ok) return setErr(f, errText(r)); const inv = r.data.invoices[0]; $('[data-sub-out]').innerHTML = `<p data-sub-started>اشتراک sandbox ثبت شد؛ صورتحساب ${toman(inv.amountRial)} ${ISTAT[inv.status]}.</p>` + (inv.status === 'open' ? btn('ثبت پرداخت sandbox', `data-lp="ipay" data-id="${inv.id}"`) : ''); toast('اشتراک sandbox ثبت شد.'); }
    } finally { bs.forEach((b) => (b.disabled = false)); }
  }, true);
  document.addEventListener('click', async (e) => {
    const t = e.target instanceof Element ? e.target.closest('[data-lp]') : null; if (!t) return; const d = t.dataset; e.preventDefault(); e.stopImmediatePropagation();
    const move = async (id, dir) => { const g = $('[data-gallery]'); const ids = JSON.parse(g.dataset.ids); const i = ids.indexOf(id), j = i + dir; if (i < 0 || j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; const r = await api('PUT', `/api/panel/products/${encodeURIComponent(galSlug)}/images/order`, { ids }); toast(r.ok ? 'ترتیب ذخیره شد.' : errText(r)); await gallery(); };
    if (d.lp === 'gup') await move(d.id, -1); else if (d.lp === 'gdown') await move(d.id, 1);
    else if (d.lp === 'gdel') { if (!confirm('این تصویر از گالری حذف شود؟')) return; const r = await api('DELETE', `/api/panel/products/${encodeURIComponent(galSlug)}/images/${d.id}`, {}); toast(r.ok ? 'تصویر حذف شد.' : errText(r)); await gallery(); }
    else if (d.lp === 'mclose') { const r = await api('POST', `/api/messages/${d.id}/close`, { closed: d.v === '1' }); toast(r.ok ? 'ثبت شد.' : errText(r)); await messages(); }
    else if (d.lp === 'export') { const r = await fetch(`${impBase()}/export/variants.csv`, { credentials: 'same-origin' }); if (!r.ok) return toast('دریافت فایل ناموفق بود.'); const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'variants.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
    else if (d.lp === 'iapply') { t.disabled = true; const r = await api('POST', `${impBase()}/import/${d.id}/apply`, { skipInvalid: d.skip === '1' }); t.disabled = false; if (!r.ok) return toast(errText(r)); $('[data-import-out]').innerHTML = `<p data-import-applied>اعمال شد: ${fa(r.data.applied)} ردیف${r.data.skipped.length ? ' · ' + fa(r.data.skipped.length) + ' ردیف به‌دلیل تغییر از زمان پیش‌نمایش رد شد' : ''}.</p>` + (r.data.skipped.length ? `<ul>${r.data.skipped.map((x) => `<li dir="auto">${esc(x.sku)}: ${esc(x.message)}</li>`).join('')}</ul>` : ''); toast('درون‌ریزی اعمال شد.'); }
    else if (d.lp === 'scancel') { if (!confirm('تمدید خودکار اشتراک خاموش شود؟ اشتراک تا پایان دوره فعال می‌ماند.')) return; const r = await api('POST', `/api/seller/${d.sid}/subscription/cancel`, {}); toast(r.ok ? 'لغو ثبت شد.' : errText(r)); await sellerSubscription(); }
    else if (d.lp === 'pact') { const r = await api('POST', `/api/admin/subscription/plans/${d.id}/status`, { status: d.s, confirm: d.s === 'active' }); toast(r.ok ? 'ثبت شد.' : errText(r)); await adminSubscriptions(); }
    else if (d.lp === 'ipay') { const r = await api('POST', `/api/admin/subscription/invoices/${d.id}/sandbox-pay`, {}); toast(r.ok ? 'پرداخت sandbox ثبت شد (انتقال وجه واقعی ندارد).' : errText(r)); }
  }, true);

  /* پیوندهای ناوبری صفحه‌های افزوده (کیت طراحی این صفحه‌ها را نداشت) */
  (() => { const nav = $('.sidebar-nav'); if (!nav) return; const href = SELLER ? '/panel/import-export' : '/admin/subscriptions'; const label = SELLER ? 'درون‌ریزی و برون‌بری' : 'اشتراک فروشندگان'; if (nav.querySelector(`a[href="${href}"]`)) return; const g = document.createElement('div'); g.className = 'nav-group'; g.innerHTML = `<a class="nav-main" href="${href}" title="${label}"${route === href.slice(1) ? ' aria-current="page"' : ''}><svg class="icon" aria-hidden="true"><use href="#i-wallet"></use></svg><span>${label}</span></a>`; nav.append(g); })();
  /* ───── تنظیمات همگانی/رسانه/گفت‌وگو + نماهای فقط‌خواندنی (پیوندها، نوشتن/خواندن، ماژول‌ها، سئو) ───── */
  const SET_KEY = { 'admin/settings/general': 'general', 'admin/settings/media': 'media', 'admin/settings/discussion': 'discussion' };
  async function settingsPage() {
    mount(); loading(); const key = SET_KEY[route]; const d = await loadCfg(key); if (!d) return; const v = d.value;
    const body = key === 'general' ? field('شعار سایت (در عنوان صفحهٔ اصلی دیده می‌شود)', 'tagline', v.tagline, 'text', null, 'maxlength="120"')
      : key === 'media' ? field('حداکثر حجم بارگذاری (کیلوبایت، ۵۰ تا ۲۰۴۸)', 'maxUploadKb', String(v.maxUploadKb), 'text', null, 'required inputmode="numeric" dir="ltr"') + `<fieldset><legend>نوع‌های مجاز تصویر</legend>${[['image/jpeg', 'JPG'], ['image/png', 'PNG'], ['image/webp', 'WebP']].map(([m, t]) => `<label><input type="checkbox" name="mt_${t}" value="${m}" ${v.allowedTypes.includes(m) ? 'checked' : ''}> ${t}</label>`).join(' ')}</fieldset><p class="hint">روی بارگذاری گالری محصول و رسانهٔ مدیر اعمال می‌شود.</p>`
      : `<label><input type="checkbox" name="commentsEnabled" ${v.commentsEnabled ? 'checked' : ''}> دریافت دیدگاه برای مقاله‌ها</label>${field('سقف دیدگاه هر کاربر در ساعت (۱ تا ۶۰)', 'maxPerHour', String(v.maxPerHour), 'text', null, 'required inputmode="numeric" dir="ltr"')}<p class="hint">دیدگاه‌ها همیشه پیش از نمایش، در صف تأیید می‌مانند.</p>`;
    host.innerHTML = sect({ general: 'تنظیمات همگانی', media: 'تنظیمات رسانه', discussion: 'تنظیمات گفت‌وگو' }[key], `<form data-lp-form="cfgset" data-key="${key}" data-version="${d.version}" novalidate>${body}${err()}${btn('ذخیره', 'type="submit"', 'primary')}</form>`);
  }
  async function permalinksPage() {
    mount(); loading(); const r = await api('GET', '/api/site/permalinks'); if (!r.ok) return fail(r); const c = r.data;
    host.innerHTML = sect('پیوندهای یکتا', `<p data-permalink-locked>${esc(c.reason)}</p><table class="table"><thead><tr><th scope="col">نوع</th><th scope="col">قالب</th></tr></thead><tbody>${Object.entries(c.paths).map(([k, x]) => `<tr><td>${esc({ product: 'محصول', seller: 'فروشنده', article: 'مقاله', page: 'صفحه' }[k] || k)}</td><td dir="ltr">${esc(x)}</td></tr>`).join('')}</tbody></table><p class="hint">${esc(c.slugRule)}</p>`);
  }
  async function readingPage() {
    mount(); host.innerHTML = sect('تنظیمات خواندن', '<p data-unbuilt>این بخش هنوز ساخته نشده است: صفحه‌بندی و فهرست مقاله‌ها بدون ریسک شکستن مصرف‌کنندگان فعلی قابل تغییر نیست؛ گزینهٔ نمایشیِ بی‌اثر عمداً اضافه نشد.</p>');
  }
  async function writingPage() {
    mount(); host.innerHTML = sect('تنظیمات نوشتن', '<p data-unbuilt>این بخش هنوز ساخته نشده است: وضعیت پیش‌فرض مقاله‌ها در سرور «پیش‌نویس» و ثابت است (ایمن‌ترین رفتار)؛ گزینهٔ بی‌اثر عمداً اضافه نشد.</p>');
  }
  async function modulesPage() {
    mount(); loading(); const r = await api('GET', '/api/admin/platform/overview'); if (!r.ok) return fail(r); const L = { active: 'فعال', sandbox: 'آزمایشی (sandbox)', open: 'باز', closed: 'بسته' };
    host.innerHTML = sect('وضعیت ماژول‌ها', `<p class="hint">فقط‌خواندنی؛ از وضعیت واقعی همین سامانه محاسبه می‌شود.</p><table class="table"><thead><tr><th scope="col">ماژول</th><th scope="col">وضعیت</th><th scope="col">توضیح</th></tr></thead><tbody>${r.data.modules.map((m) => `<tr data-module="${esc(m.key)}"><td>${esc(m.title)}</td><td>${esc(L[m.state] || m.state)}</td><td>${esc(m.detail)}</td></tr>`).join('')}</tbody></table>`);
  }
  async function seoIndexPage() {
    mount(); loading(); const r = await api('GET', '/api/admin/platform/overview'); if (!r.ok) return fail(r); const s = r.data.seo; const K = { product: 'محصول', seller: 'فروشنده', article: 'مقاله', page: 'صفحه' };
    host.innerHTML = sect('نمای کلی سئو', `<dl data-seo-overview><dt>ایندکس</dt><dd>${s.allowIndex ? (s.indexing === 'closed' ? 'بسته از پنل' : 'باز (طبق محیط)') : 'بسته (محیط آزمایشی/دمو)'}</dd><dt>نقشهٔ سایت</dt><dd>${s.sitemapOpen ? `باز؛ ${s.sitemapUrls} نشانی` : 'بسته'}</dd>${s.sitemapOpen ? Object.entries(s.sitemapKinds).map(([k, n]) => `<dt>${K[k]}</dt><dd>${n}</dd>`).join('') : ''}<dt>ریدایرکت‌ها</dt><dd>${s.redirects}</dd><dt>مسیرهای مسدود robots</dt><dd>${s.disallowPaths}</dd></dl><p><a href="/admin/seo/general">تنظیمات سئو</a> · <a href="/admin/seo/redirects">ریدایرکت‌ها</a> · <a href="/admin/seo/404">خطاهای ۴۰۴</a></p>`);
  }

  const ROUTES = { 'admin/seo/general': seoPage, 'admin/seo/appearance': seoPage, 'admin/seo/social': seoPage, 'admin/seo/robots': seoPage, 'admin/seo/sitemap': seoPage, 'admin/seo/bulk': bulkPage, 'admin/appearance/customize': appearancePage, 'panel/messages': messages, 'panel/import-export': importExport, 'admin/tools/import-export': importExport, 'panel/subscription': sellerSubscription, 'admin/subscriptions': adminSubscriptions, 'admin/settings/general': settingsPage, 'admin/settings/media': settingsPage, 'admin/settings/discussion': settingsPage, 'admin/settings/permalinks': permalinksPage, 'admin/settings/reading': readingPage, 'admin/settings/writing': writingPage, 'admin/modules': modulesPage, 'admin/seo': seoIndexPage };
  if (ROUTES[route]) ROUTES[route](); else if (route === 'panel/products/edit' || route === 'admin/products/edit') gallery();
})();

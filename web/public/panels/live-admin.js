/* پنل مدیر: مدیریت‌های «زنده» محتوا/سئو/رسانه/منو/کوپن/تنظیمات/آمادگی. همه از API ذخیره می‌شود؛ بدون localStorage و بدون پیام موفقیت ساختگی.
   بعد از app.js بارگذاری می‌شود و محتوای نمونهٔ کیت را در همین صفحه‌ها کنار می‌گذارد. صفحه‌های وصل‌نشده با برچسب و دکمهٔ غیرفعال (با دلیل) مشخص می‌شوند. */
(() => {
  'use strict';
  const PS = window.PanelServer, C = window.PANEL_CONFIG, PL = window.PanelLive;
  if (!PS || PS.demo || !PL || !PL.h) return;
  const SELLER = !!C.seller;
  if (SELLER) {
    /* فروشنده: فقط صفحهٔ «کوپن‌های من»؛ پیوند آن به منوی کناری افزوده می‌شود (صفحه‌های دیگر پنل فروشنده در live.js وصل‌اند) */
    const nav = document.querySelector('.sidebar-nav');
    if (nav && !nav.querySelector('a[href="/panel/coupons"]')) { const g = document.createElement('div'); g.className = 'nav-group'; const cur = C.route === 'panel/coupons'; g.innerHTML = `<a class="nav-main" href="/panel/coupons" title="کوپن‌ها"${cur ? ' aria-current="page"' : ''}><svg class="icon" aria-hidden="true"><use href="#i-wallet"></use></svg><span>کوپن‌های من</span></a>`; const m = nav.querySelector('a[href="/panel/messages"]')?.closest('.nav-group'); m ? m.before(g) : nav.append(g); }
    if (!['panel/coupons', 'panel/profile', 'panel/settings', 'panel/subscription'].includes(C.route)) return;
  }
  const { esc, api, toast, dialog, closeDialog, field, formVals, errText, key, setErr, pill, when, ico, toRial, fa } = PL.h;
  const btn = (label, attrs = '', cls = 'secondary sm') => `<button ${/\btype=/.test(attrs) ? '' : 'type="button" '}class="btn ${cls}" ${attrs}>${label}</button>`;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const main = $('main'); if (!main) return;
  const route = C.route; const q = new URLSearchParams(location.search);
  const CAT = { buying: 'راهنمای خرید', decor: 'چیدمان و دکوراسیون', materials: 'متریال و نگهداری', stories: 'قصه کارگاه‌ها', general: 'عمومی' };
  const ST = { draft: 'پیش‌نویس', scheduled: 'زمان‌بندی‌شده', published: 'منتشرشده', archived: 'بایگانی' };
  const stTone = (s) => (s === 'published' ? 'green' : s === 'scheduled' ? 'orange' : '');
  const tbl = (cols, rows, empty) => rows.length ? `<div class="table-wrap" style="overflow:auto" tabindex="0" role="region" aria-label="جدول داده‌ها"><table class="data-table"><thead><tr>${cols.map((c) => `<th scope="col">${c[0]}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td>${c[1](r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<div class="empty-state"><p>${empty}</p></div>`;
  const ltr = (x) => `<span dir="ltr">${esc(x)}</span>`;
  const err = (msg) => `<p class="field-error" data-form-error role="alert" ${msg ? '' : 'hidden'}>${esc(msg || '')}</p>`;
  const toLocal = (v) => { if (!v) return ''; const d = new Date(String(v).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(v)) ? '' : 'Z')); if (isNaN(d)) return ''; const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  const toIso = (v) => (v ? new Date(v).toISOString() : null);

  /* قالب صفحه: عنوان و مسیر نان‌ریز می‌ماند؛ بدنهٔ نمونهٔ کیت برداشته می‌شود */
  const heading = $('.page-heading', main);
  const host = document.createElement('div'); host.dataset.liveAdmin = route; host.setAttribute('aria-live', 'polite');
  const mount = (actionsHtml = '') => { let n = heading ? heading.nextElementSibling : null; while (n) { const x = n.nextElementSibling; n.remove(); n = x; } main.append(host); const a = $('.actions', heading || document); if (a) a.innerHTML = actionsHtml; };
  const loading = () => { host.innerHTML = '<p class="muted" role="status">در حال بارگذاری از سرور…</p>'; };
  const fail = (r) => { host.innerHTML = `<div class="alert error" role="alert">${esc(errText(r))}</div>`; };
  const sect = (title, body) => `<section class="card"><div class="card-head"><h2>${title}</h2></div><div class="card-body">${body}</div></section>`;

  /* ───── مقاله‌ها ───── */
  let authors = [], mediaList = [];
  async function loadRefs() { const [a, m] = await Promise.all([api('GET', '/api/admin/content/authors'), api('GET', '/api/admin/media')]); authors = a.ok ? a.data.authors : []; mediaList = m.ok ? m.data.media : []; }
  async function postsList() {
    mount('<a class="btn" href="/admin/posts/new">افزودن مقاله</a>'); loading();
    const r = await api('GET', '/api/admin/content/articles'); if (!r.ok) return fail(r);
    host.innerHTML = sect('مقاله‌ها', tbl([
      ['عنوان', (a) => `<a href="/admin/posts/edit?id=${a.id}">${esc(a.title)}</a><br><small class="muted">${ltr('/blog/' + a.slug)}</small>`],
      ['دسته', (a) => esc(CAT[a.category] || a.category)], ['نویسنده', (a) => esc(a.authorName || '—')],
      ['وضعیت', (a) => `<span class="pill ${stTone(a.status)}">${ST[a.status] || a.status}</span>${a.status === 'scheduled' ? `<br><small>${when(a.publishAt)}</small>` : ''}`],
      ['عملیات', (a) => `<a class="btn secondary sm" href="/admin/posts/edit?id=${a.id}">ویرایش</a> ` + (a.status === 'published' ? `<a class="btn secondary sm" href="/blog/${esc(a.slug)}" target="_blank" rel="noopener">مشاهده</a> ${btn('لغو انتشار', `data-la="unpub" data-id="${a.id}"`)}` : a.status !== 'scheduled' ? btn('انتشار', `data-la="pub" data-id="${a.id}"`) : '')],
    ], r.data.articles, 'هنوز مقاله‌ای ثبت نشده است.'));
  }
  async function quickStatus(id, status) {
    const r = await api('GET', '/api/admin/content/articles/' + id); if (!r.ok) return toast(errText(r));
    const a = r.data; const data = { slug: a.slug, title: a.title, excerpt: a.excerpt, body: a.body, authorId: a.authorId, category: a.category, status, publishAt: null, coverMediaId: a.coverMediaId, seoTitle: a.seoTitle, seoDescription: a.seoDescription, noindex: a.noindex, canonical: a.canonical };
    const u = await api('PUT', '/api/admin/content/articles/' + id, { expectedVersion: a.version, data }); if (!u.ok) return toast(errText(u)); toast(status === 'published' ? 'مقاله منتشر شد؛ مسیر عمومی فعال است.' : 'انتشار لغو شد؛ مسیر عمومی دیگر در دسترس نیست.'); postsList();
  }
  /* پیش‌نمایش امن: فقط متن escape‌شده؛ هیچ HTML خامی تزریق نمی‌شود */
  const mdSafe = (t) => String(t || '').split(/\n{2,}/).map((b) => { b = b.trim(); if (!b) return ''; if (b.startsWith('## ')) return `<h3>${esc(b.slice(3))}</h3>`; if (/^- /m.test(b)) return '<ul>' + b.split('\n').filter((l) => l.startsWith('- ')).map((l) => `<li>${esc(l.slice(2))}</li>`).join('') + '</ul>'; return `<p>${esc(b).replace(/\n/g, '<br>')}</p>`; }).join('');
  const blocksSafe = (bl) => (bl || []).map((b) => b.type === 'hero' ? `<h2>${esc(b.title)}</h2><p>${esc(b.subtitle || '')}</p>` : b.type === 'text' ? (b.heading ? `<h3>${esc(b.heading)}</h3>` : '') + mdSafe(b.body) : b.type === 'faq' ? '<dl>' + b.items.map((x) => `<dt>${esc(x.q)}</dt><dd>${esc(x.a)}</dd>`).join('') + '</dl>' : b.type === 'cta' ? `<p><strong>${esc(b.label)}</strong> — ${esc(b.text || '')}</p>` : b.type === 'products' ? `<p class="muted">فهرست محصول: ${esc((b.productSlugs || []).join('، '))}</p>` : `<p class="muted">[بلوک ${esc(b.type)}]</p>`).join('');
  async function previewDraft(kind, id) {
    const r = await api('GET', `/api/admin/content/${kind}/${encodeURIComponent(id)}/preview`); if (!r.ok) return toast(errText(r));
    const x = r.data; dialog('پیش‌نمایش پیش‌نویس (فقط برای مدیر؛ ایندکس نمی‌شود)', `<article data-preview><p><span class="pill ${x.status === 'published' ? 'success' : 'warning'}">${x.status === 'published' ? 'منتشرشده' : 'غیرمنتشر (' + esc(x.status) + ')'}</span></p><h2>${esc(x.title)}</h2>${x.excerpt ? `<p class="muted">${esc(x.excerpt)}</p>` : ''}${x.kind === 'article' ? mdSafe(x.body) : blocksSafe(x.blocks)}</article><div class="dialog-actions">${btn('بستن', 'data-close-dialog')}</div>`);
  }
  async function hist(kind, id) {
    const hostEl = document.querySelector(`[data-hist="${kind}"]`); if (!hostEl) return;
    const r = await api('GET', `/api/admin/content/${kind}/${encodeURIComponent(id)}/revisions`); if (!r.ok) { hostEl.innerHTML = `<div class="alert error" role="alert">${esc(errText(r))}</div>`; return; }
    hostEl.innerHTML = sect('تاریخچهٔ نسخه‌ها', r.data.revisions.length ? tbl([['نسخه', (x) => fa(x.version)], ['زمان', (x) => when(x.createdAt)], ['ثبت‌کننده', (x) => esc(x.by || '—')], ['وضعیت', (x) => esc(x.status)], ['<span class="sr-only">عملیات</span>', (x) => btn('بازگردانی به پیش‌نویس', `data-la="rrev" data-kind="${kind}" data-id="${id}" data-v="${x.version}"`)]], r.data.revisions) + '<p class="hint">بازگردانی، نسخهٔ جدیدی با وضعیت «پیش‌نویس» می‌سازد و هرگز مستقیم منتشر نمی‌کند.</p>' : '<p class="muted">هنوز نسخه‌ای ثبت نشده است.</p>');
  }
  async function postForm() {
    const id = route.endsWith('/edit') ? q.get('id') : null; mount(); loading(); await loadRefs();
    let a = { slug: '', title: '', excerpt: '', body: '', authorId: null, category: 'general', status: 'draft', publishAt: null, coverMediaId: null, seoTitle: '', seoDescription: '', noindex: false, canonical: null, version: 0 };
    if (id) { const r = await api('GET', '/api/admin/content/articles/' + encodeURIComponent(id)); if (!r.ok) return fail(r); a = r.data; }
    host.innerHTML = sect(id ? 'ویرایش مقاله' : 'مقالهٔ جدید', `<form data-la-form="article" data-id="${id || ''}" data-version="${a.version}" novalidate>
      ${field('عنوان', 'title', a.title, 'text', null, 'required minlength="2" maxlength="200"')}${field('نامک (حروف لاتین کوچک یا فارسی، عدد و خط تیره؛ مثل راهنمای-خرید-مبل)', 'slug', a.slug, 'text', null, 'required maxlength="100"')}
      ${field('خلاصه', 'excerpt', a.excerpt, 'textarea', null, 'maxlength="500"')}${field('متن (بند با خط خالی، «## » عنوان، «- » فهرست)', 'body', a.body, 'textarea', null, 'rows="14"')}
      ${field('دسته', 'category', a.category, 'select', Object.entries(CAT))}${field('نویسنده', 'authorId', a.authorId || '', 'select', [['', 'بدون نویسنده'], ...authors.map((x) => [x.id, x.name])])}
      ${field('تصویر شاخص', 'coverMediaId', a.coverMediaId || '', 'select', [['', 'بدون تصویر'], ...mediaList.map((m) => [m.id, (m.alt || m.originalName || m.id.slice(0, 8))])])}
      ${field('وضعیت', 'status', a.status, 'select', Object.entries(ST))}${field('زمان انتشار (برای وضعیت زمان‌بندی‌شده)', 'publishAt', toLocal(a.publishAt), 'datetime-local')}
      <h3>سئو</h3>${field('عنوان سئو', 'seoTitle', a.seoTitle, 'text', null, 'maxlength="160"')}${field('توضیح متا', 'seoDescription', a.seoDescription, 'textarea', null, 'maxlength="320"')}${field('کنونیکال (اختیاری)', 'canonical', a.canonical || '', 'text', null, 'dir="ltr"')}
      <label class="check"><input type="checkbox" name="noindex" ${a.noindex ? 'checked' : ''}> noindex (حذف از نقشهٔ سایت و موتورهای جست‌وجو)</label>
      ${err('')}<div class="row mt">${btn('ذخیره', 'type="submit"', 'primary')}<a class="btn secondary" href="/admin/posts">بازگشت</a>${(id ? btn('پیش‌نمایش پیش‌نویس', `type="button" data-la="prev" data-kind="articles" data-id="${id}"`) : '')}</div>
      <p class="hint">نسخه ${fa(a.version)}${id ? ' — ذخیرهٔ هم‌زمان توسط فرد دیگر با خطای تعارض نسخه رد می‌شود.' : ''} تغییر نامک یک ریدایرکت ۳۰۱ خودکار می‌سازد.</p></form>`) + (id ? '<div data-hist="articles" data-id="' + id + '"></div>' : '');
    if (id) hist('articles', id);
  }
  async function saveArticle(f) {
    const v = formVals(f); const data = { slug: v.slug.trim(), title: v.title, excerpt: v.excerpt, body: v.body, authorId: v.authorId || null, category: v.category, status: v.status, publishAt: v.status === 'scheduled' ? toIso(v.publishAt) : null, coverMediaId: v.coverMediaId || null, seoTitle: v.seoTitle, seoDescription: v.seoDescription, noindex: !!f.noindex.checked, canonical: v.canonical.trim() || null };
    const id = f.dataset.id; const r = id ? await api('PUT', '/api/admin/content/articles/' + id, { expectedVersion: Number(f.dataset.version), data }) : await api('POST', '/api/admin/content/articles', data);
    if (!r.ok) return setErr(f, errText(r)); toast('مقاله ذخیره شد.'); location.href = '/admin/posts/edit?id=' + (id || r.data.id);
  }

  /* ───── صفحه‌ها با بلوک ───── */
  let blocks = [];
  const BT = { hero: 'بنر', text: 'متن', image: 'تصویر', products: 'محصولات', cta: 'دکمهٔ فراخوان', faq: 'پرسش‌های متداول' };
  const mediaSel = (name, val) => `<select name="${name}">${[['', 'بدون تصویر'], ...mediaList.map((m) => [m.id, m.alt || m.originalName || m.id.slice(0, 8)])].map(([v, t]) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const inp = (n, v, ph = '', extra = '') => `<input name="${n}" value="${esc(v ?? '')}" placeholder="${esc(ph)}" aria-label="${esc(ph)}" ${extra}>`;
  const blockRow = (b, i) => {
    let body = '';
    if (b.type === 'hero') body = inp('title', b.title, 'عنوان') + inp('subtitle', b.subtitle, 'زیرعنوان') + mediaSel('mediaId', b.mediaId || '') + inp('ctaLabel', b.ctaLabel, 'متن دکمه') + inp('ctaHref', b.ctaHref, 'نشانی دکمه', 'dir="ltr"');
    if (b.type === 'text') body = inp('heading', b.heading, 'عنوان بخش') + `<textarea name="body" aria-label="متن" rows="5">${esc(b.body || '')}</textarea>`;
    if (b.type === 'image') body = mediaSel('mediaId', b.mediaId || '') + inp('alt', b.alt, 'متن جایگزین تصویر (alt)');
    if (b.type === 'products') body = inp('title', b.title, 'عنوان') + inp('productSlugs', (b.productSlugs || []).join(','), 'نامک محصولات با ویرگول', 'dir="ltr"');
    if (b.type === 'cta') body = inp('label', b.label, 'متن دکمه') + inp('href', b.href, 'نشانی', 'dir="ltr"') + inp('text', b.text, 'توضیح');
    if (b.type === 'faq') body = `<textarea name="items" aria-label="پرسش‌ها" rows="5" placeholder="هر خط: پرسش | پاسخ">${esc((b.items || []).map((x) => x.q + ' | ' + x.a).join('\n'))}</textarea>`;
    return `<fieldset class="card" data-block="${b.type}" style="padding:12px;margin-bottom:10px"><legend>${i + 1}. ${BT[b.type]}</legend><div class="stack">${body}</div><div class="row mt">${btn('بالا', `data-la="bup" data-i="${i}" ${i === 0 ? 'disabled' : ''}`)}${btn('پایین', `data-la="bdown" data-i="${i}" ${i === blocks.length - 1 ? 'disabled' : ''}`)}${btn('حذف', `data-la="bdel" data-i="${i}"`, 'danger sm')}</div></fieldset>`;
  };
  const readBlocks = () => $$('fieldset[data-block]', host).map((fs) => { const t = fs.dataset.block; const g = (n) => (fs.querySelector(`[name=${n}]`)?.value ?? '').trim(); const o = { type: t };
    if (t === 'hero') { o.title = g('title'); o.subtitle = g('subtitle'); o.mediaId = g('mediaId') || null; if (g('ctaLabel')) { o.ctaLabel = g('ctaLabel'); if (g('ctaHref')) o.ctaHref = g('ctaHref'); } }
    if (t === 'text') { o.heading = g('heading'); o.body = g('body'); }
    if (t === 'image') { o.mediaId = g('mediaId'); o.alt = g('alt'); }
    if (t === 'products') { o.title = g('title'); o.productSlugs = g('productSlugs').split(',').map((x) => x.trim()).filter(Boolean); }
    if (t === 'cta') { o.label = g('label'); o.href = g('href'); o.text = g('text'); }
    if (t === 'faq') o.items = g('items').split('\n').map((l) => l.split('|')).filter((p) => p.length >= 2 && p[0].trim() && p.slice(1).join('|').trim()).map((p) => ({ q: p[0].trim(), a: p.slice(1).join('|').trim() }));
    return o; });
  const drawBlocks = () => { $('[data-blocks]', host).innerHTML = blocks.map(blockRow).join('') || '<p class="muted">هنوز بلوکی اضافه نشده است.</p>'; };
  async function pagesList() {
    mount('<a class="btn" href="/admin/pages/new">افزودن صفحه</a>'); loading();
    const r = await api('GET', '/api/admin/content/pages'); if (!r.ok) return fail(r);
    host.innerHTML = sect('صفحه‌ها', tbl([['عنوان', (p) => `<a href="/admin/pages/edit?id=${p.id}">${esc(p.title)}</a><br><small>${ltr('/' + p.slug)}</small>`], ['وضعیت', (p) => `<span class="pill ${stTone(p.status)}">${ST[p.status] || p.status}</span>`], ['بلوک‌ها', (p) => fa(p.blocks.length)],
      ['عملیات', (p) => `<a class="btn secondary sm" href="/admin/pages/edit?id=${p.id}">ویرایش</a>` + (p.status === 'published' ? ` <a class="btn secondary sm" href="/${esc(p.slug)}" target="_blank" rel="noopener">مشاهده</a>` : '')]], r.data.pages, 'هنوز صفحه‌ای ثبت نشده است.'));
  }
  async function pageForm() {
    const id = route.endsWith('/edit') ? q.get('id') : null; mount(); loading(); await loadRefs();
    let p = { slug: '', title: '', blocks: [], status: 'draft', publishAt: null, seoTitle: '', seoDescription: '', noindex: false, version: 0 };
    if (id) { const r = await api('GET', '/api/admin/content/pages/' + encodeURIComponent(id)); if (!r.ok) return fail(r); p = r.data; }
    blocks = p.blocks;
    host.innerHTML = sect(id ? 'ویرایش صفحه' : 'صفحهٔ جدید', `<form data-la-form="page" data-id="${id || ''}" data-version="${p.version}" novalidate>
      ${field('عنوان', 'title', p.title, 'text', null, 'required minlength="2" maxlength="200"')}${field('نامک', 'slug', p.slug, 'text', null, 'required maxlength="100"')}
      ${field('وضعیت', 'status', p.status, 'select', Object.entries(ST))}${field('زمان انتشار (برای زمان‌بندی)', 'publishAt', toLocal(p.publishAt), 'datetime-local')}
      <h3>بلوک‌های صفحه</h3><div data-blocks></div><div class="row wrap">${Object.entries(BT).map(([t, l]) => btn('+ ' + l, `data-la="badd" data-t="${t}"`)).join('')}</div>
      <h3>سئو</h3>${field('عنوان سئو', 'seoTitle', p.seoTitle, 'text', null, 'maxlength="160"')}${field('توضیح متا', 'seoDescription', p.seoDescription, 'textarea', null, 'maxlength="320"')}<label class="check"><input type="checkbox" name="noindex" ${p.noindex ? 'checked' : ''}> noindex</label>
      ${err('')}<div class="row mt">${btn('ذخیره', 'type="submit"', 'primary')}<a class="btn secondary" href="/admin/pages">بازگشت</a>${id ? btn('پیش‌نمایش پیش‌نویس', `type="button" data-la="prev" data-kind="pages" data-id="${id}"`) : ''}</div><p class="hint">نسخه ${fa(p.version)}</p></form>`) + (id ? '<div data-hist="pages" data-id="' + id + '"></div>' : '');
    drawBlocks(); if (id) hist('pages', id);
  }
  async function savePage(f) {
    const v = formVals(f); const data = { slug: v.slug.trim(), title: v.title, blocks: readBlocks(), status: v.status, publishAt: v.status === 'scheduled' ? toIso(v.publishAt) : null, seoTitle: v.seoTitle, seoDescription: v.seoDescription, noindex: !!f.noindex.checked };
    if (data.blocks.some((b) => b.type === 'image' && !b.mediaId)) return setErr(f, 'برای بلوک تصویر، رسانه را انتخاب کن.');
    const id = f.dataset.id; const r = id ? await api('PUT', '/api/admin/content/pages/' + id, { expectedVersion: Number(f.dataset.version), data }) : await api('POST', '/api/admin/content/pages', data);
    if (!r.ok) return setErr(f, errText(r)); toast('صفحه ذخیره شد.'); location.href = '/admin/pages/edit?id=' + (id || r.data.id);
  }

  /* ───── نظرها و پیام‌های تماس ───── */
  async function comments() {
    mount(); loading(); const cs = q.get('cs') || '', ms = q.get('ms') || '';
    const [c, m] = await Promise.all([api('GET', '/api/admin/content/comments' + (cs ? '?status=' + cs : '')), api('GET', '/api/admin/contact-messages' + (ms ? '?status=' + ms : ''))]); if (!c.ok) return fail(c); if (!m.ok) return fail(m);
    const CS = { pending: 'در انتظار', approved: 'تأییدشده', rejected: 'ردشده' }, MS = { new: 'جدید', read: 'خوانده', answered: 'پاسخ‌داده', spam: 'هرزنامه' };
    const flt = (name, cur, map) => `<label>فیلتر وضعیت <select data-la-filter="${name}"><option value="">همه</option>${Object.entries(map).map(([k, t]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
    host.innerHTML = sect('دیدگاه‌های مقاله', flt('cs', cs, CS) + tbl([['نویسنده', (x) => esc(x.author_name)], ['متن', (x) => esc(x.body)], ['مقاله', (x) => ltr(x.article_slug)], ['وضعیت', (x) => `<span class="pill ${x.status === 'approved' ? 'green' : ''}">${CS[x.status] || x.status}</span>`],
      ['عملیات', (x) => (x.status !== 'approved' ? btn('تأیید', `data-la="cmod" data-id="${x.id}" data-s="approved"`) : '') + ' ' + (x.status !== 'rejected' ? btn('رد', `data-la="cmod" data-id="${x.id}" data-s="rejected"`) : '')]], c.data.comments, 'دیدگاهی وجود ندارد.'))
      + sect('پیام‌های تماس', flt('ms', ms, MS) + tbl([['فرستنده', (x) => esc(x.name) + (x.mobile ? `<br><small>${ltr(x.mobile)}</small>` : '')], ['موضوع و متن', (x) => `<strong>${esc(x.subject)}</strong><br>${esc(x.body)}`], ['وضعیت', (x) => MS[x.status] || x.status],
      ['عملیات', (x) => ['read', 'answered', 'spam'].filter((s) => s !== x.status).map((s) => btn(MS[s], `data-la="cmsg" data-id="${x.id}" data-s="${s}"`)).join(' ')]], m.data.messages, 'پیامی وجود ندارد.'));
  }

  /* ───── ریدایرکت و ۴۰۴ ───── */
  async function redirects() {
    mount(); loading(); const r = await api('GET', '/api/admin/seo/redirects'); if (!r.ok) return fail(r);
    host.innerHTML = sect('ریدایرکت جدید', `<form data-la-form="redirect" novalidate class="form-grid">${field('از مسیر', 'from', q.get('from') || '', 'text', null, 'required dir="ltr" placeholder="/old-path"')}${field('به (مسیر داخلی یا نشانی کامل)', 'to', '', 'text', null, 'required dir="ltr"')}${field('کد', 'status', '301', 'select', [['301', '۳۰۱ دائمی'], ['302', '۳۰۲ موقت'], ['307', '۳۰۷'], ['308', '۳۰۸']])}${err('')}<div>${btn('ثبت', 'type="submit"', 'primary')}</div></form><p class="hint">حلقه و زنجیرهٔ طولانی هنگام ثبت رد می‌شود و در اجرا حداکثر ۵ پرش دنبال می‌شود.</p>`)
      + sect('ریدایرکت‌ها', tbl([['از', (x) => ltr(x.from)], ['به', (x) => ltr(x.to)], ['کد', (x) => fa(x.status)], ['بازدید', (x) => fa(x.hits)], ['وضعیت', (x) => `<span class="pill ${x.active ? 'green' : ''}">${x.active ? 'فعال' : 'غیرفعال'}</span>`], ['عملیات', (x) => btn(x.active ? 'غیرفعال‌سازی' : 'فعال‌سازی', `data-la="ract" data-id="${x.id}" data-a="${x.active ? 0 : 1}"`)]], r.data.redirects, 'ریدایرکتی ثبت نشده است.'));
  }
  async function notFound() {
    mount(); loading(); const r = await api('GET', '/api/admin/seo/404'); if (!r.ok) return fail(r);
    host.innerHTML = sect('مانیتور ۴۰۴ (از بازدید واقعی)', tbl([['مسیر', (x) => ltr(x.path)], ['تعداد', (x) => fa(x.hits)], ['آخرین بار', (x) => when(x.last_seen)], ['وضعیت', (x) => (x.status === 'open' ? 'باز' : 'نادیده')],
      ['عملیات', (x) => `<a class="btn secondary sm" href="/admin/seo/redirects?from=${encodeURIComponent(x.path)}">ساخت ریدایرکت</a> ` + btn(x.status === 'open' ? 'نادیده‌گرفتن' : 'بازکردن', `data-la="n404" data-p="${esc(x.path)}" data-s="${x.status === 'open' ? 'ignored' : 'open'}"`)]], r.data.items, 'هنوز ۴۰۴ ثبت نشده است.'));
  }

  /* ───── رسانه ───── */
  async function media() {
    mount(); loading(); const r = await api('GET', '/api/admin/media'); if (!r.ok) return fail(r);
    host.innerHTML = sect('بارگذاری تصویر', `<form data-la-form="media" novalidate>${field('فایل (JPG/PNG/WebP، حداکثر ۲ مگابایت)', 'file', '', 'file', null, 'accept="image/jpeg,image/png,image/webp" required')}${field('متن جایگزین (alt)', 'alt', '', 'text', null, 'maxlength="200"')}${err('')}${btn('بارگذاری', 'type="submit"', 'primary')}</form>`)
      + sect('کتابخانهٔ رسانه', r.data.media.length ? `<div class="g3">${r.data.media.map((m) => `<figure class="card" style="padding:10px"><img src="${esc(m.url)}" alt="${esc(m.alt)}" style="width:100%;height:140px;object-fit:cover"><figcaption><small>${esc(m.originalName || '')}</small><form data-la-form="alt" data-id="${m.id}" class="row">${inp('alt', m.alt, 'متن جایگزین (alt)', 'maxlength="200"')}${btn('ذخیرهٔ alt', 'type="submit"')}</form></figcaption></figure>`).join('')}</div>` : '<p>هنوز تصویری بارگذاری نشده است.</p>');
  }
  const b64 = (file) => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.onerror = no; fr.readAsDataURL(file); });

  /* ───── منوها ───── */
  const LOCS = { header: 'سرصفحه', mega: 'مگامنو', mobile: 'موبایل', footer: 'پاورقی' };
  let menuVer = 0;
  const flat = (items, d = 0, o = []) => { for (const it of items || []) { o.push({ label: it.label, href: it.href, d }); flat(it.children, d + 1, o); } return o; };
  const unflat = (rows) => { const root = [], st = []; for (const r of rows) { const n = { label: r.label, href: r.href }; const d = Math.min(r.d, st.length); if (d === 0) root.push(n); else { const p = st[d - 1]; (p.children ||= []).push(n); } st.length = d; st.push(n); } return root; };
  async function menus() {
    mount(); loading(); const loc = q.get('loc') || 'header'; const r = await api('GET', '/api/content/menus/' + loc); if (!r.ok) return fail(r); menuVer = r.data.version;
    host.innerHTML = sect('ویرایش منو', `<p>${Object.entries(LOCS).map(([k, t]) => `<a class="btn ${k === loc ? '' : 'secondary'} sm" href="/admin/appearance/menus?loc=${k}">${t}</a>`).join(' ')}</p><form data-la-form="menu" data-loc="${loc}" novalidate><div data-menu-rows>${flat(r.data.items).map(menuRow).join('')}</div><div class="row mt">${btn('+ آیتم', 'data-la="madd"')}${btn('ذخیرهٔ منو', 'type="submit"', 'primary')}</div>${err('')}<p class="hint">سطح ۰ = آیتم اصلی؛ ۱ و ۲ = زیرمنو. نسخه ${fa(menuVer)}. منوی خالی یعنی سایت منوی پیش‌فرض طراحی را نشان می‌دهد.</p></form>`);
  }
  const menuRow = (m = { label: '', href: '', d: 0 }) => `<div class="row" data-menu-row>${inp('label', m.label, 'عنوان', 'maxlength="80"')}${inp('href', m.href, 'نشانی (/…)', 'dir="ltr"')}<select name="d" aria-label="سطح">${[0, 1, 2].map((d) => `<option value="${d}" ${d === m.d ? 'selected' : ''}>سطح ${fa(d)}</option>`).join('')}</select>${btn('حذف', 'data-la="mdel"', 'danger sm')}</div>`;

  /* ───── کوپن‌ها ───── */
  async function coupons() {
    mount(btn('کوپن جدید', 'data-la="cnew"', 'primary')); loading(); const r = await api('GET', '/api/panel/coupons'); if (!r.ok) return fail(r);
    const sellerName = (id) => ((PS.sellers || []).find((s) => s.id === id) || {}).name || '—';
    host.innerHTML = sect('کوپن‌ها (ارزیابی فقط در سرور)', tbl([['کد', (c) => ltr(c.code)], ['عنوان', (c) => esc(c.title)], ['نوع', (c) => (c.kind === 'percent' ? fa(Number(c.value) / 100) + '٪' : PL.money(c.value))], ['دامنه', (c) => (c.scope === 'platform' ? 'کل سایت' : esc(sellerName(c.sellerId)))], ['تأمین‌کننده', (c) => (c.fundedBy === 'platform' ? 'پلتفرم' : 'فروشنده')], ['استفاده', (c) => fa(c.used) + (c.usageLimit ? ' / ' + fa(c.usageLimit) : '')], ['بازه', (c) => (c.startsAt ? when(c.startsAt) : '—') + ' تا ' + (c.endsAt ? when(c.endsAt) : '—')],
      ['وضعیت', (c) => `<span class="pill ${c.active ? 'green' : ''}">${c.active ? 'فعال' : 'غیرفعال'}</span> ` + btn(c.active ? 'غیرفعال‌سازی' : 'فعال‌سازی', `data-la="cact" data-id="${c.id}" data-a="${c.active ? 0 : 1}"`)]], r.data.coupons, 'کوپنی ثبت نشده است.'));
  }
  const couponDialog = () => dialog('کوپن جدید', `<form data-la-form="coupon" novalidate>${field('کد (لاتین/عدد)', 'code', '', 'text', null, 'required dir="ltr" maxlength="30"')}${field('عنوان', 'title', '', 'text', null, 'required maxlength="120"')}${field('نوع', 'kind', 'percent', 'select', [['percent', 'درصدی'], ['fixed', 'مبلغ ثابت']])}${field('مقدار (درصد، یا تومان برای مبلغ ثابت)', 'value', '', 'text', null, 'required inputmode="decimal"')}${field('سقف تخفیف (تومان، اختیاری)', 'maxDiscount', '', 'text')}${field('حداقل سبد (تومان، اختیاری)', 'minSubtotal', '', 'text')}${SELLER ? '<p class="hint">این کوپن فقط برای فروشگاه خودت معتبر است و تخفیفش از سهم خودت کسر می‌شود.</p>' : field('دامنه', 'scope', 'platform', 'select', [['platform', 'کل سایت (از کمیسیون پلتفرم)'], ['seller', 'یک فروشنده']]) + field('فروشنده (برای دامنهٔ فروشنده)', 'sellerId', '', 'select', [['', '—'], ...PS.sellers.map((s) => [s.id, s.name])]) + field('تأمین‌کنندهٔ تخفیف', 'fundedBy', 'seller', 'select', [['seller', 'سهم فروشنده'], ['platform', 'کمیسیون پلتفرم']])}${field('سقف کل استفاده (اختیاری)', 'usageLimit', '', 'text')}${field('سقف هر کاربر', 'perUserLimit', '1', 'text')}${field('شروع', 'startsAt', '', 'datetime-local')}${field('پایان', 'endsAt', '', 'datetime-local')}${err('')}${btn('ثبت کوپن', 'type="submit"', 'primary')}</form>`);
  async function saveCoupon(f) {
    const v = formVals(f); const body = { code: v.code, title: v.title, kind: v.kind, scope: SELLER ? 'seller' : v.scope, perUserLimit: Number(v.perUserLimit || 1) };
    if (v.kind === 'percent') { const m = /^(\d{1,3})(?:[.٫](\d{1,2}))?$/.exec(v.value.trim().replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c))); if (!m) return setErr(f, 'درصد نامعتبر است.'); body.value = String(Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0') || 0)); }
    else { const r = toRial(v.value); if (!r) return setErr(f, 'مبلغ نامعتبر است.'); body.value = r; }
    for (const k of ['maxDiscount', 'minSubtotal']) if (v[k].trim()) { const r = toRial(v[k]); if (!r) return setErr(f, 'مبلغ نامعتبر است.'); body[k] = r; }
    if (SELLER) { body.fundedBy = 'seller'; const mine = (PS.sellers || []).find((x) => x.slug === PS.mySeller); if (mine) body.sellerId = mine.id; }
    else { if (v.scope === 'seller') { if (!v.sellerId) return setErr(f, 'فروشنده را انتخاب کن.'); body.sellerId = v.sellerId; } body.fundedBy = v.scope === 'platform' ? 'platform' : v.fundedBy; }
    if (v.usageLimit.trim()) body.usageLimit = Number(v.usageLimit); if (v.startsAt) body.startsAt = toIso(v.startsAt); if (v.endsAt) body.endsAt = toIso(v.endsAt);
    const r = await api('POST', '/api/panel/coupons', body); if (!r.ok) return setErr(f, errText(r)); closeDialog(); toast('کوپن ثبت شد.'); coupons();
  }

  /* ───── تنظیمات مالی/سیاستی (نسخه‌دار) ───── */
  const SET_ENUM = { deposit_overdue_action: [['manual_review', 'بازبینی دستی'], ['notify_only', 'فقط اطلاع‌رسانی']], installation_policy: [['not_offered', 'ارائه نمی‌شود'], ['inquiry_required', 'نیازمند استعلام'], ['fixed_price', 'مبلغ ثابت']], subscription_sales_enabled: [['off', 'خاموش'], ['on', 'روشن']] };
  async function settings() {
    const r = await api('GET', '/api/admin/settings'); const box = document.createElement('div'); box.dataset.liveAdmin = 'settings'; main.append(box);
    if (!r.ok) { box.innerHTML = `<div class="alert error" role="alert">${esc(errText(r))}</div>`; return; }
    const SL = { confirmed: 'تأییدشده', proposed: 'پیشنهادی', unset: 'تنظیم‌نشده' };
    box.innerHTML = sect('سیاست‌های مالی و عملیاتی (نسخه‌دار)', `<p class="hint">فقط مقدار «تأییدشده» اعمال می‌شود؛ مقدار پیشنهادی ذخیره می‌شود اما اثری ندارد. هر تغییر نسخهٔ جدید می‌سازد و فقط از زمان اعمال به بعد معتبر است. درصد کمیسیون و بیعانهٔ هر فروشنده از صفحهٔ همان فروشنده تنظیم می‌شود و تا تأیید صریح «پیشنهادی» می‌ماند.</p>`
      + r.data.settings.map((s) => { const fm = SET_ENUM[s.key] ? `<select name="value" aria-label="${esc(s.label)}">${SET_ENUM[s.key].map(([v, t]) => `<option value="${v}" ${((s.proposed || s.current || {}).value) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>` : `<input name="value" value="${esc((s.proposed || s.current || {}).value ?? '')}" ${s.key === 'installation_terms' ? 'maxlength="400"' : 'inputmode="numeric"'} aria-label="${esc(s.label)}">`;
        return `<form data-la-form="setting" data-key="${s.key}" data-version="${s.version}" class="card" style="padding:12px;margin-bottom:10px"><strong>${esc(s.label)}</strong> <span class="pill ${s.current ? 'green' : ''}">${s.current ? 'جاری: ' + esc(s.current.value) : 'جاری: تنظیم‌نشده'}</span>${s.proposed ? ` <span class="pill">پیشنهادی (بی‌اثر): ${esc(s.proposed.value)}</span>` : ''}${(s.scheduled || []).map((x) => ` <span class="pill blue">زمان‌بندی‌شده: ${esc(x.value)} از ${when(x.effectiveFrom)}</span>`).join('')} <small>نسخهٔ سر ${fa(s.version)}</small>${s.blocked ? `<p class="alert error" role="note">فعال‌سازی ممکن نیست: زیرساخت لازم هنوز ساخته نشده است (${esc((s.blocked.missing || []).join('، '))}).</p>` : ''}<div class="row wrap mt">${fm}<label>اعمال از <input type="datetime-local" name="effectiveFrom" value="${toLocal(s.effectiveFrom)}"></label>${btn('ذخیرهٔ پیشنهادی', 'type="submit" data-confirm="0"')}${btn('تأیید و اعمال', 'type="submit" data-confirm="1"', 'primary sm')}</div>${err('')}</form>`; }).join(''));
  }
  async function saveSetting(f, confirm) {
    const v = formVals(f); const body = { expectedVersion: Number(f.dataset.version), value: v.value, confirm }; if (v.effectiveFrom) body.effectiveFrom = toIso(v.effectiveFrom);
    const r = await api('PUT', '/api/admin/settings/' + f.dataset.key, body); if (!r.ok) return setErr(f, errText(r)); toast(confirm ? 'تأیید و ثبت شد.' : 'پیشنهاد ذخیره شد (اعمال نمی‌شود).'); $$('[data-live-admin="settings"]').forEach((x) => x.remove()); settings();
  }


  /* ───── طبقه‌بندی: دسته/زیردسته، برند، برچسب، ویژگی ───── */
  const TAXK = { categories: 'دسته و زیردسته', brands: 'برند', tags: 'برچسب', attributes: 'ویژگی' };
  const taxForm = (kind, it) => { const v = it || {}; const base = field('نامک (لاتین)', 'slug', v.slug || '', 'text', null, 'required dir="ltr" maxlength="60"') + field('عنوان', 'title', v.title || '', 'text', null, 'required maxlength="100"');
    const more = kind === 'categories' ? field('والد (خالی = دستهٔ اصلی)', 'parentSlug', v.parentSlug || '', 'text', null, 'dir="ltr" placeholder="نامک دستهٔ والد"') + field('وضعیت', 'status', v.status || 'active', 'select', [['active', 'فعال'], ['hidden', 'مخفی']])
      : kind === 'brands' ? field('وضعیت', 'status', v.status || 'active', 'select', [['active', 'فعال'], ['hidden', 'مخفی']]) : kind === 'attributes' ? field('قابل فیلتر', 'filterable', v.filterable === false ? '0' : '1', 'select', [['1', 'بله'], ['0', 'خیر']]) : '';
    return `<form data-la-form="tax" data-kind="${kind}" ${it ? `data-id="${it.id}"` : ''} novalidate class="form-grid">${base}${more}${err('')}<div>${btn(it ? 'ذخیرهٔ تغییر' : 'افزودن', 'type="submit"', 'primary sm')}</div></form>`; };
  async function taxPage(kinds) {
    mount(); loading(); const r = await api('GET', '/api/admin/catalog/taxonomy'); if (!r.ok) return fail(r);
    host.innerHTML = kinds.map((k) => sect(TAXK[k] + ' (' + fa(r.data[k].length) + ')', `<p class="hint">${k === 'categories' ? 'حداکثر دو سطح: دستهٔ اصلی و زیردسته. دستهٔ مخفی از فروشگاه عمومی بیرون می‌رود.' : k === 'attributes' ? 'مقدار هر ویژگی را در صفحهٔ ویرایش محصول وارد کن؛ ویژگی‌های «قابل فیلتر» در فیلتر فروشگاه می‌آیند.' : 'فقط موارد دارای محصول منتشرشده در فیلتر عمومی دیده می‌شوند.'}</p>` + taxForm(k, null)
      + tbl([['نامک', (c) => ltr(c.slug)], ['عنوان', (c) => esc(c.title)], ...(k === 'categories' ? [['والد', (c) => (c.parentSlug ? ltr(c.parentSlug) : '—')], ['وضعیت', (c) => (c.status === 'active' ? 'فعال' : 'مخفی')]] : k === 'brands' ? [['وضعیت', (c) => (c.status === 'active' ? 'فعال' : 'مخفی')]] : k === 'attributes' ? [['فیلتر', (c) => (c.filterable ? 'بله' : 'خیر')]] : []), ['محصول', (c) => fa(c.products)],
        ['<span class="sr-only">عملیات</span>', (c) => `<details><summary>ویرایش</summary>${taxForm(k, c)}</details> ` + btn('حذف', `data-la="taxdel" data-kind="${k}" data-id="${c.id}"`)]], r.data[k], 'موردی ثبت نشده است.'))).join('');
  }
  async function taxSubmit(f) {
    const kind = f.dataset.kind, v = formVals(f); const body = { slug: v.slug, title: v.title };
    if (kind === 'categories') { body.parentSlug = v.parentSlug ? v.parentSlug : null; body.status = v.status; } if (kind === 'brands') body.status = v.status; if (kind === 'attributes') body.filterable = v.filterable === '1';
    const r = f.dataset.id ? await api('PUT', `/api/admin/catalog/${kind}/${f.dataset.id}`, body) : await api('POST', `/api/admin/catalog/${kind}`, body);
    if (!r.ok) return setErr(f, errText(r)); toast('ذخیره شد.'); route === 'admin/products/categories' ? taxPage(['categories', 'brands']) : taxPage([kind === 'tags' ? 'tags' : 'attributes']);
  }
  /* تخصیص برند/برچسب/ویژگی به محصول (کارت افزوده در صفحهٔ ویرایش محصول مدیر) */
  async function productTax() {
    const slug = new URLSearchParams(location.search).get('id'); if (!slug) return; const [t, cur] = await Promise.all([api('GET', '/api/admin/catalog/taxonomy'), api('GET', `/api/admin/catalog/products/${encodeURIComponent(slug)}/taxonomy`)]); if (!t.ok || !cur.ok) return;
    const box = document.createElement('div'); box.dataset.liveAdmin = 'product-tax'; main.append(box); const c = cur.data;
    box.innerHTML = sect('برند، برچسب و ویژگی‌ها (فیلتر فروشگاه)', `<form data-la-form="ptax" data-slug="${esc(slug)}" novalidate>${field('برند', 'brand', c.brand || '', 'select', [['', '— بدون برند —'], ...t.data.brands.map((b) => [b.slug, b.title])])}<fieldset><legend>برچسب‌ها</legend>${t.data.tags.length ? t.data.tags.map((x) => `<label class="check"><input type="checkbox" name="tag" value="${esc(x.slug)}" ${c.tags.includes(x.slug) ? 'checked' : ''}> ${esc(x.title)}</label>`).join(' ') : '<small>برچسبی تعریف نشده است.</small>'}</fieldset>${t.data.attributes.map((a) => field(a.title, 'attr:' + a.slug, c.attributes[a.slug] || '', 'text', null, 'maxlength="100"')).join('')}${err('')}${btn('ذخیرهٔ طبقه‌بندی', 'type="submit"', 'primary')}</form>`);
  }
  async function ptaxSubmit(f) {
    const fd = new FormData(f); const attrs = {}; for (const [k, v] of fd.entries()) if (k.startsWith('attr:') && String(v).trim()) attrs[k.slice(5)] = String(v).trim();
    const r = await api('PUT', `/api/admin/catalog/products/${encodeURIComponent(f.dataset.slug)}/taxonomy`, { brand: fd.get('brand') || null, tags: fd.getAll('tag'), attributes: attrs }); if (!r.ok) return setErr(f, errText(r)); toast('طبقه‌بندی محصول ذخیره شد.');
  }

  /* ───── گزارش فروش (دادهٔ واقعی سفارش/پرداخت) ───── */
  async function reports() {
    mount(); loading(); const q = new URLSearchParams(location.search); const qs = new URLSearchParams(); if (q.get('from')) qs.set('from', q.get('from')); if (q.get('to')) qs.set('to', q.get('to'));
    const r = await api('GET', '/api/admin/reports/sales' + (qs.toString() ? '?' + qs : '')); if (!r.ok) return fail(r); const d = r.data, M = d.money;
    host.innerHTML = sect('بازهٔ گزارش', `<form data-la-form="rpt" class="row wrap" novalidate><label>از <input type="date" name="from" value="${esc(d.from)}"></label><label>تا <input type="date" name="to" value="${esc(d.to)}"></label>${btn('نمایش', 'type="submit"', 'primary sm')}${err('')}</form><p class="hint">زمان‌بندی بر پایهٔ ${esc(d.timezone)}. ${esc(d.note)}</p>`)
      + sect('خلاصه', `<div class="g3"><div class="card" style="padding:12px"><small>سفارش‌ها</small><strong data-rpt="orders"> ${fa(d.orders.total)}</strong><br><small>ثبت‌شده ${fa(d.orders.placed)} · لغو ${fa(d.orders.cancelled)} · پرداخت کامل ${fa(d.orders.paidFull)} · فقط بیعانه ${fa(d.orders.depositOnly)}</small></div><div class="card" style="padding:12px"><small>دریافتی (ریال)</small><strong data-rpt="paid"> ${PL.money(M.paid)}</strong><br><small>بازگشت وجه ${PL.money(M.refunded)} · خالص ${PL.money(M.net)}</small></div><div class="card" style="padding:12px"><small>کمیسیون پلتفرم (خالص)</small><strong data-rpt="commission"> ${PL.money(M.platformCommission)}</strong></div></div>`)
      + sect('به تفکیک فروشنده', tbl([['فروشنده', (x) => esc(x.name)], ['مرسوله', (x) => fa(x.groups)], ['دریافتی', (x) => PL.money(x.paid)], ['بازگشت', (x) => PL.money(x.refunded)], ['کمیسیون', (x) => PL.money(x.commission)]], d.sellers, 'در این بازه سفارشی نیست.'))
      + sect('پرفروش‌ترین محصولات (مرسولهٔ کاملاً پرداخت‌شده)', tbl([['محصول', (x) => esc(x.title)], ['تعداد', (x) => fa(x.qty)], ['فروش', (x) => PL.money(x.revenue)]], d.topProducts, 'فروش کامل‌شده‌ای نیست.'))
      + sect('روزانه', tbl([['روز', (x) => esc(x.date)], ['سفارش', (x) => fa(x.orders)], ['دریافتی', (x) => PL.money(x.paid)]], d.daily, 'داده‌ای نیست.'));
  }
  function rptSubmit(f) { const v = formVals(f); const u = new URL(location.href); u.searchParams.set('from', v.from); u.searchParams.set('to', v.to); history.replaceState(null, '', u); reports(); }

  /* ───── مانده‌های سررسیدشده (مهلت/تأخیر/تمدید) ───── */
  async function overdue() {
    const r = await api('GET', '/api/admin/orders/remaining-overdue'); const box = document.createElement('div'); box.dataset.liveAdmin = 'overdue'; main.append(box);
    if (!r.ok) { box.innerHTML = `<div class="alert error" role="alert">${esc(errText(r))}</div>`; return; }
    const ST = { grace: 'در مهلت تأخیر', overdue: 'سررسیدگذشته' }, os = r.data.orders;
    box.innerHTML = sect('پرداخت مانده: سررسید و تأخیر', `<p class="hint">بیعانه با تأخیر مانده ضبط نمی‌شود و سفارش خودکار لغو نمی‌شود؛ حالت «بازبینی دستی» سفارش را در این صف می‌گذارد و «فقط اطلاع‌رسانی» فقط رویداد ثبت می‌کند. تمدید دستی با دلیل ثبت و ممیزی می‌شود.</p>`
      + (os.length ? `<div class="table-wrap" tabindex="0" role="region" aria-label="مانده‌های سررسیدشده"><table><caption class="sr-only">مانده‌های سررسیدشده</caption><thead><tr><th>سفارش</th><th>مانده (ریال)</th><th>سررسید</th><th>پایان مهلت تأخیر</th><th>وضعیت</th><th>تمدید</th></tr></thead><tbody>${os.map((o) => `<tr><td>${esc(o.number)}</td><td class="num">${money(o.due)}</td><td>${when(o.dueAt)}</td><td>${when(o.graceUntil)}</td><td>${ST[o.state] || o.state}${o.needsReview ? ' · نیازمند بازبینی' : ''}</td><td><form data-la-form="extend" data-id="${o.id}" class="row wrap">${'<input name="days" type="number" min="1" max="365" required aria-label="روز تمدید" style="width:5em">'}<input name="reason" required minlength="5" maxlength="300" placeholder="دلیل" aria-label="دلیل تمدید">${btn('تمدید', 'type="submit"', 'sm')}${err('')}</form></td></tr>`).join('')}</tbody></table></div>` : '<p class="small">مانده‌ای در تأخیر نیست.</p>'));
  }
  async function extendSubmit(f) {
    const v = formVals(f); const r = await api('POST', '/api/admin/orders/' + f.dataset.id + '/extend-remaining', { days: Number(v.days), reason: v.reason });
    if (!r.ok) return setErr(f, errText(r)); toast('تمدید ثبت شد.'); $$('[data-live-admin="overdue"]').forEach((x) => x.remove()); overdue();
  }

  /* ───── آمادگی انتشار از وضعیت واقعی ───── */
  async function readiness() {
    mount(); loading(); const r = await api('GET', '/api/admin/readiness'); if (!r.ok) return fail(r);
    const STEPL = { configured: 'پیکربندی', connection: 'اتصال', readWrite: 'خواندن/نوشتن' }, STEPS = { ok: 'موفق', failed: 'ناموفق', not_run: 'آزموده نشده', unsupported: 'پشتیبانی‌نشده' };
    const T = { ok: ['آماده', 'green'], sandbox: ['sandbox (غیرواقعی)', 'orange'], blocked: ['مسدود', 'red'], unset: ['تنظیم‌نشده', 'orange'], info: ['اطلاعات', ''] };
    host.innerHTML = '<div class="notice info" role="note">این صفحه وضعیت را از سرور و محیط می‌خواند؛ تیک دستی وجود ندارد. «sandbox» یعنی هنوز هیچ سرویس واقعی (پرداخت/پیامک) وصل نیست.</div>' + sect('وضعیت اتصال‌ها و تنظیمات', tbl([['مورد', (c) => esc(c.label)], ['وضعیت', (c) => `<span class="pill ${T[c.status][1]}">${T[c.status][0]}</span>`], ['جزئیات', (c) => esc(c.detail)], ['مراحل جداگانه', (c) => c.steps ? Object.entries(c.steps).map(([k, v]) => `${STEPL[k]}: <strong>${STEPS[v.state] || esc(v.state)}</strong>`).join('<br>') + (c.testedAt ? `<br><small>آخرین آزمون: ${when(c.testedAt)}</small>` : '') : '—'], ['متغیر محیطی لازم', (c) => (c.env ? ltr(c.env) : '—')]], r.data.checks, '')) + `<p class="hint">زمان بررسی: ${when(r.data.generatedAt)}</p><p>${btn('اجرای آزمون ذخیره‌ساز (نوشتن و خواندن فایل آزمایشی)', 'data-la="stest"')}</p><p class="hint">Blob عمومی فضای خصوصی حساب نمی‌شود. آزمون یک فایل آزمایشی می‌نویسد، می‌خواند و پاک می‌کند.</p>`;
  }

  /* ───── رویدادها ───── */
  document.addEventListener('submit', async (e) => {
    const f = e.target; if (!(f instanceof HTMLFormElement) || !f.dataset.laForm) return; e.preventDefault(); e.stopImmediatePropagation(); setErr(f, '');
    const btnS = $$('button[type=submit]', f); btnS.forEach((b) => (b.disabled = true));
    try {
      const k = f.dataset.laForm;
      if (k === 'article') await saveArticle(f); else if (k === 'page') await savePage(f); else if (k === 'coupon') await saveCoupon(f);
      else if (k === 'setting') await saveSetting(f, e.submitter?.dataset.confirm === '1');
      else if (k === 'extend') await extendSubmit(f);
      else if (k === 'uact') await userAct(f, e.submitter?.dataset.op);
      else if (k === 'tax') await taxSubmit(f);
      else if (k === 'rpt') rptSubmit(f);
      else if (k === 'ptax') await ptaxSubmit(f);
      else if (['sprofile', 'slogo', 'saddr', 'slogoutall'].includes(k)) await sellerSubmit(k, f);
      else if (k === 'redirect') { const v = formVals(f); const r = await api('POST', '/api/admin/seo/redirects', { from: v.from.trim(), to: v.to.trim(), status: Number(v.status) }); if (!r.ok) setErr(f, errText(r)); else { toast('ریدایرکت ثبت شد.'); redirects(); } }
      else if (k === 'alt') { const r = await api('PUT', '/api/admin/media/' + f.dataset.id, { alt: formVals(f).alt }); toast(r.ok ? 'متن جایگزین ذخیره شد.' : errText(r)); }
      else if (k === 'media') { const file = f.file.files[0]; if (!file) return setErr(f, 'فایلی انتخاب نشده است.'); if (file.size > 2 * 1024 * 1024) return setErr(f, 'حجم تصویر باید حداکثر ۲ مگابایت باشد.'); const r = await api('POST', '/api/admin/media', { contentBase64: await b64(file), alt: formVals(f).alt, name: file.name }); if (!r.ok) setErr(f, errText(r)); else { toast('تصویر بارگذاری شد.'); media(); } }
      else if (k === 'menu') { const rows = $$('[data-menu-row]', f).map((r) => ({ label: r.querySelector('[name=label]').value.trim(), href: r.querySelector('[name=href]').value.trim(), d: Number(r.querySelector('[name=d]').value) })).filter((r) => r.label || r.href); const r = await api('PUT', '/api/admin/content/menus/' + f.dataset.loc, { expectedVersion: menuVer, items: unflat(rows) }); if (!r.ok) setErr(f, errText(r)); else { toast('منو ذخیره شد و در سایت اعمال می‌شود.'); menus(); } }
    } finally { btnS.forEach((b) => (b.disabled = false)); }
  }, true);
  document.addEventListener('change', (e) => { const s = e.target; if (s instanceof HTMLSelectElement && s.dataset.laFilter) { const u = new URL(location.href); if (s.value) u.searchParams.set(s.dataset.laFilter, s.value); else u.searchParams.delete(s.dataset.laFilter); location.href = u.toString(); } });
  document.addEventListener('click', async (e) => {
    const t = e.target instanceof Element ? e.target.closest('[data-la]') : null; if (!t) return; const d = t.dataset; e.preventDefault(); e.stopImmediatePropagation();
    if (d.la === 'pub') quickStatus(d.id, 'published'); else if (d.la === 'unpub') quickStatus(d.id, 'draft');
    else if (d.la === 'badd') { blocks = readBlocks(); blocks.push({ type: d.t, ...(d.t === 'products' ? { productSlugs: [] } : {}), ...(d.t === 'faq' ? { items: [] } : {}) }); drawBlocks(); }
    else if (d.la === 'bdel') { blocks = readBlocks(); blocks.splice(Number(d.i), 1); drawBlocks(); }
    else if (d.la === 'bup' || d.la === 'bdown') { blocks = readBlocks(); const i = Number(d.i), j = d.la === 'bup' ? i - 1 : i + 1; [blocks[i], blocks[j]] = [blocks[j], blocks[i]]; drawBlocks(); }
    else if (d.la === 'cmod') { const r = await api('POST', `/api/admin/content/comments/${d.id}/moderate`, { status: d.s }); toast(r.ok ? 'وضعیت دیدگاه ثبت شد.' : errText(r)); if (r.ok) comments(); }
    else if (d.la === 'cmsg') { const r = await api('POST', `/api/admin/contact-messages/${d.id}/handle`, { status: d.s }); toast(r.ok ? 'وضعیت پیام ثبت شد.' : errText(r)); if (r.ok) comments(); }
    else if (d.la === 'ract') { const r = await api('POST', `/api/admin/seo/redirects/${d.id}/active`, { active: d.a === '1' }); toast(r.ok ? 'ثبت شد.' : errText(r)); if (r.ok) redirects(); }
    else if (d.la === 'n404') { const r = await api('POST', '/api/admin/seo/404/status', { path: d.p, status: d.s }); toast(r.ok ? 'ثبت شد.' : errText(r)); if (r.ok) notFound(); }
    else if (d.la === 'stest') { t.disabled = true; const r = await api('POST', '/api/admin/readiness/storage-test'); toast(r.ok ? 'آزمون ذخیره‌ساز اجرا شد.' : errText(r)); readiness(); }
    else if (d.la === 'taxdel') { const r = await api('DELETE', `/api/admin/catalog/${d.kind}/${d.id}`); toast(r.ok ? 'حذف شد.' : errText(r)); if (r.ok) (route === 'admin/products/categories' ? taxPage(['categories', 'brands']) : taxPage([d.kind])); }
    else if (d.la === 'madd') { $('[data-menu-rows]').insertAdjacentHTML('beforeend', menuRow()); }
    else if (d.la === 'mdel') t.closest('[data-menu-row]').remove();
    else if (d.la === 'cnew') couponDialog();
    else if (d.la === 'prev') previewDraft(d.kind, d.id);
    else if (d.la === 'rrev') { const r = await api('POST', `/api/admin/content/${d.kind}/${d.id}/revisions/${d.v}/restore`); toast(r.ok ? 'به‌عنوان پیش‌نویس جدید بازگردانده شد.' : errText(r)); if (r.ok) location.reload(); }
    else if (d.la === 'cact') { const r = await api('POST', `/api/panel/coupons/${d.id}/active`, { active: d.a === '1' }); toast(r.ok ? 'ثبت شد.' : errText(r)); if (r.ok) coupons(); }
  }, true);

  /* ───── ممیزی، کاربران، مشتریان، سلامت (فقط‌خواندنی، از دادهٔ واقعی) ───── */
  const ROLE = { admin: 'مدیر', customer: 'مشتری' };
  async function auditPage() {
    mount(); loading(); const q2 = new URLSearchParams(location.search); const qs = new URLSearchParams(); for (const k of ['entity', 'action', 'beforeId']) if (q2.get(k)) qs.set(k, q2.get(k)); qs.set('limit', '50');
    const r = await api('GET', '/api/admin/audit?' + qs); if (!r.ok) return fail(r);
    const f = sect('فیلتر', `<form class="row wrap" method="get"><label>موجودیت <input name="entity" value="${esc(q2.get('entity') || '')}" dir="ltr"></label><label>کنش (پیشوند) <input name="action" value="${esc(q2.get('action') || '')}" dir="ltr"></label>${btn('اعمال', 'type="submit"', 'primary')}</form>`);
    const more = r.data.nextBeforeId ? `<p><a class="btn secondary" href="?${new URLSearchParams({ ...Object.fromEntries(qs), beforeId: r.data.nextBeforeId })}">قدیمی‌تر</a></p>` : '';
    host.innerHTML = f + sect('گزارش ممیزی (فقط‌افزودنی)', tbl([['زمان', (x) => when(x.at)], ['کنش', (x) => ltr(x.action)], ['موجودیت', (x) => ltr(x.entity) + (x.entityId ? ' ' + ltr(String(x.entityId).slice(0, 8)) : '')], ['عامل', (x) => esc(x.actorType) + (x.actorId ? ' ' + ltr(String(x.actorId).slice(0, 8)) : '')], ['شناسهٔ درخواست', (x) => ltr(x.requestId || '—')]], r.data.items, 'رکوردی نیست.') + more);
  }
  async function usersPage() {
    mount(); loading(); const r = await api('GET', '/api/admin/users'); if (!r.ok) return fail(r);
    host.innerHTML = sect('کاربران (شمارهٔ موبایل ماسک‌شده است)', tbl([['نام', (x) => esc(x.name)], ['موبایل', (x) => ltr(x.mobile)], ['نقش‌ها', (x) => esc(x.roles.map((k) => ROLE[k] || k).join('، ') || '—')], ['وضعیت', (x) => esc(x.status)], ['عضویت', (x) => when(x.createdAt)], ['آخرین ورود', (x) => (x.lastLoginAt ? when(x.lastLoginAt) : '—')], ['عملیات', (x) => `<form class="row wrap" data-la-form="uact" data-id="${esc(x.id)}"><input name="reason" required minlength="5" maxlength="300" placeholder="دلیل (حداقل ۵ نویسه)" aria-label="دلیل عملیات برای ${esc(x.name)}" style="min-width:12rem"><button type="submit" class="btn secondary sm" data-op="${x.status === 'blocked' ? 'unblock' : 'block'}">${x.status === 'blocked' ? 'فعال‌سازی' : 'مسدودسازی'}</button><button type="submit" class="btn secondary sm" data-op="${x.roles.includes('admin') ? 'revoke' : 'grant'}">${x.roles.includes('admin') ? 'لغو نقش مدیر' : 'اعطای نقش مدیر'}</button><span class="form-error" role="alert" data-form-error hidden></span></form>`]], r.data.users, 'کاربری نیست.') + '<p class="hint">تخصیص نقش و ویرایش کاربر از این صفحه انجام نمی‌شود؛ نقش «فروشنده» از عضویت فروشگاه می‌آید.</p>');
  }
  async function userAct(f, op) {
    const reason = f.reason.value.trim(); if (reason.length < 5) return setErr(f, 'دلیل حداقل ۵ نویسه باشد.');
    const body = op === 'block' || op === 'unblock' ? { status: op === 'block' ? 'blocked' : 'active', reason } : { action: op, reason };
    const r = await api('POST', `/api/admin/users/${encodeURIComponent(f.dataset.id)}/${op === 'block' || op === 'unblock' ? 'status' : 'role'}`, body);
    if (!r.ok) return setErr(f, errText(r)); toast('ثبت شد؛ در گزارش ممیزی با دلیل ذخیره شد.'); usersPage();
  }
  async function rolesPage() {
    mount(); loading(); const r = await api('GET', '/api/admin/roles'); if (!r.ok) return fail(r);
    host.innerHTML = sect('نقش‌ها و دسترسی‌ها (شمار واقعی)', tbl([['نقش', (x) => esc(x.title)], ['کاربران', (x) => fa(x.users)], ['دسترسی‌ها', (x) => esc(x.grants)], ['مدیریت', (x) => (x.assignable ? '<a href="/admin/users">اعطا/لغو از فهرست کاربران</a>' : 'از مسیر خودکار (عضویت فروشگاه / ثبت‌نام)')]], r.data.roles)) + '<p class="muted">اعطا و لغو نقش مدیر دلیل می‌خواهد، در ممیزی ثبت می‌شود و آخرین مدیر فعال یا حساب خودِ مدیر قابل تنزل/مسدودسازی نیست. مسدودسازی نشست‌های کاربر را فوراً باطل می‌کند.</p>';
  }
  async function customersPage() {
    mount(); loading(); const r = await api('GET', '/api/admin/customers'); if (!r.ok) return fail(r);
    host.innerHTML = sect('مشتریان', tbl([['نام', (x) => `<a href="/admin/customers/detail?id=${encodeURIComponent(x.id)}">${esc(x.name)}</a>`], ['موبایل', (x) => ltr(x.mobile)], ['سفارش‌ها', (x) => fa(x.orders)], ['پرداخت‌شدهٔ ناخالص', (x) => PL.money(x.paidGrossRial)], ['بازپرداخت', (x) => PL.money(x.refundedRial)], ['خالص دریافتی', (x) => PL.money(x.netReceivedRial)], ['وضعیت', (x) => esc(x.status)]], r.data.customers, 'مشتری‌ای نیست.'));
  }
  async function customerPage() {
    mount(); loading(); const id = q.get('id'); if (!id) { host.innerHTML = '<div class="alert error" role="alert">مشتری مشخص نشده است.</div>'; return; }
    const r = await api('GET', '/api/admin/customers/' + encodeURIComponent(id)); if (!r.ok) return fail(r); const c = r.data;
    host.innerHTML = sect('مشتری', `<dl class="stat-strip"><span>نام</span><strong>${esc(c.name)}</strong></dl><dl class="stat-strip"><span>موبایل</span><strong>${ltr(c.mobile)}</strong></dl><dl class="stat-strip"><span>عضویت</span><strong>${when(c.createdAt)}</strong></dl>`) + sect('سفارش‌ها', tbl([['شمارهٔ سفارش', (x) => `<a href="/admin/orders/detail?id=${encodeURIComponent(x.id)}">${fa(x.seq)}</a>`], ['وضعیت', (x) => esc(x.status)], ['پرداخت', (x) => esc(x.paymentStatus)], ['مبلغ سفارش', (x) => PL.money(x.totalRial)], ['پرداخت‌شده', (x) => PL.money(x.paidRial)], ['بازپرداخت', (x) => PL.money(x.refundedRial)], ['خالص دریافتی', (x) => PL.money(x.netReceivedRial)], ['زمان', (x) => when(x.createdAt)]], c.orders, 'سفارشی ثبت نشده است.'));
  }
  async function healthPage() {
    mount(); loading(); const [h, c] = await Promise.all([api('GET', '/api/admin/health'), api('GET', '/api/admin/readiness')]); if (!h.ok) return fail(h); const a = { ok: h.data.api.ok, data: h.data.api }, b = { ok: h.data.db.ok };
    const row = (n, ok, d) => `<tr><td>${esc(n)}</td><td><span class="pill ${ok ? 'success' : 'danger'}">${ok ? 'سالم' : 'مشکل'}</span></td><td>${esc(d || '')}</td></tr>`;
    host.innerHTML = sect('سلامت سامانه (زنده از سرور)', `<div class="table-wrap"><table class="data-table"><thead><tr><th>مورد</th><th>وضعیت</th><th>توضیح</th></tr></thead><tbody>${row('API', a.ok, 'محیط: ' + (a.data.env || ''))}${row('پایگاه‌داده', b.ok, b.ok ? 'پاسخ می‌دهد' : 'پاسخ نمی‌دهد')}</tbody></table></div>`) + sect('آمادگی انتشار', c.ok ? `<p>${esc(String((c.data.checks || []).filter((x) => x.status === 'ok').length))} از ${esc(String((c.data.checks || []).length))} مورد آماده است. <a href="/admin/readiness">جزئیات</a></p>` : `<p role="alert">${esc(errText(c))}</p>`);
  }

  /* ───── مسیریابی صفحه‌ها ───── */

  /* ───── پروفایل و تنظیمات فروشنده (مالک همان فروشگاه) ───── */
  const mySeller = () => (PS.sellers || []).find((x) => x.slug === PS.mySeller);
  const SRC = { custom: 'اختصاصی', custom_zero: 'اختصاصی (صفر)', default: 'پیش‌فرض سکو', default_missing: 'هنوز تعیین نشده', platform_exempt: 'معاف (فروشندهٔ سکو)', disabled: 'غیرفعال' };
  const SUBS = { none: 'بدون اشتراک', active: 'فعال', expired: 'منقضی', exempt: 'معاف', suspended: 'معلق' };
  const bp = (x) => (x === null || x === undefined ? 'تعیین نشده' : fa(x / 100) + '٪');
  const fromRial = (r) => (BigInt(r) % 10n === 0n ? String(BigInt(r) / 10n) : '');
  const tomanToRial = (v) => { const t = String(v).replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[,٬\s]/g, ''); return /^(0|[1-9]\d{0,15})$/.test(t) ? t + '0' : null; };
  async function sellerProfile() {
    mount(); loading(); const me = mySeller(); if (!me) { host.innerHTML = '<div class="alert error" role="alert">فروشندهٔ این حساب پیدا نشد.</div>'; return; }
    const r = await api('GET', `/api/seller/${me.id}/profile`); if (!r.ok) return fail(r); const s = r.data.seller;
    host.innerHTML = sect('مشخصات فروشگاه', `<form data-la-form="sprofile" data-sid="${esc(s.id)}" data-version="${esc(s.version)}" novalidate><div class="form-grid">${field('نام فروشگاه', 'name', s.name)}${field('شهر', 'city', s.city)}${field('هزینهٔ ارسال هر مرسوله (تومان؛ ۰ = رایگان)', 'shipping', fromRial(s.shippingRial), 'text', null, 'inputmode="numeric" dir="ltr"')}</div>${err('')}<button class="btn" type="submit">ذخیرهٔ مشخصات</button></form>`)
      + sect('لوگوی فروشگاه', `<form data-la-form="slogo" data-sid="${esc(s.id)}" novalidate><div class="row">${s.hasLogo ? `<img data-seller-logo src="/api/files/seller-logo/${encodeURIComponent(s.id)}?v=${esc(s.version)}" alt="لوگوی فعلی فروشگاه" width="96" height="96" style="object-fit:contain;border:1px solid var(--line,#ddd);border-radius:12px;background:#fff" onerror="this.hidden=true">` : '<span class="small muted" data-no-logo>هنوز لوگویی بارگذاری نشده است.</span>'}<div class="field"><label for="slogo-file">فایل لوگو (JPG یا PNG، حداکثر ۱ مگابایت)</label><input id="slogo-file" name="file" type="file" accept="image/png,image/jpeg"></div></div>${err('')}<button class="btn" type="submit">بارگذاری لوگو</button></form>`);
  }
  async function sellerSettings() {
    mount(); loading(); const me = mySeller(); if (!me) { host.innerHTML = '<div class="alert error" role="alert">فروشندهٔ این حساب پیدا نشد.</div>'; return; }
    const [p, a] = await Promise.all([api('GET', `/api/seller/${me.id}/profile`), api('GET', `/api/seller/${me.id}/addresses`)]); if (!p.ok) return fail(p);
    const s = p.data.seller, t = s.terms, ad = a.ok ? a.data.addresses : [];
    const row = (k, v) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`;
    const terms = `<div class="table-wrap"><table class="data-table" data-seller-terms><tbody>${row('کمیسیون مؤثر', `${bp(t.commission.bp)} · ${esc(SRC[t.commission.source] || t.commission.source)}`)}${row('بیعانه', t.deposit.enabled ? `${bp(t.deposit.bp)} · ${esc(SRC[t.deposit.source] || t.deposit.source)}` : 'غیرفعال')}${row('اشتراک', esc(SUBS[t.subscription] || t.subscription))}${row('تسویه', s.settlementEnabled ? 'فعال' : 'غیرفعال')}${row('وضعیت فروشگاه', esc(s.status))}</tbody></table></div><p class="small muted">این شرایط را مدیر سکو تعیین می‌کند و از این صفحه قابل تغییر نیست.</p>`;
    const KINDS = [['origin', 'نشانی مبدأ ارسال'], ['warehouse', 'نشانی انبار'], ['returns', 'نشانی مرجوعی']];
    const addrForm = ([k, label]) => { const c = ad.find((x) => x.kind === k) || {}; return `<form data-la-form="saddr" data-sid="${esc(s.id)}" data-kind="${k}" novalidate><h3 style="font-size:17px">${label}</h3><div class="form-grid">${field('استان', 'province', c.province || '')}${field('شهر', 'city', c.city || '')}${field('نشانی', 'address', c.address || '')}${field('کد پستی (۱۰ رقم)', 'postalCode', c.postalCode || '', 'text', null, 'inputmode="numeric" dir="ltr"')}</div>${err('')}<button class="btn secondary" type="submit">ذخیرهٔ ${label}</button></form>`; };
    host.innerHTML = sect('شرایط مالی و وضعیت (فقط‌خواندنی)', terms) + sect('نشانی‌ها', KINDS.map(addrForm).join('<div class="divider"></div>')) + sect('نشست‌ها', `<p class="small">با خروج از همهٔ دستگاه‌ها، همهٔ نشست‌های باز این حساب بسته می‌شود.</p><form data-la-form="slogoutall" novalidate>${err('')}<button class="btn secondary" type="submit">خروج از همهٔ دستگاه‌ها</button></form>`);
  }
  async function sellerSubscription() {
    mount(); loading(); const me = mySeller(); if (!me) { host.innerHTML = '<div class="alert error" role="alert">فروشندهٔ این حساب پیدا نشد.</div>'; return; }
    const p = await api('GET', `/api/seller/${me.id}/profile`); if (!p.ok) return fail(p); const t = p.data.seller.terms;
    host.innerHTML = '<div class="alert" role="status" data-subscription-sandbox>فروش و تمدید اشتراک در این نسخه غیرفعال است (زیرساخت طرح، صورتحساب دوره‌ای و لغو/تمدید هنوز ساخته نشده). هیچ پرداخت واقعی از این صفحه انجام نمی‌شود.</div>' + sect('وضعیت اشتراک شما (فقط‌خواندنی)', `<div class="table-wrap"><table class="data-table"><tbody><tr><th scope="row">وضعیت</th><td data-subscription-state>${esc(SUBS[t.subscription] || t.subscription)}</td></tr></tbody></table></div><p class="small muted">وضعیت اشتراک را مدیر سکو ثبت می‌کند. درصد و مبلغ اشتراک هنوز «پیشنهادی» است و تا تأیید مالک اعمال نمی‌شود.</p>`);
  }
  async function sellerSubmit(k, f) {
    const v = formVals(f), sid = f.dataset.sid;
    if (k === 'sprofile') { const ship = tomanToRial(v.shipping); if (!v.name.trim() || !v.city.trim()) return setErr(f, 'نام و شهر را وارد کن.'); if (ship === null) return setErr(f, 'هزینهٔ ارسال باید عدد صحیح (تومان) باشد.'); const r = await api('PATCH', `/api/seller/${sid}/profile`, { name: v.name.trim(), city: v.city.trim(), shippingRial: ship }); if (!r.ok) return setErr(f, errText(r)); toast('مشخصات فروشگاه ذخیره شد.'); }
    else if (k === 'slogo') { const file = f.file.files[0]; if (!file) return setErr(f, 'فایلی انتخاب نشده است.'); if (file.size > 1024 * 1024) return setErr(f, 'حجم لوگو باید حداکثر ۱ مگابایت باشد.'); const b64 = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = () => rej(new Error('read')); fr.readAsDataURL(file); }); const r = await api('POST', `/api/seller/${sid}/logo`, { contentBase64: b64 }); if (!r.ok) return setErr(f, errText(r)); toast('لوگو ذخیره شد.'); const im = $('[data-seller-logo]'); if (im) { im.hidden = false; im.src = r.data.logoUrl + '?v=' + Date.now(); } }
    else if (k === 'saddr') { if (!/^\d{10}$/.test(String(v.postalCode).trim()) && String(v.postalCode).trim()) return setErr(f, 'کد پستی باید ۱۰ رقم باشد.'); const body = { province: v.province.trim(), city: v.city.trim(), address: v.address.trim(), ...(String(v.postalCode).trim() ? { postalCode: String(v.postalCode).trim() } : {}) }; const r = await api('PUT', `/api/seller/${sid}/addresses/${f.dataset.kind}`, body); if (!r.ok) return setErr(f, errText(r)); toast('نشانی ذخیره شد.'); }
    else if (k === 'slogoutall') { const r = await api('POST', '/api/auth/logout-all', {}); if (!r.ok) return setErr(f, errText(r)); location.href = '/login'; }
  }
  const LIVE = { 'admin/posts': postsList, 'admin/posts/new': postForm, 'admin/posts/edit': postForm, 'admin/pages': pagesList, 'admin/pages/new': pageForm, 'admin/pages/edit': pageForm, 'admin/comments': comments, 'admin/seo/redirects': redirects, 'admin/seo/404': notFound, 'admin/media': media, 'admin/appearance/menus': menus, 'admin/coupons': coupons, 'panel/coupons': coupons, 'admin/readiness': readiness, 'admin/audit': auditPage, 'admin/users': usersPage, 'admin/users/roles': rolesPage, 'admin/customers': customersPage, 'admin/customers/detail': customerPage, 'admin/tools/health': healthPage, 'admin/reports': reports, 'admin/products/categories': () => taxPage(['categories', 'brands']), 'admin/products/tags': () => taxPage(['tags']), 'admin/products/attributes': () => taxPage(['attributes']), 'panel/profile': sellerProfile, 'panel/settings': sellerSettings, 'panel/subscription': sellerSubscription };
  /* صفحه‌هایی که بخش زنده‌شان بر صفحهٔ کیت افزوده می‌شود (نه جایگزین) یا از قبل در live.js وصل‌اند */
  const ADDON = { 'admin/settings': settings, 'admin/orders': overdue, 'admin/products/edit': productTax };
  const WIRED_ELSEWHERE = /^(admin|panel)$|^(admin|panel)\/orders(\/detail)?$|^admin\/finance\/|^panel\/(finance|settlements)|^(admin|panel)\/products(\/(new|edit))?$|^panel\/inventory$|^admin\/sellers(\/detail)?$/;
  $$('.tabs').forEach((t) => { if (!t.hasAttribute('tabindex')) t.tabIndex = 0; });
  if (LIVE[route]) LIVE[route]();
  else if (ADDON[route]) ADDON[route]();
  else if (!WIRED_ELSEWHERE.test(route)) {
    const n = document.createElement('div'); n.className = 'notice warning'; n.setAttribute('role', 'note'); n.dataset.unwired = '1';
    n.innerHTML = 'این صفحه هنوز به سرور وصل نیست: داده‌های نمایش‌داده‌شده نمونه‌اند، تغییرات ذخیره نمی‌شوند و دکمه‌های ثبت غیرفعال‌اند.';
    (heading || main.firstElementChild).after(n);
    $$('button, [data-entity-new], [data-bulk]', main).forEach((b) => { if (b.closest('dialog') || b.type === 'search' || b.closest('.table-top')) return; if (b.matches('button')) { b.disabled = true; b.title = 'این بخش هنوز به سرور وصل نیست'; } });
    $$('[data-entity-new]', main).forEach((b) => { b.disabled = true; b.title = 'این بخش هنوز به سرور وصل نیست'; });
  }
})();

/* پنل مدیر: مدیریت‌های «زنده» محتوا/سئو/رسانه/منو/کوپن/تنظیمات/آمادگی. همه از API ذخیره می‌شود؛ بدون localStorage و بدون پیام موفقیت ساختگی.
   بعد از app.js بارگذاری می‌شود و محتوای نمونهٔ کیت را در همین صفحه‌ها کنار می‌گذارد. صفحه‌های وصل‌نشده با برچسب و دکمهٔ غیرفعال (با دلیل) مشخص می‌شوند. */
(() => {
  'use strict';
  const PS = window.PanelServer, C = window.PANEL_CONFIG, PL = window.PanelLive;
  if (!PS || PS.demo || !PL || !PL.h || C.seller) return;
  const { esc, api, toast, dialog, closeDialog, field, formVals, errText, key, setErr, pill, when, ico, toRial, fa } = PL.h;
  const btn = (label, attrs = '', cls = 'secondary sm') => `<button ${/\btype=/.test(attrs) ? '' : 'type="button" '}class="btn ${cls}" ${attrs}>${label}</button>`;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const main = $('main'); if (!main) return;
  const route = C.route; const q = new URLSearchParams(location.search);
  const CAT = { buying: 'راهنمای خرید', decor: 'چیدمان و دکوراسیون', materials: 'متریال و نگهداری', stories: 'قصه کارگاه‌ها', general: 'عمومی' };
  const ST = { draft: 'پیش‌نویس', scheduled: 'زمان‌بندی‌شده', published: 'منتشرشده', archived: 'بایگانی' };
  const stTone = (s) => (s === 'published' ? 'green' : s === 'scheduled' ? 'orange' : '');
  const tbl = (cols, rows, empty) => rows.length ? `<div class="table-wrap" tabindex="0" role="region" aria-label="جدول داده‌ها"><table class="data-table"><thead><tr>${cols.map((c) => `<th scope="col">${c[0]}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td>${c[1](r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<div class="empty-state"><p>${empty}</p></div>`;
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
  async function postForm() {
    const id = route.endsWith('/edit') ? q.get('id') : null; mount(); loading(); await loadRefs();
    let a = { slug: '', title: '', excerpt: '', body: '', authorId: null, category: 'general', status: 'draft', publishAt: null, coverMediaId: null, seoTitle: '', seoDescription: '', noindex: false, canonical: null, version: 0 };
    if (id) { const r = await api('GET', '/api/admin/content/articles/' + encodeURIComponent(id)); if (!r.ok) return fail(r); a = r.data; }
    host.innerHTML = sect(id ? 'ویرایش مقاله' : 'مقالهٔ جدید', `<form data-la-form="article" data-id="${id || ''}" data-version="${a.version}" novalidate>
      ${field('عنوان', 'title', a.title, 'text', null, 'required minlength="2" maxlength="200"')}${field('نامک (فقط حروف کوچک لاتین، عدد و خط تیره)', 'slug', a.slug, 'text', null, 'required dir="ltr" pattern="[a-z0-9-]+" maxlength="120"')}
      ${field('خلاصه', 'excerpt', a.excerpt, 'textarea', null, 'maxlength="500"')}${field('متن (بند با خط خالی، «## » عنوان، «- » فهرست)', 'body', a.body, 'textarea', null, 'rows="14"')}
      ${field('دسته', 'category', a.category, 'select', Object.entries(CAT))}${field('نویسنده', 'authorId', a.authorId || '', 'select', [['', 'بدون نویسنده'], ...authors.map((x) => [x.id, x.name])])}
      ${field('تصویر شاخص', 'coverMediaId', a.coverMediaId || '', 'select', [['', 'بدون تصویر'], ...mediaList.map((m) => [m.id, (m.alt || m.originalName || m.id.slice(0, 8))])])}
      ${field('وضعیت', 'status', a.status, 'select', Object.entries(ST))}${field('زمان انتشار (برای وضعیت زمان‌بندی‌شده)', 'publishAt', toLocal(a.publishAt), 'datetime-local')}
      <h3>سئو</h3>${field('عنوان سئو', 'seoTitle', a.seoTitle, 'text', null, 'maxlength="160"')}${field('توضیح متا', 'seoDescription', a.seoDescription, 'textarea', null, 'maxlength="320"')}${field('کنونیکال (اختیاری)', 'canonical', a.canonical || '', 'text', null, 'dir="ltr"')}
      <label class="check"><input type="checkbox" name="noindex" ${a.noindex ? 'checked' : ''}> noindex (حذف از نقشهٔ سایت و موتورهای جست‌وجو)</label>
      ${err('')}<div class="row mt">${btn('ذخیره', 'type="submit"', 'primary')}<a class="btn secondary" href="/admin/posts">بازگشت</a>${btn('پیش‌نمایش پیش‌نویس', 'type="button" disabled title="پیش‌نمایش امن پیش‌نویس هنوز پیاده‌سازی نشده است"')}</div>
      <p class="hint">نسخه ${fa(a.version)}${id ? ' — ذخیرهٔ هم‌زمان توسط فرد دیگر با خطای تعارض نسخه رد می‌شود.' : ''} تغییر نامک یک ریدایرکت ۳۰۱ خودکار می‌سازد.</p></form>`);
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
      ${field('عنوان', 'title', p.title, 'text', null, 'required minlength="2" maxlength="200"')}${field('نامک', 'slug', p.slug, 'text', null, 'required dir="ltr" pattern="[a-z0-9-]+" maxlength="80"')}
      ${field('وضعیت', 'status', p.status, 'select', Object.entries(ST))}${field('زمان انتشار (برای زمان‌بندی)', 'publishAt', toLocal(p.publishAt), 'datetime-local')}
      <h3>بلوک‌های صفحه</h3><div data-blocks></div><div class="row wrap">${Object.entries(BT).map(([t, l]) => btn('+ ' + l, `data-la="badd" data-t="${t}"`)).join('')}</div>
      <h3>سئو</h3>${field('عنوان سئو', 'seoTitle', p.seoTitle, 'text', null, 'maxlength="160"')}${field('توضیح متا', 'seoDescription', p.seoDescription, 'textarea', null, 'maxlength="320"')}<label class="check"><input type="checkbox" name="noindex" ${p.noindex ? 'checked' : ''}> noindex</label>
      ${err('')}<div class="row mt">${btn('ذخیره', 'type="submit"', 'primary')}<a class="btn secondary" href="/admin/pages">بازگشت</a></div><p class="hint">نسخه ${fa(p.version)}</p></form>`);
    drawBlocks();
  }
  async function savePage(f) {
    const v = formVals(f); const data = { slug: v.slug.trim(), title: v.title, blocks: readBlocks(), status: v.status, publishAt: v.status === 'scheduled' ? toIso(v.publishAt) : null, seoTitle: v.seoTitle, seoDescription: v.seoDescription, noindex: !!f.noindex.checked };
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
    const sellerName = (id) => (PS.sellers.find((s) => s.id === id) || {}).name || '—';
    host.innerHTML = sect('کوپن‌ها (ارزیابی فقط در سرور)', tbl([['کد', (c) => ltr(c.code)], ['عنوان', (c) => esc(c.title)], ['نوع', (c) => (c.kind === 'percent' ? fa(Number(c.value) / 100) + '٪' : PL.money(c.value))], ['دامنه', (c) => (c.scope === 'platform' ? 'کل سایت' : esc(sellerName(c.sellerId)))], ['تأمین‌کننده', (c) => (c.fundedBy === 'platform' ? 'پلتفرم' : 'فروشنده')], ['استفاده', (c) => fa(c.used) + (c.usageLimit ? ' / ' + fa(c.usageLimit) : '')], ['بازه', (c) => (c.startsAt ? when(c.startsAt) : '—') + ' تا ' + (c.endsAt ? when(c.endsAt) : '—')],
      ['وضعیت', (c) => `<span class="pill ${c.active ? 'green' : ''}">${c.active ? 'فعال' : 'غیرفعال'}</span> ` + btn(c.active ? 'غیرفعال‌سازی' : 'فعال‌سازی', `data-la="cact" data-id="${c.id}" data-a="${c.active ? 0 : 1}"`)]], r.data.coupons, 'کوپنی ثبت نشده است.'));
  }
  const couponDialog = () => dialog('کوپن جدید', `<form data-la-form="coupon" novalidate>${field('کد (لاتین/عدد)', 'code', '', 'text', null, 'required dir="ltr" maxlength="30"')}${field('عنوان', 'title', '', 'text', null, 'required maxlength="120"')}${field('نوع', 'kind', 'percent', 'select', [['percent', 'درصدی'], ['fixed', 'مبلغ ثابت']])}${field('مقدار (درصد، یا تومان برای مبلغ ثابت)', 'value', '', 'text', null, 'required inputmode="decimal"')}${field('سقف تخفیف (تومان، اختیاری)', 'maxDiscount', '', 'text')}${field('حداقل سبد (تومان، اختیاری)', 'minSubtotal', '', 'text')}${field('دامنه', 'scope', 'platform', 'select', [['platform', 'کل سایت (از کمیسیون پلتفرم)'], ['seller', 'یک فروشنده']])}${field('فروشنده (برای دامنهٔ فروشنده)', 'sellerId', '', 'select', [['', '—'], ...PS.sellers.map((s) => [s.id, s.name])])}${field('تأمین‌کنندهٔ تخفیف', 'fundedBy', 'seller', 'select', [['seller', 'سهم فروشنده'], ['platform', 'کمیسیون پلتفرم']])}${field('سقف کل استفاده (اختیاری)', 'usageLimit', '', 'text')}${field('سقف هر کاربر', 'perUserLimit', '1', 'text')}${field('شروع', 'startsAt', '', 'datetime-local')}${field('پایان', 'endsAt', '', 'datetime-local')}${err('')}${btn('ثبت کوپن', 'type="submit"', 'primary')}</form>`);
  async function saveCoupon(f) {
    const v = formVals(f); const body = { code: v.code, title: v.title, kind: v.kind, scope: v.scope, perUserLimit: Number(v.perUserLimit || 1) };
    if (v.kind === 'percent') { const m = /^(\d{1,3})(?:[.٫](\d{1,2}))?$/.exec(v.value.trim().replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c))); if (!m) return setErr(f, 'درصد نامعتبر است.'); body.value = String(Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0') || 0)); }
    else { const r = toRial(v.value); if (!r) return setErr(f, 'مبلغ نامعتبر است.'); body.value = r; }
    for (const k of ['maxDiscount', 'minSubtotal']) if (v[k].trim()) { const r = toRial(v[k]); if (!r) return setErr(f, 'مبلغ نامعتبر است.'); body[k] = r; }
    if (v.scope === 'seller') { if (!v.sellerId) return setErr(f, 'فروشنده را انتخاب کن.'); body.sellerId = v.sellerId; } body.fundedBy = v.scope === 'platform' ? 'platform' : v.fundedBy;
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
      + r.data.settings.map((s) => { const fm = SET_ENUM[s.key] ? `<select name="value" aria-label="${esc(s.label)}">${SET_ENUM[s.key].map(([v, t]) => `<option value="${v}" ${s.value === v ? 'selected' : ''}>${t}</option>`).join('')}</select>` : `<input name="value" value="${esc(s.value ?? '')}" ${s.key === 'installation_terms' ? 'maxlength="400"' : 'inputmode="numeric"'} aria-label="${esc(s.label)}">`;
        return `<form data-la-form="setting" data-key="${s.key}" data-version="${s.version}" class="card" style="padding:12px;margin-bottom:10px"><strong>${esc(s.label)}</strong> <span class="pill ${s.status === 'confirmed' ? 'green' : ''}">${SL[s.status] || s.status}</span> <small>نسخه ${fa(s.version)}${s.effectiveFrom ? ' · از ' + when(s.effectiveFrom) : ''}</small><div class="row wrap mt">${fm}<label>اعمال از <input type="datetime-local" name="effectiveFrom" value="${toLocal(s.effectiveFrom)}"></label>${btn('ذخیرهٔ پیشنهادی', 'type="submit" data-confirm="0"')}${btn('تأیید و اعمال', 'type="submit" data-confirm="1"', 'primary sm')}</div>${err('')}</form>`; }).join(''));
  }
  async function saveSetting(f, confirm) {
    const v = formVals(f); const body = { expectedVersion: Number(f.dataset.version), value: v.value, confirm }; if (v.effectiveFrom) body.effectiveFrom = toIso(v.effectiveFrom);
    const r = await api('PUT', '/api/admin/settings/' + f.dataset.key, body); if (!r.ok) return setErr(f, errText(r)); toast(confirm ? 'تأیید و ثبت شد.' : 'پیشنهاد ذخیره شد (اعمال نمی‌شود).'); $$('[data-live-admin="settings"]').forEach((x) => x.remove()); settings();
  }

  /* ───── آمادگی انتشار از وضعیت واقعی ───── */
  async function readiness() {
    mount(); loading(); const r = await api('GET', '/api/admin/readiness'); if (!r.ok) return fail(r);
    const T = { ok: ['آماده', 'green'], sandbox: ['sandbox (غیرواقعی)', 'orange'], blocked: ['مسدود', 'red'], unset: ['تنظیم‌نشده', 'orange'], info: ['اطلاعات', ''] };
    host.innerHTML = '<div class="notice info" role="note">این صفحه وضعیت را از سرور و محیط می‌خواند؛ تیک دستی وجود ندارد. «sandbox» یعنی هنوز هیچ سرویس واقعی (پرداخت/پیامک) وصل نیست.</div>' + sect('وضعیت اتصال‌ها و تنظیمات', tbl([['مورد', (c) => esc(c.label)], ['وضعیت', (c) => `<span class="pill ${T[c.status][1]}">${T[c.status][0]}</span>`], ['جزئیات', (c) => esc(c.detail)], ['متغیر محیطی لازم', (c) => (c.env ? ltr(c.env) : '—')]], r.data.checks, '')) + `<p class="hint">زمان بررسی: ${when(r.data.generatedAt)}</p>`;
  }

  /* ───── رویدادها ───── */
  document.addEventListener('submit', async (e) => {
    const f = e.target; if (!(f instanceof HTMLFormElement) || !f.dataset.laForm) return; e.preventDefault(); e.stopImmediatePropagation(); setErr(f, '');
    const btnS = $$('button[type=submit]', f); btnS.forEach((b) => (b.disabled = true));
    try {
      const k = f.dataset.laForm;
      if (k === 'article') await saveArticle(f); else if (k === 'page') await savePage(f); else if (k === 'coupon') await saveCoupon(f);
      else if (k === 'setting') await saveSetting(f, e.submitter?.dataset.confirm === '1');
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
    else if (d.la === 'madd') { $('[data-menu-rows]').insertAdjacentHTML('beforeend', menuRow()); }
    else if (d.la === 'mdel') t.closest('[data-menu-row]').remove();
    else if (d.la === 'cnew') couponDialog();
    else if (d.la === 'cact') { const r = await api('POST', `/api/panel/coupons/${d.id}/active`, { active: d.a === '1' }); toast(r.ok ? 'ثبت شد.' : errText(r)); if (r.ok) coupons(); }
  }, true);

  /* ───── مسیریابی صفحه‌ها ───── */
  const LIVE = { 'admin/posts': postsList, 'admin/posts/new': postForm, 'admin/posts/edit': postForm, 'admin/pages': pagesList, 'admin/pages/new': pageForm, 'admin/pages/edit': pageForm, 'admin/comments': comments, 'admin/seo/redirects': redirects, 'admin/seo/404': notFound, 'admin/media': media, 'admin/appearance/menus': menus, 'admin/coupons': coupons, 'admin/readiness': readiness };
  /* صفحه‌هایی که بخش زنده‌شان بر صفحهٔ کیت افزوده می‌شود (نه جایگزین) یا از قبل در live.js وصل‌اند */
  const ADDON = { 'admin/settings': settings };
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

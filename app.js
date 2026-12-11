/* دفتر الشغل — نسخة الآيفون (PWA) — منطق التطبيق */
(function () {
  'use strict';

  const APP_VERSION = '2.1.0';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  /* ---------- helpers ---------- */
  const num = (v) => {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    const n = parseFloat(String(v == null ? '' : v).replace(/[^\d.\-]/g, ''));
    return isFinite(n) ? n : 0;
  };
  const money = (n) => {
    const v = Math.round((Number(n) || 0) * 100) / 100;
    return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  };
  const pad = (n) => String(n).padStart(2, '0');
  const todayISO = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const fmtDate = (iso) => { if (!iso) return '—'; const p = String(iso).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0].slice(2) : iso; };
  const fmtDateLong = (iso) => { if (!iso) return '—'; const p = String(iso).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; };
  const uid = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let toastTimer = null;
  function toast(msg) {
    const el = $('#toast'); el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
  }

  /* ---------- storage ---------- */
  const DB_NAME = 'daftar-shoghl', DB_VER = 2;
  let db = null;
  function openDB() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, DB_VER);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('records')) d.createObjectStore('records', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'k' });
        if (!d.objectStoreNames.contains('networks')) d.createObjectStore('networks', { keyPath: 'id' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  const store = (n, m) => db.transaction(n, m || 'readonly').objectStore(n);
  const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const dbAll = () => reqP(store('records').getAll());
  const dbNetworks = () => reqP(store('networks').getAll());
  const dbPutNet = (n) => reqP(store('networks', 'readwrite').put(n));
  const dbDelNet = (id) => reqP(store('networks', 'readwrite').delete(id));
  const dbPut = (rec) => reqP(store('records', 'readwrite').put(rec));
  const dbDel = (id) => reqP(store('records', 'readwrite').delete(id));
  async function metaGet(k) { const row = await reqP(store('meta').get(k)); return row ? row.v : undefined; }
  const metaSet = (k, v) => reqP(store('meta', 'readwrite').put({ k: k, v: v }));

  /* ---------- state ---------- */
  const DEFAULT_SHOP = { name: '', phone: '', address: '', seller: '', note: 'شكراً لتعاملكم معنا', color: '#1F4E3D' };
  let shop = Object.assign({}, DEFAULT_SHOP);
  let records = [];
  let networks = [];
  let netQuery = '';
  let editingId = null;
  let detailId = null;
  let invoiceId = null;
  let query = '';

  const recTotal = (r) => (r.items || []).reduce((s, it) => s + num(it.qty) * num(it.price), 0);
  const recDue = (r) => Math.max(0, Math.round((recTotal(r) - num(r.paid)) * 100) / 100);
  const isPaid = (r) => recDue(r) <= 0.004;
  const sorted = () => records.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const productOf = (r) => {
    const items = (r.items || []).filter((i) => i.desc);
    if (!items.length) return '—';
    return items.length > 1 ? items[0].desc + ' +' + (items.length - 1) : items[0].desc;
  };

  /* ---------- theme ---------- */
  function applyShopColor(color) {
    const c = color || DEFAULT_SHOP.color;
    document.documentElement.style.setProperty('--shop', c);
    $$('#swatches .sw').forEach((b) => b.classList.toggle('active', b.dataset.color === c));
  }

  /* ---------- navigation ---------- */
  const SCREENS = ['ledger', 'detail', 'form', 'invoice', 'settings', 'networks'];
  let current = 'ledger';
  function show(name) {
    if (SCREENS.indexOf(name) < 0) name = 'ledger';
    current = name;
    SCREENS.forEach((s) => { const el = $('#screen-' + s); if (el) el.hidden = s !== name; });
    if (name === 'ledger') renderLedger();
    if (name === 'settings') renderSettings();
    if (name === 'networks') renderNetworks();
    window.scrollTo(0, 0);
  }

  /* ---------- ledger ---------- */
  function renderLedger() {
    const q = query.trim().toLowerCase();
    const rows = sorted().filter((r) => {
      if (!q) return true;
      const hay = [r.customer, r.phone, r.note, fmtDate(r.date)].concat((r.items || []).map((i) => i.desc)).join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });

    const totalDue = records.reduce((s, r) => s + recDue(r), 0);
    const n = records.length;
    const countTxt = n === 1 ? 'عملية واحدة' : n === 2 ? 'عمليتين' : n + ' عمليات';
    $('#ledgerSub').textContent = countTxt + ' · إجمالي المتبقي ' + money(totalDue) + ' ج.م';

    const body = $('#ledgerBody');
    if (!rows.length) {
      body.innerHTML = '<tr class="empty-row"><td colspan="7">' + (records.length ? 'مفيش نتايج للبحث ده' : 'لسه مفيش عمليات — دوس «+ عملية جديدة»') + '</td></tr>';
    } else {
      body.innerHTML = rows.map((r, i) => {
        const total = recTotal(r), paid = num(r.paid), due = recDue(r);
        return '<tr data-id="' + esc(r.id) + '">' +
          '<td class="c-idx">' + (i + 1) + '</td>' +
          '<td class="c-name">' + esc(r.customer) + '</td>' +
          '<td>' + fmtDate(r.date) + '</td>' +
          '<td class="c-prod">' + esc(productOf(r)) + '</td>' +
          '<td class="num">' + money(total) + '<span>ج.م</span></td>' +
          '<td class="num paid">' + money(paid) + '<span>ج.م</span></td>' +
          '<td class="num ' + (due > 0 ? 'due' : '') + '">' + money(due) + '<span>ج.م</span></td>' +
          '</tr>';
      }).join('');
      $$('#ledgerBody tr[data-id]').forEach((tr) => tr.addEventListener('click', () => openDetail(tr.dataset.id)));
    }

    const t = rows.reduce((a, r) => { a.total += recTotal(r); a.paid += num(r.paid); a.due += recDue(r); return a; }, { total: 0, paid: 0, due: 0 });
    $('#ledgerFoot').innerHTML = '<tr>' +
      '<td colspan="4" class="lbl">المجموع</td>' +
      '<td class="num">' + money(t.total) + '<span>ج.م</span></td>' +
      '<td class="num">' + money(t.paid) + '<span>ج.م</span></td>' +
      '<td class="num">' + money(t.due) + '<span>ج.م</span></td>' +
      '</tr>';
  }

  /* ---------- detail ---------- */
  function openDetail(id) {
    const r = records.find((x) => x.id === id);
    if (!r) return;
    detailId = id;
    const total = recTotal(r), paid = num(r.paid), due = recDue(r);
    $('#detailSub').textContent = 'تاريخ العملية ' + fmtDate(r.date);
    $('#detailBody').innerHTML =
      '<div class="card due-card">' +
        '<div class="lbl">المتبقي</div>' +
        '<div class="val ' + (due > 0 ? 'red' : 'zero') + '">' + money(due) + '<span class="cur">ج.م</span></div>' +
        '<div class="two">' +
          '<div class="box"><span>المدفوع</span><strong>' + money(paid) + ' ج.م</strong></div>' +
          '<div class="box"><span>السعر</span><strong>' + money(total) + ' ج.م</strong></div>' +
        '</div>' +
      '</div>' +
      '<div class="card rows">' +
        '<div class="row"><span>الاسم</span><strong>' + esc(r.customer) + '</strong></div>' +
        '<div class="row"><span>التاريخ</span><strong>' + fmtDate(r.date) + '</strong></div>' +
        '<div class="row"><span>المنتج</span><strong>' + esc(productOf(r)) + '</strong></div>' +
        (r.phone ? '<div class="row"><span>التليفون</span><strong>' + esc(r.phone) + '</strong></div>' : '') +
        (r.note ? '<div class="row"><span>ملاحظات</span><strong>' + esc(r.note) + '</strong></div>' : '') +
      '</div>' +
      '<button class="btn big" type="button" id="btnPreviewInvoice">معاينة الفاتورة</button>' +
      '<button class="btn danger" type="button" id="btnDeleteRecord">مسح العملية</button>';
    $('#btnPreviewInvoice').addEventListener('click', () => openInvoice(r.id));
    $('#btnDeleteRecord').addEventListener('click', async () => {
      if (!confirm('هتمسح عملية «' + r.customer + '» نهائيًا. نكمل؟')) return;
      await dbDel(r.id);
      await reload();
      toast('تم مسح العملية');
      show('ledger');
    });
    show('detail');
  }

  /* ---------- form ---------- */
  function resetForm() {
    editingId = null;
    $('#formTitle').textContent = 'عملية جديدة';
    $('#formSub').textContent = 'سجّل بيانات العميل والبنود';
    $('#fName').value = ''; $('#fPhone').value = ''; $('#fDate').value = todayISO();
    $('#fDue').value = ''; $('#fPaid').value = ''; $('#fNote').value = '';
    $('#formError').hidden = true;
    $('#itemsWrap').innerHTML = '';
    addItemRow({ desc: '', qty: 1, price: '' });
    updateTotals();
  }
  function loadForm(r) {
    editingId = r.id;
    $('#formTitle').textContent = 'تعديل العملية';
    $('#formSub').textContent = 'تاريخ العملية ' + fmtDate(r.date);
    $('#fName').value = r.customer || '';
    $('#fPhone').value = r.phone || '';
    $('#fDate').value = r.date || todayISO();
    $('#fDue').value = r.due || '';
    $('#fPaid').value = r.paid != null ? r.paid : '';
    $('#fNote').value = r.note || '';
    $('#formError').hidden = true;
    $('#itemsWrap').innerHTML = '';
    (r.items && r.items.length ? r.items : [{ desc: '', qty: 1, price: '' }]).forEach(addItemRow);
    updateTotals();
    show('form');
  }
  function addItemRow(item) {
    const wrap = $('#itemsWrap');
    const div = document.createElement('div');
    div.className = 'item-row';
    div.innerHTML =
      '<div class="item-top">' +
        '<input type="text" class="it-desc" placeholder="البيان (مثال: تجديد اشتراك)" value="' + esc(item && item.desc) + '">' +
        '<button type="button" class="item-del" aria-label="حذف البند">×</button>' +
      '</div>' +
      '<div class="item-grid">' +
        '<label class="mini"><span>الكمية</span><input type="number" class="it-qty" inputmode="decimal" step="0.01" min="0" value="' + esc(item && item.qty != null ? item.qty : 1) + '"></label>' +
        '<label class="mini"><span>السعر</span><input type="number" class="it-price" inputmode="decimal" step="0.01" min="0" value="' + esc(item && item.price != null ? item.price : '') + '"></label>' +
        '<label class="mini"><span>الإجمالي</span><input type="text" class="it-sum" readonly tabindex="-1" value="0"></label>' +
      '</div>';
    wrap.appendChild(div);
    $('.item-del', div).addEventListener('click', () => {
      if ($$('.item-row', wrap).length === 1) {
        $('.it-desc', div).value = ''; $('.it-qty', div).value = '1'; $('.it-price', div).value = '';
      } else div.remove();
      updateTotals();
    });
    $$('input', div).forEach((inp) => { inp.addEventListener('input', updateTotals); inp.addEventListener('change', updateTotals); });
    updateTotals();
  }
  function readItems() {
    return $$('#itemsWrap .item-row').map((row) => ({
      desc: $('.it-desc', row).value.trim(),
      qty: num($('.it-qty', row).value),
      price: num($('.it-price', row).value)
    }));
  }
  function updateTotals() {
    let total = 0;
    $$('#itemsWrap .item-row').forEach((row) => {
      const s = Math.round(num($('.it-qty', row).value) * num($('.it-price', row).value) * 100) / 100;
      total += s;
      $('.it-sum', row).value = money(s);
    });
    const paid = num($('#fPaid').value);
    $('#sumTotal').textContent = money(total);
    $('#sumPaid').textContent = money(paid);
    $('#sumDue').textContent = money(Math.max(0, Math.round((total - paid) * 100) / 100));
  }
  async function saveForm(e) {
    if (e) e.preventDefault();
    const name = $('#fName').value.trim();
    const items = readItems().filter((it) => it.desc || it.price > 0);
    if (!name) { fail('اكتب اسم العميل الأول.'); $('#fName').focus(); return; }
    if (!items.length) { fail('ضيف بند واحد على الأقل.'); return; }
    if (items.every((it) => it.price <= 0)) { fail('اكتب سعر للبند.'); return; }
    const rec = {
      id: editingId || uid(), customer: name, phone: $('#fPhone').value.trim(),
      date: $('#fDate').value || todayISO(), due: $('#fDue').value || '',
      items: items, paid: num($('#fPaid').value), note: $('#fNote').value.trim(),
      createdAt: Date.now(), updatedAt: Date.now()
    };
    try {
      if (editingId) {
        const old = records.find((x) => x.id === editingId);
        if (old) { rec.num = old.num; rec.createdAt = old.createdAt || Date.now(); }
      } else {
        rec.num = (num(await metaGet('seq')) || 0) + 1;
        await metaSet('seq', rec.num);
      }
      await dbPut(rec);
      await reload();
      editingId = null;
      toast('تم الحفظ');
      const back = rec.id;
      if (current === 'invoice' || invoiceId) { openInvoice(back); } else { openDetail(back); }
    } catch (err) { fail('مشكلة في الحفظ: ' + (err && err.message ? err.message : err)); }
  }
  function fail(msg) { const el = $('#formError'); el.textContent = msg; el.hidden = false; }

  /* ---------- invoice ---------- */
  const INVOICE_ROWS = 17;
  function openInvoice(id) {
    const r = records.find((x) => x.id === id);
    if (!r) return;
    invoiceId = id;
    $('#invShopName').textContent = shop.name || 'دفتر الشغل';
    $('#invShopMeta').textContent = [shop.address, shop.phone].filter(Boolean).join('\n');
    $('#invNum').textContent = r.num || '1';
    $('#invDate').textContent = fmtDate(r.date);
    $('#invCustomer').textContent = r.customer || '';
    $('#invSeller').textContent = shop.seller || '';

    const items = (r.items || []).slice(0, INVOICE_ROWS);
    let rows = items.map((it, i) =>
      '<tr>' +
        '<td class="p-idx">' + (i + 1) + '</td>' +
        '<td class="p-desc">' + esc(it.desc || '') + '</td>' +
        '<td class="p-qty">' + money(it.qty) + '</td>' +
        '<td class="p-price">' + money(it.price) + '</td>' +
        '<td class="p-total">' + money(num(it.qty) * num(it.price)) + '</td>' +
      '</tr>').join('');
    for (let i = items.length; i < INVOICE_ROWS; i++) {
      rows += '<tr><td class="p-idx">' + (i + 1) + '</td><td class="p-desc"></td><td class="p-qty"></td><td class="p-price"></td><td class="p-total"></td></tr>';
    }
    $('#invItems').innerHTML = rows;
    $('#invTotal').textContent = money(recTotal(r)) + ' ج.م';
    $('#invPaid').textContent = money(r.paid) + ' ج.م';
    $('#invDue').textContent = money(recDue(r)) + ' ج.م';
    show('invoice');
  }

  function invoiceText(r) {
    const lines = [];
    lines.push('فاتورة رقم ' + (r.num || ''));
    lines.push((shop.name || 'دفتر الشغل') + (shop.phone ? ' — ' + shop.phone : ''));
    lines.push('التاريخ: ' + fmtDateLong(r.date));
    lines.push('الزبون: ' + r.customer);
    lines.push('');
    (r.items || []).forEach((it, i) => lines.push((i + 1) + ') ' + (it.desc || 'بند') + ' — ' + money(it.qty) + ' × ' + money(it.price) + ' = ' + money(num(it.qty) * num(it.price)) + ' ج.م'));
    lines.push('');
    lines.push('الإجمالي: ' + money(recTotal(r)) + ' ج.م');
    lines.push('المدفوع: ' + money(r.paid) + ' ج.م');
    lines.push('الباقي: ' + money(recDue(r)) + ' ج.م');
    return lines.join('\n');
  }
  async function shareInvoice() {
    const r = records.find((x) => x.id === invoiceId);
    if (!r) return;
    const text = invoiceText(r);
    if (navigator.share) {
      try { await navigator.share({ title: 'فاتورة ' + r.customer, text: text }); return; }
      catch (err) { if (err && err.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(text); toast('تم نسخ الفاتورة'); }
    catch (e) { toast('مش قادر أشارك من المتصفح ده'); }
  }

  /* ---------- settings ---------- */
  function renderSettings() {
    $('#sName').value = shop.name || '';
    $('#sPhone').value = shop.phone || '';
    $('#sAddress').value = shop.address || '';
    $('#sSeller').value = shop.seller || '';
    applyShopColor(shop.color);
    $('#appVersion').textContent = 'الإصدار ' + APP_VERSION;
  }
  async function saveShop(e) {
    if (e) e.preventDefault();
    shop.name = $('#sName').value.trim();
    shop.phone = $('#sPhone').value.trim();
    shop.address = $('#sAddress').value.trim();
    shop.seller = $('#sSeller').value.trim();
    await metaSet('shop', shop);
    applyShopColor(shop.color);
    toast('تم حفظ بيانات المحل');
    show('ledger');
  }

  function exportBackup() {
    const payload = { app: 'daftar-shoghl', version: 2, exportedAt: new Date().toISOString(), shop: shop, records: records };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'daftar-backup-' + todayISO() + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('تم تنزيل النسخة');
  }
  function importBackup(file) {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const data = JSON.parse(String(reader.result));
        if (!data || !Array.isArray(data.records)) throw new Error('الملف مش نسخة احتياطية');
        if (!confirm('هيتم استبدال البيانات الحالية بـ ' + data.records.length + ' عملية. نكمل؟')) return;
        const rw = db.transaction(['records', 'meta'], 'readwrite');
        const rs = rw.objectStore('records');
        rs.clear();
        data.records.forEach((r) => {
          if (!r || !r.id) return;
          rs.put({
            id: String(r.id), num: r.num, customer: String(r.customer || ''), phone: String(r.phone || ''),
            date: r.date || todayISO(), due: r.due || '',
            items: Array.isArray(r.items) ? r.items.map((i) => ({ desc: String(i.desc || ''), qty: num(i.qty), price: num(i.price) })) : [],
            paid: num(r.paid), note: String(r.note || ''), createdAt: num(r.createdAt) || Date.now(), updatedAt: Date.now()
          });
        });
        if (data.shop) rw.objectStore('meta').put({ k: 'shop', v: data.shop });
        rw.objectStore('meta').put({ k: 'seq', v: data.records.reduce((m, r) => Math.max(m, num(r.num)), 0) });
        await new Promise((res, rej) => { rw.oncomplete = res; rw.onerror = () => rej(rw.error); });
        await reload();
        if (data.shop) { shop = Object.assign({}, DEFAULT_SHOP, data.shop); applyShopColor(shop.color); }
        renderSettings(); renderLedger();
        toast('تم استيراد ' + data.records.length + ' عملية');
      } catch (err) { toast('الملف مش مقروء: ' + (err && err.message ? err.message : 'خطأ')); }
    };
    reader.readAsText(file);
  }
  async function wipeAll() {
    if (!confirm('هيتم مسح كل العمليات وبيانات المحل. متأكد؟')) return;
    if (!confirm('آخر تحذير: مفيش رجوع. نمسح؟')) return;
    const rw = db.transaction(['records', 'meta'], 'readwrite');
    rw.objectStore('records').clear(); rw.objectStore('meta').clear();
    await new Promise((res) => { rw.oncomplete = res; });
    records = []; shop = Object.assign({}, DEFAULT_SHOP);
    await reload(); renderSettings(); renderLedger();
    toast('تم المسح');
  }

  /* ---------- activation (نفس خوارزمية الأندرويد) ---------- */
  const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';   // Crockford base32
  const DEVICE_KEY = 'daftar-device-v1';
  const LS_SEED = 'daftar-device-seed';
  const LS_LICENSE = 'daftar-license';

  const norm = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const mod = () => (typeof window !== 'undefined' && window.DaftarActivation) ? window.DaftarActivation : null;
  // الحماية بتشتغل بس لما المفتاح يكون متحقن في activation.js (isReady)
  const licenseRequired = () => { const m = mod(); return !!(m && m.isReady && m.isReady()); };

  async function hmac8(message, key) {
    const enc = new TextEncoder();
    const ck = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', ck, enc.encode(message)));
    let out = '';
    for (let i = 0; i < 8; i++) out += ALPHABET[(sig[i] >> 3) & 0x1F];
    return out;
  }
  const groupCode = (c) => c.slice(0, 4) + '-' + c.slice(4);

  function getSeed() {
    let seed = '';
    try { seed = localStorage.getItem(LS_SEED) || ''; } catch (e) {}
    if (!seed) {
      seed = (crypto.randomUUID && crypto.randomUUID()) || (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2));
      try { localStorage.setItem(LS_SEED, seed); } catch (e) {}
    }
    return seed;
  }

  async function getDeviceCode() {
    const m = mod();
    if (m && m.deviceCode) return m.deviceCode(getSeed());
    const raw = await hmac8(norm(getSeed()), DEVICE_KEY);
    return 'DFT-' + groupCode(raw);
  }

  async function expectedActivation(deviceCode) {
    const m = mod();
    if (m && m.activationCode) return m.activationCode(deviceCode);
    return '';
  }

  function safeEqual(a, b) {
    if (a.length !== b.length) return false;
    let r = 0;
    for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return r === 0;
  }

  async function isActivated() {
    if (!licenseRequired()) return true;
    try {
      const l = JSON.parse(localStorage.getItem(LS_LICENSE) || 'null');
      if (!l || !l.code) return false;
      const dev = await getDeviceCode();
      return norm(l.device) === norm(dev) && norm(l.code).length === 8;
    } catch (e) { return false; }
  }

  async function tryActivate(input) {
    const dev = await getDeviceCode();
    const expected = await expectedActivation(dev);
    if (!expected) return { ok: false, reason: 'not_configured' };
    const clean = norm(input);
    if (!clean) return { ok: false, reason: 'empty' };
    if (clean.length !== 8) return { ok: false, reason: 'length' };
    const m = mod();
    const ok = (m && m.verify) ? m.verify(dev, clean) : safeEqual(clean, norm(expected));
    if (ok) {
      try { localStorage.setItem(LS_LICENSE, JSON.stringify({ code: groupCode(clean), device: dev, at: Date.now() })); } catch (e) {}
      return { ok: true };
    }
    return { ok: false, reason: 'wrong' };
  }

  async function showLock() {
    SCREENS.forEach((s) => { const el = $('#screen-' + s); if (el) el.hidden = true; });
    const lock = $('#screen-lock');
    lock.hidden = false;
    const dev = await getDeviceCode();
    $('#deviceCode').textContent = dev;
    const msg = 'كود الجهاز بتاع دفتر الشغل (آيفون): ' + dev;
    $('#lockWa').href = 'https://wa.me/' + (window.DAFTAR_ACTIVATION && window.DAFTAR_ACTIVATION.whatsapp ? window.DAFTAR_ACTIVATION.whatsapp : '201121721805') + '?text=' + encodeURIComponent(msg);
    $('#fActivation').value = '';
    $('#lockError').hidden = true;

    $('#btnCopyDevice').onclick = async () => {
      try { await navigator.clipboard.writeText(dev); toast('تم نسخ كود الجهاز'); }
      catch (e) { toast('انسخ الكود من فوق'); }
    };
    $('#btnActivate').onclick = async () => {
      const btn = $('#btnActivate');
      btn.disabled = true;
      const res = await tryActivate($('#fActivation').value);
      btn.disabled = false;
      if (res.ok) {
        toast('تم التفعيل');
        lock.hidden = true;
        show('ledger');
      } else {
        const el = $('#lockError');
        el.textContent = res.reason === 'empty' ? 'اكتب كود التفعيل الأول.'
          : res.reason === 'length' ? 'كود التفعيل ٨ حروف (زي XXXX-XXXX).'
          : 'الكود غلط. راجع الكود اللي وصلك واكتبه زي ما هو.';
        el.hidden = false;
      }
    };
    $('#fActivation').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnActivate').click(); });
  }

  /* ---------- networks ---------- */
  const netName = (n) => String(n && n.name ? n.name : '').trim();

  function networkOpsCount(n) {
    return records.filter((r) => r.networkId === n.id).length;
  }

  function renderNetworks() {
    const q = netQuery.trim().toLowerCase();
    const list = networks
      .slice()
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'))
      .filter((n) => !q || netName(n).toLowerCase().indexOf(q) >= 0);

    $('#networksSub').textContent = networks.length
      ? (networks.length === 1 ? 'شبكة واحدة' : networks.length === 2 ? 'شبكتين' : networks.length + ' شبكات')
      : 'لسه مفيش شبكات';

    const wrap = $('#networksList');
    if (!list.length) {
      wrap.innerHTML = '<div class="net-card" style="cursor:default"><div class="txt"><div class="nm">' +
        (networks.length ? 'مفيش نتايج للبحث ده' : 'ضيف أول شبكة من الخانة اللي فوق') +
        '</div><div class="sub">' + (networks.length ? '' : 'اكتب اسمها واضغط «تم»') + '</div></div></div>';
      return;
    }
    wrap.innerHTML = list.map((n) => {
      const ops = networkOpsCount(n);
      return '<div class="net-card" data-id="' + esc(n.id) + '">' +
        '<div class="ico">ش</div>' +
        '<div class="txt"><div class="nm">' + esc(netName(n)) + '</div>' +
        '<div class="sub">' + (ops ? ops + ' عملية' : 'مفيش عمليات') + '</div></div>' +
        '<button class="del" type="button" data-del="' + esc(n.id) + '">مسح</button>' +
        '</div>';
    }).join('');
    $$('#networksList .del').forEach((b) => b.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const n = networks.find((x) => x.id === b.dataset.del);
      if (!n) return;
      const ops = networkOpsCount(n);
      if (!confirm('تمسح شبكة «' + netName(n) + '»?' + (ops ? ' فيها ' + ops + ' عملية مش هتتمسح.' : ''))) return;
      await dbDelNet(n.id);
      await reload();
      renderNetworks();
      toast('تم مسح الشبكة');
    }));
  }

  async function addNetwork() {
    const input = $('#newNetworkName');
    const name = input.value.trim();
    if (!name) { input.focus(); return; }
    if (networks.some((n) => netName(n).toLowerCase() === name.toLowerCase())) {
      toast('الشبكة دي موجودة بالفعل');
      return;
    }
    const n = { id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name, createdAt: Date.now() };
    await dbPutNet(n);
    input.value = '';
    await reload();
    renderNetworks();
    toast('تمت إضافة الشبكة');
  }

  /* ---------- wire ---------- */
  function wire() {
    $('#btnNewTop').addEventListener('click', () => { resetForm(); show('form'); });
    $('#btnOpenSettings').addEventListener('click', () => show('settings'));
    $('#btnOpenNetworks').addEventListener('click', () => show('networks'));
    $('#btnNetSettings').addEventListener('click', () => show('settings'));
    $('#networkSearch').addEventListener('input', (e) => { netQuery = e.target.value; renderNetworks(); });
    $('#btnAddNetwork').addEventListener('click', addNetwork);
    $('#newNetworkName').addEventListener('keydown', (e) => { if (e.key === 'Enter') addNetwork(); });
    $('#btnCloseSettings').addEventListener('click', () => show('ledger'));
    $('#ledgerSearch').addEventListener('input', (e) => { query = e.target.value; renderLedger(); });
    $$('[data-back]').forEach((b) => b.addEventListener('click', () => show(b.dataset.back)));
    $('#btnFormBack').addEventListener('click', () => show(editingId ? 'detail' : 'ledger'));
    $('#btnFormSave').addEventListener('click', saveForm);
    $('#recordForm').addEventListener('submit', saveForm);
    $('#btnAddItem').addEventListener('click', () => addItemRow({ desc: '', qty: 1, price: '' }));
    $('#fPaid').addEventListener('input', updateTotals);
    $('#btnDetailEdit').addEventListener('click', () => {
      const r = records.find((x) => x.id === detailId);
      if (r) loadForm(r);
    });
    $('#shopForm').addEventListener('submit', saveShop);
    $$('#swatches .sw').forEach((b) => b.addEventListener('click', async () => {
      shop.color = b.dataset.color; applyShopColor(shop.color); await metaSet('shop', shop);
    }));
    $('#btnExport').addEventListener('click', exportBackup);
    $('#btnImport').addEventListener('click', () => $('#importFile').click());
    $('#importFile').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) importBackup(f);
      e.target.value = '';
    });
    $('#btnWipe').addEventListener('click', wipeAll);
    $('#btnPrint').addEventListener('click', () => window.print());
    $('#btnShare').addEventListener('click', shareInvoice);
    $('#btnEditInvoice').addEventListener('click', () => {
      const r = records.find((x) => x.id === invoiceId);
      if (r) loadForm(r);
    });
    $('#btnNewInvoice').addEventListener('click', () => { resetForm(); show('form'); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && current !== 'ledger') show('ledger');
    });
  }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    const doReg = () => navigator.serviceWorker.register('./sw.js').catch(() => {});
    if (document.readyState === 'complete') doReg();
    else window.addEventListener('load', doReg, { once: true });
  }

  async function reload() {
    records = await dbAll();
    try { networks = await dbNetworks(); } catch (e) { networks = []; }
    const s = await metaGet('shop');
    if (s) shop = Object.assign({}, DEFAULT_SHOP, s);
    applyShopColor(shop.color);
  }

  async function boot() {
    try {
      db = await openDB();
      await reload();
    } catch (err) {
      document.body.insertAdjacentHTML('afterbegin',
        '<div style="padding:16px;background:#FDECEC;color:#C62828;font-weight:800">مشكلة في قاعدة البيانات: ' + esc(err && err.message) + '</div>');
    }
    wire();
    resetForm();
    if (licenseRequired() && !(await isActivated())) await showLock();
    else show('ledger');
    registerSW();
    setTimeout(() => {
      const sp = $('#splash');
      if (sp) sp.classList.add('hide');
      setTimeout(() => sp && sp.remove(), 500);
    }, 500);
  }

  document.addEventListener('DOMContentLoaded', boot);
})();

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
  function waNumber(phone) {
    let d = String(phone || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.indexOf('00') === 0) d = d.slice(2);
    if (d.charAt(0) === '0') d = '20' + d.slice(1);
    return d;
  }
  const uid = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let toastTimer = null;
  function toast(msg) {
    const el = $('#toast'); el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
  }

  /* ---------- storage ---------- */
  const DB_NAME = 'daftar-shoghl', DB_VER = 3;
  let db = null;
  function openDB() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, DB_VER);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('records')) d.createObjectStore('records', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'k' });
        if (!d.objectStoreNames.contains('networks')) d.createObjectStore('networks', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('net_clients')) d.createObjectStore('net_clients', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('net_items')) d.createObjectStore('net_items', { keyPath: 'id' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  const store = (n, m) => db.transaction(n, m || 'readonly').objectStore(n);
  const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const dbAll = () => reqP(store('records').getAll());
  const dbNetworks = () => reqP(store('networks').getAll());
  const dbClients = () => reqP(store('net_clients').getAll());
  const dbItems = () => reqP(store('net_items').getAll());
  const dbPutClient = (c) => reqP(store('net_clients', 'readwrite').put(c));
  const dbPutItem = (i) => reqP(store('net_items', 'readwrite').put(i));
  const dbDelClient = (id) => reqP(store('net_clients', 'readwrite').delete(id));
  const dbDelItem = (id) => reqP(store('net_items', 'readwrite').delete(id));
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
  let clients = [];
  let items = [];
  let netQuery = '';
  let clientQuery = '';
  let clientTab = 'table';
  let currentNetworkId = null;
  let currentClientId = null;
  let currentItemId = null;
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
  const SCREENS = ['ledger', 'detail', 'form', 'invoice', 'settings', 'networks', 'network', 'client', 'item'];
  let current = 'ledger';
  function show(name) {
    if (SCREENS.indexOf(name) < 0) name = 'ledger';
    current = name;
    SCREENS.forEach((s) => { const el = $('#screen-' + s); if (el) el.hidden = s !== name; });
    if (name === 'ledger') renderLedger();
    if (name === 'settings') renderSettings();
    if (name === 'networks') renderNetworks();
    if (name === 'network') renderNetwork();
    if (name === 'client') renderClient();
    if (name === 'item') renderItem();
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
        afterAuth();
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

  /* ---------- الشبكات: شبكة ← عميل ← عنصر ---------- */
  const netName = (n) => String((n && n.name) || '').trim() || 'بدون اسم';
  const clientsOf = (netId) => clients.filter((c) => c.networkId === netId);
  const itemsOf = (clientId) => items.filter((i) => i.clientId === clientId);
  const netItems = (netId) => items.filter((i) => i.networkId === netId);
  const sumBy = (arr, k) => arr.reduce((s, x) => s + num(x[k]), 0);
  const fmtMoney = (n) => money(n) + ' ج.م';
  const daysBetween = (from, to) => Math.round((new Date(to + 'T00:00:00') - new Date(from + 'T00:00:00')) / 86400000);
  const isExpired = (d) => !!d && d < todayISO();

  function clientTotals(c) {
    const its = itemsOf(c.id);
    const total = sumBy(its, 'price');
    const paid = sumBy(its, 'paid');
    const agreed = num(c.agreedPrice);
    const remaining = agreed > 0 ? Math.max(0, agreed - paid) : Math.max(0, total - paid);
    const expired = its.filter((i) => isExpired(i.endDate));
    return {
      items: its, total: total, paid: paid, agreed: agreed,
      remaining: remaining, collected: paid,
      expiredCount: expired.length,
      expiredTotal: sumBy(expired, 'price'),
      activeTotal: sumBy(its.filter((i) => !isExpired(i.endDate)), 'price')
    };
  }

  /* ----- list of networks ----- */
  function renderNetworks() {
    const q = netQuery.trim().toLowerCase();
    const list = networks.slice()
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'))
      .filter((n) => {
        if (!q) return true;
        if (netName(n).toLowerCase().indexOf(q) >= 0) return true;
        return clientsOf(n.id).some((c) => (c.name || '').toLowerCase().indexOf(q) >= 0);
      });

    $('#networksSub').textContent = networks.length
      ? (networks.length === 1 ? 'شبكة واحدة' : networks.length === 2 ? 'شبكتين' : networks.length + ' شبكات')
      : 'لسه مفيش شبكات';

    const wrap = $('#networksList');
    if (!list.length) {
      wrap.innerHTML = '<div class="net-card" style="cursor:default"><div class="txt"><div class="nm">' +
        (networks.length ? 'مفيش شبكة فيها الكلمة دي' : 'لسه مفيش شبكات') +
        '</div><div class="sub">' + (networks.length ? 'جرّب كلمة تانية' : 'ضيف أول شبكة من الخانة اللي فوق') + '</div></div></div>';
      return;
    }
    wrap.innerHTML = list.map((n) => {
      const cs = clientsOf(n.id);
      const its = netItems(n.id);
      const priced = cs.filter((c) => num(c.agreedPrice) > 0);
      const totalPrices = priced.length ? sumBy(priced, 'agreedPrice') : null;
      return '<div class="net-card" data-id="' + esc(n.id) + '">' +
        '<div class="ico">ش</div>' +
        '<div class="txt">' +
          '<div class="nm">' + esc(netName(n)) + '</div>' +
          '<div class="sub">' + cs.length + ' عميل · ' + its.length + ' عنصر</div>' +
          '<div class="sub">إجمالي الأسعار: ' + (totalPrices === null ? '—' : fmtMoney(totalPrices)) + '</div>' +
        '</div>' +
        '<div class="card-btns">' +
          '<button class="mini-btn" type="button" data-edit="' + esc(n.id) + '">تعديل</button>' +
          '<button class="mini-btn danger" type="button" data-del="' + esc(n.id) + '">مسح</button>' +
        '</div>' +
      '</div>';
    }).join('');

    $$('#networksList .net-card[data-id]').forEach((el) => el.addEventListener('click', (ev) => {
      if (ev.target.closest('.card-btns')) return;
      openNetwork(el.dataset.id);
    }));
    $$('#networksList [data-edit]').forEach((b) => b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const n = networks.find((x) => x.id === b.dataset.edit);
      if (n) networkForm(n);
    }));
    $$('#networksList [data-del]').forEach((b) => b.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const n = networks.find((x) => x.id === b.dataset.del);
      if (!n) return;
      const cs = clientsOf(n.id);
      const its = netItems(n.id);
      if (!confirm('تمسح شبكة «' + netName(n) + '»؟\nهيتم مسح ' + cs.length + ' عميل و' + its.length + ' عنصر وصورهم.')) return;
      for (const i of its) await dbDelItem(i.id);
      for (const c of cs) await dbDelClient(c.id);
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
    const n = { id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name, createdAt: Date.now() };
    await dbPutNet(n);
    input.value = '';
    await reload();
    toast('تمت إضافة الشبكة');
    openNetwork(n.id);
  }

  function networkForm(n) {
    openSheet('تعديل الشبكة', [
      { key: 'name', label: 'اسم الشبكة', type: 'text', value: (n && n.name) || '', placeholder: 'اسم الشبكة' }
    ], async (vals) => {
      if (!vals.name.trim()) { toast('اكتب اسم الشبكة'); return false; }
      const rec = n ? Object.assign({}, n, { name: vals.name.trim() }) : { id: 'n' + Date.now().toString(36), name: vals.name.trim(), createdAt: Date.now() };
      await dbPutNet(rec);
      await reload();
      if (n) renderNetwork(); else openNetwork(rec.id);
      toast('تم الحفظ');
      return true;
    });
  }

  /* ----- one network ----- */
  function openNetwork(id) {
    const n = networks.find((x) => x.id === id);
    if (!n) return;
    currentNetworkId = id;
    clientQuery = '';
    show('network');
  }

  function renderNetwork() {
    const n = networks.find((x) => x.id === currentNetworkId);
    if (!n) { show('networks'); return; }
    const cs = clientsOf(n.id);
    const its = netItems(n.id);
    $('#networkTitle').textContent = netName(n);
    $('#networkSub').textContent = cs.length + ' عميل · ' + its.length + ' عنصر';

    const q = clientQuery.trim().toLowerCase();
    const list = cs.filter((c) => !q || (c.name || '').toLowerCase().indexOf(q) >= 0 || (c.phone || '').indexOf(q) >= 0);
    const wrap = $('#clientsList');
    if (!list.length) {
      wrap.innerHTML = '<div class="net-card" style="cursor:default"><div class="txt"><div class="nm">' +
        (cs.length ? 'مفيش عميل بالكلمة دي' : 'لسه مفيش عملاء') + '</div>' +
        '<div class="sub">' + (cs.length ? '' : 'ضيف أول عميل من الخانة اللي فوق') + '</div></div></div>';
      return;
    }
    wrap.innerHTML = list.map((c) => {
      const t = clientTotals(c);
      return '<div class="net-card" data-id="' + esc(c.id) + '">' +
        '<div class="ico">' + esc((c.name || '؟').trim().charAt(0)) + '</div>' +
        '<div class="txt">' +
          '<div class="nm">' + esc(c.name || 'بدون اسم') + '</div>' +
          '<div class="sub">' + esc(c.phone || 'بدون تليفون') + ' · ' + t.items.length + ' عنصر</div>' +
          '<div class="sub">السعر: ' + (num(c.agreedPrice) > 0 ? fmtMoney(c.agreedPrice) : '—') + '</div>' +
        '</div>' +
        '<div class="card-btns">' +
          '<button class="mini-btn" type="button" data-edit="' + esc(c.id) + '">تعديل</button>' +
          '<button class="mini-btn danger" type="button" data-del="' + esc(c.id) + '">مسح</button>' +
        '</div>' +
      '</div>';
    }).join('');

    $$('#clientsList .net-card[data-id]').forEach((el) => el.addEventListener('click', (ev) => {
      if (ev.target.closest('.card-btns')) return;
      openClient(el.dataset.id);
    }));
    $$('#clientsList [data-edit]').forEach((b) => b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const c = clients.find((x) => x.id === b.dataset.edit);
      if (c) clientForm(c);
    }));
    $$('#clientsList [data-del]').forEach((b) => b.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const c = clients.find((x) => x.id === b.dataset.del);
      if (!c) return;
      const its = itemsOf(c.id);
      if (!confirm('تمسح العميل «' + (c.name || 'بدون اسم') + '»؟\nهيتم مسح ' + its.length + ' عنصر وصورهم.')) return;
      for (const i of its) await dbDelItem(i.id);
      await dbDelClient(c.id);
      await reload();
      renderNetwork();
      toast('تم مسح العميل');
    }));
  }

  async function addClient() {
    const input = $('#newClientName');
    const name = input.value.trim();
    if (!name) { input.focus(); return; }
    const c = {
      id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      networkId: currentNetworkId, name: name, phone: '', startDate: todayISO(), endDate: '',
      note: '', agreedPrice: 0, photo: '', createdAt: Date.now()
    };
    await dbPutClient(c);
    input.value = '';
    await reload();
    renderNetwork();
    toast('تمت إضافة العميل');
  }

  function clientForm(c) {
    openSheet(c ? 'تعديل العميل' : 'عميل جديد', [
      { key: 'name', label: 'الاسم', type: 'text', value: c ? c.name : '' },
      { key: 'phone', label: 'التليفون', type: 'tel', value: c ? c.phone : '' },
      { key: 'startDate', label: 'تاريخ البداية', type: 'date', value: c ? c.startDate : todayISO() },
      { key: 'endDate', label: 'تاريخ الانتهاء', type: 'date', value: c ? c.endDate : '' },
      { key: 'agreedPrice', label: 'السعر المتفق عليه', type: 'number', value: c ? c.agreedPrice : '' },
      { key: 'note', label: 'ملاحظات', type: 'textarea', value: c ? c.note : '' },
      { key: 'photo', label: 'صورة', type: 'photo', value: c ? c.photo : '' }
    ], async (v) => {
      if (!v.name.trim()) { toast('اكتب اسم العميل'); return false; }
      const rec = c ? Object.assign({}, c) : {
        id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        networkId: currentNetworkId, createdAt: Date.now()
      };
      rec.name = v.name.trim(); rec.phone = v.phone.trim(); rec.startDate = v.startDate;
      rec.endDate = v.endDate; rec.agreedPrice = num(v.agreedPrice); rec.note = v.note.trim(); rec.photo = v.photo;
      await dbPutClient(rec);
      await reload();
      renderNetwork();
      if (c && currentClientId === c.id) renderClient();
      toast('تم الحفظ');
      return true;
    });
  }

  /* ----- one client ----- */
  function openClient(id) {
    currentClientId = id;
    clientTab = 'table';
    show('client');
  }

  function renderClient() {
    const c = clients.find((x) => x.id === currentClientId);
    if (!c) { show('network'); return; }
    const t = clientTotals(c);
    $('#clientTitle').textContent = c.name || 'بدون اسم';
    $('#clientSub').textContent = (c.phone ? c.phone + ' · ' : '') + t.items.length + ' عنصر';

    const chips = [];
    if (c.startDate) chips.push('البداية: ' + fmtDate(c.startDate));
    if (c.endDate) chips.push('الانتهاء: ' + fmtDate(c.endDate));
    if (num(c.agreedPrice) > 0) chips.push('السعر: ' + fmtMoney(c.agreedPrice));

    const sortedItems = t.items.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const rows = sortedItems.map((i) => {
      const due = Math.max(0, num(i.price) - num(i.paid));
      return '<div class="item-card" data-id="' + esc(i.id) + '">' +
        '<div><div class="nm">' + esc(i.name || 'بدون اسم') + '</div>' +
        '<div class="sub">' + (i.endDate ? 'ينتهي ' + fmtDate(i.endDate) : 'مفيش تاريخ') + '</div></div>' +
        '<div class="amt">' + (due > 0 ? fmtMoney(due) : 'مدفوع') + '</div>' +
      '</div>';
    }).join('');

    const scripts = t.items.filter((i) => (i.script || '').trim()).map((i) =>
      '<div class="script-card" data-id="' + esc(i.id) + '">' +
        '<div class="nm">' + esc(i.name || 'بدون اسم') + '</div>' +
        '<div class="txt">' + esc((i.script || '').slice(0, 140)) + '</div>' +
      '</div>').join('');

    $('#clientBody').innerHTML =
      '<div class="card">' +
        (c.photo ? '<img class="client-photo" id="clientPhoto" src="' + c.photo + '" alt="">'
                 : '<div class="photo-empty">مفيش صورة</div>') +
        (chips.length ? '<div class="chip-row">' + chips.map((x) => '<span class="chip-info">' + esc(x) + '</span>').join('') + '</div>' : '') +
        (c.note ? '<p class="muted small" style="margin-top:10px;font-weight:700">' + esc(c.note) + '</p>' : '') +
        (c.phone ? '<div class="phone-row"><a class="call" href="tel:' + esc(c.phone) + '">اتصال</a>' +
                   '<a class="wa" href="https://wa.me/' + waNumber(c.phone) + '" target="_blank" rel="noopener">واتساب</a></div>' : '') +
      '</div>' +
      '<div class="counters">' +
        '<div><span>إجمالي</span><strong>' + money(t.total) + '</strong></div>' +
        '<div><span>لسه فاضل</span><strong>' + money(t.activeTotal) + '</strong></div>' +
        '<div class="late"><span>عدّى ميعاده</span><strong>' + money(t.expiredTotal) + '</strong></div>' +
      '</div>' +
      '<div class="money-bars">' +
        '<div class="mbar due"><span>متبقي ليك</span><strong>' + fmtMoney(t.remaining) + '</strong></div>' +
        '<div class="mbar paid"><span>اتحصّل</span><strong>' + fmtMoney(t.collected) + '</strong></div>' +
      '</div>' +
      '<div class="tabs2">' +
        '<button type="button" data-tab="table" class="' + (clientTab === 'table' ? 'active' : '') + '">الجدول</button>' +
        '<button type="button" data-tab="scripts" class="' + (clientTab === 'scripts' ? 'active' : '') + '">السكريبتات</button>' +
      '</div>' +
      '<div id="clientTabBody">' +
        (clientTab === 'table'
          ? (rows || '<div class="photo-empty" style="height:80px">لسه مفيش عناصر — ضيف عنصر من تحت</div>')
          : (scripts || '<div class="photo-empty" style="height:80px">مفيش سكريبتات متسجلة</div>')) +
      '</div>' +
      '<button class="btn big" type="button" id="btnAddItem">+ عنصر جديد</button>';

    const photo = $('#clientPhoto');
    if (photo) photo.addEventListener('click', () => viewPhoto(c.photo));
    $$('#clientBody [data-tab]').forEach((b) => b.addEventListener('click', () => { clientTab = b.dataset.tab; renderClient(); }));
    $$('#clientBody .item-card, #clientBody .script-card').forEach((el) => {
      el.addEventListener('click', () => openItem(el.dataset.id));
      let timer = null;
      el.addEventListener('touchstart', () => {
        timer = setTimeout(async () => {
          const it = items.find((x) => x.id === el.dataset.id);
          if (!it) return;
          if (confirm('تمسح العنصر «' + (it.name || 'بدون اسم') + '»؟')) {
            await dbDelItem(it.id); await reload(); renderClient(); toast('تم مسح العنصر');
          }
        }, 650);
      }, { passive: true });
      ['touchend', 'touchmove', 'touchcancel'].forEach((ev) => el.addEventListener(ev, () => clearTimeout(timer), { passive: true }));
    });
    $('#btnAddItem').addEventListener('click', () => itemForm(null));
  }

  /* ----- one item ----- */
  function openItem(id) { currentItemId = id; show('item'); }

  function renderItem() {
    const i = items.find((x) => x.id === currentItemId);
    if (!i) { show('client'); return; }
    const due = Math.round((num(i.price) - num(i.paid)) * 100) / 100;
    const extra = due < 0;
    const waitDays = (i.shootDate && i.endDate) ? daysBetween(i.shootDate, i.endDate) : null;
    const leftDays = i.endDate ? daysBetween(todayISO(), i.endDate) : null;
    $('#itemTitle').textContent = i.name || 'بدون اسم';
    $('#itemSub').textContent = (i.endDate ? 'ينتهي ' + fmtDate(i.endDate) : 'مفيش تاريخ انتهاء');

    const dates = [];
    if (i.shootDate) dates.push(['تاريخ التصوير', fmtDate(i.shootDate)]);
    if (i.endDate) dates.push(['تاريخ الانتهاء', fmtDate(i.endDate)]);
    if (waitDays !== null) dates.push(['مدة الانتظار', waitDays + ' يوم']);
    if (leftDays !== null) dates.push(['الباقي', leftDays >= 0 ? leftDays + ' يوم' : 'عدّى بـ ' + Math.abs(leftDays) + ' يوم']);

    $('#itemBody').innerHTML =
      '<div class="card">' +
        (i.photo ? '<img class="client-photo" id="itemPhoto" src="' + i.photo + '" alt="">'
                 : '<div class="photo-empty">مفيش صورة</div>') +
        (i.script ? '<div class="script-full" id="itemScript">' + esc(i.script) + '</div>' : '') +
        (i.phone ? '<div class="phone-row"><a class="call" href="tel:' + esc(i.phone) + '">اتصال</a>' +
                   '<a class="wa" href="https://wa.me/' + waNumber(i.phone) + '" target="_blank" rel="noopener">واتساب</a></div>' : '') +
      '</div>' +
      '<div class="card rows">' +
        dates.map((d) => '<div class="row"><span>' + d[0] + '</span><strong>' + d[1] + '</strong></div>').join('') +
      '</div>' +
      '<div class="card">' +
        '<div class="mbar"><span>السعر</span><strong>' + fmtMoney(i.price) + '</strong></div>' +
        '<div class="mbar"><span>المدفوع</span><strong>' + fmtMoney(i.paid) + '</strong></div>' +
        '<div class="mbar ' + (extra ? 'paid' : 'due') + '"><span>' + (extra ? 'زيادة' : 'المتبقي') + '</span><strong>' + fmtMoney(Math.abs(due)) + '</strong></div>' +
      '</div>' +
      '<button class="btn soft" type="button" id="btnItemScript">ضيف / عدّل السكريبت</button>' +
      '<button class="btn danger" type="button" id="btnItemDelete">مسح العنصر</button>';

    const photo = $('#itemPhoto');
    if (photo) photo.addEventListener('click', () => viewPhoto(i.photo));
    const sc = $('#itemScript');
    if (sc) sc.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(i.script || ''); toast('تم نسخ السكريبت'); } catch (e) { toast('مش قادر أنسخ'); }
    });
    $('#btnItemScript').addEventListener('click', () => itemForm(i));
    $('#btnItemDelete').addEventListener('click', async () => {
      if (!confirm('تمسح العنصر «' + (i.name || 'بدون اسم') + '»؟')) return;
      await dbDelItem(i.id);
      await reload();
      show('client');
      toast('تم مسح العنصر');
    });
  }

  function itemForm(i) {
    const parent = clients.find((c) => c.id === currentClientId) || {};
    openSheet(i ? 'تعديل العنصر' : 'عنصر جديد', [
      { key: 'name', label: 'الاسم المختصر', type: 'text', value: i ? i.name : '' },
      { key: 'shootDate', label: 'تاريخ التصوير', type: 'date', value: i ? i.shootDate : todayISO() },
      { key: 'endDate', label: 'تاريخ الانتهاء', type: 'date', value: i ? i.endDate : '' },
      { key: 'phone', label: 'تليفون العميل', type: 'tel', value: i ? i.phone : (parent.phone || '') },
      { key: 'price', label: 'السعر', type: 'number', value: i ? i.price : '' },
      { key: 'paid', label: 'المدفوع', type: 'number', value: i ? i.paid : '' },
      { key: 'script', label: 'السكريبت', type: 'textarea', value: i ? i.script : '' },
      { key: 'photo', label: 'صورة', type: 'photo', value: i ? i.photo : '' }
    ], async (v) => {
      if (!v.name.trim()) { toast('اكتب اسم العنصر'); return false; }
      const rec = i ? Object.assign({}, i) : {
        id: 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        clientId: currentClientId, networkId: currentNetworkId, createdAt: Date.now()
      };
      rec.name = v.name.trim(); rec.shootDate = v.shootDate; rec.endDate = v.endDate;
      rec.phone = v.phone.trim(); rec.price = num(v.price); rec.paid = num(v.paid);
      rec.script = v.script; rec.photo = v.photo;
      if (!rec.networkId) rec.networkId = parent.networkId || currentNetworkId;
      await dbPutItem(rec);
      await reload();
      renderClient();
      if (i) renderItem();
      toast('تم الحفظ');
      return true;
    });
  }

  /* ----- generic form sheet ----- */
  function openSheet(title, fields, onSave) {
    $('#sheetTitle').textContent = title;
    const wrap = $('#sheetFields');
    wrap.innerHTML = fields.map((f, idx) => {
      if (f.type === 'textarea') {
        return '<div class="field"><label>' + esc(f.label) + '</label><textarea rows="3" data-f="' + idx + '">' + esc(f.value || '') + '</textarea></div>';
      }
      if (f.type === 'photo') {
        return '<div class="field"><label>' + esc(f.label) + '</label><div class="photo-pick">' +
          '<img id="pickPrev" src="' + (f.value || '') + '" alt="" style="' + (f.value ? '' : 'display:none') + '">' +
          '<button type="button" id="pickBtn">' + (f.value ? 'تغيير الصورة' : 'اختار صورة') + '</button>' +
          '<button type="button" id="pickClear" style="background:#FDECEC;color:#C62828;' + (f.value ? '' : 'display:none') + '">مسح</button>' +
          '<input type="file" id="pickFile" accept="image/*" capture="environment" hidden>' +
          '</div></div>';
      }
      return '<div class="field"><label>' + esc(f.label) + '</label><input type="' + f.type + '" data-f="' + idx +
        '" value="' + esc(f.value == null ? '' : f.value) + '"' + (f.type === 'number' ? ' inputmode="decimal" step="0.01"' : '') + '></div>';
    }).join('');

    let photoValue = (fields.find((f) => f.type === 'photo') || {}).value || '';

    const readVals = () => {
      const out = {};
      fields.forEach((f, idx) => {
        if (f.type === 'photo') { out[f.key] = photoValue; return; }
        const el = wrap.querySelector('[data-f="' + idx + '"]');
        out[f.key] = el ? el.value : '';
      });
      return out;
    };

    const pickBtn = $('#pickBtn');
    if (pickBtn) {
      pickBtn.addEventListener('click', () => $('#pickFile').click());
      $('#pickClear').addEventListener('click', () => {
        photoValue = '';
        $('#pickPrev').style.display = 'none';
        $('#pickClear').style.display = 'none';
      });
      $('#pickFile').addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        photoValue = await shrinkImage(file, 1100, 0.72);
        $('#pickPrev').src = photoValue;
        $('#pickPrev').style.display = 'block';
        $('#pickClear').style.display = '';
      });
    }

    const close = () => { $('#formSheet').hidden = true; };
    $('#sheetCancel').onclick = close;
    $('#sheetSave').onclick = async () => {
      const ok = await onSave(readVals());
      if (ok !== false) close();
    };
    $('#formSheet').hidden = false;
  }

  function drawToJpeg(source, sw, sh, maxSide, quality) {
    let w = sw, h = sh;
    const scale = Math.min(1, maxSide / Math.max(w, h));
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').drawImage(source, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', quality);
  }

  async function shrinkImage(file, maxSide, quality) {
    try {
      if (window.createImageBitmap) {
        const bmp = await createImageBitmap(file);
        const out = drawToJpeg(bmp, bmp.width, bmp.height, maxSide, quality);
        if (bmp.close) bmp.close();
        if (out && out.indexOf(',') > 0) return out;
      }
    } catch (e) {}
    const viaReader = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          try { resolve(drawToJpeg(img, img.width, img.height, maxSide, quality)); }
          catch (e) { resolve(''); }
        };
        img.onerror = () => resolve('');
        img.src = String(reader.result);
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
    if (viaReader && viaReader.indexOf(',') > 0) return viaReader;
    return await new Promise((resolve) => {
      let url = '';
      try { url = URL.createObjectURL(file); } catch (e) { resolve(''); return; }
      const img = new Image();
      img.onload = () => {
        let out = '';
        try { out = drawToJpeg(img, img.width, img.height, maxSide, quality); } catch (e) {}
        URL.revokeObjectURL(url);
        resolve(out && out.indexOf(',') > 0 ? out : '');
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(''); };
      img.src = url;
    });
  }

  function viewPhoto(src) {
    if (!src) return;
    $('#photoViewImg').src = src;
    $('#photoView').hidden = false;
  }

  /* ---------- welcome ---------- */
  const LS_WELCOME = 'daftar-welcome';

  function showWelcome() {
    SCREENS.forEach((s) => { const el = $('#screen-' + s); if (el) el.hidden = true; });
    $('#screen-welcome').hidden = false;
    $('#btnWelcomeStart').onclick = () => {
      try { localStorage.setItem(LS_WELCOME, '1'); } catch (e) {}
      $('#screen-welcome').hidden = true;
      show('ledger');
    };
  }

  function welcomeSeen() {
    try { return localStorage.getItem(LS_WELCOME) === '1'; } catch (e) { return true; }
  }

  function afterAuth() {
    if (!welcomeSeen()) showWelcome();
    else show('ledger');
  }

  /* ---------- قراءة الفاتورة بالكاميرا (Gemini) ---------- */
  const GEMINI_PROMPT = 'اقرأ صورة الفاتورة دي وارجع JSON بس من غير أي كلام تاني، بالمفاتيح دي بالظبط: '
    + '{"name": اسم العميل, "date": "YYYY-MM-DD", "product": وصف البند, "price": رقم صحيح بالجنيه, "paid": المدفوع أو 0}. '
    + 'لو حاجة مش واضحة سيبها فاضية أو صفر، ومتخترعش أرقام.';

  const geminiReady = () => {
    const g = window.DAFTAR_GEMINI;
    return !!(g && typeof g.ready === 'function' && g.ready());
  };

  async function callGemini(g, b64, attempt) {
    const body = {
      contents: [{ parts: [{ text: GEMINI_PROMPT }, { inline_data: { mime_type: 'image/jpeg', data: b64 } }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json' }
    };
    const url = g.endpoint + g.model + ':generateContent?key=' + encodeURIComponent(g.key);
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if ((res.status === 429 || res.status === 503) && !attempt) {
      await new Promise((r) => setTimeout(r, 1000));
      return callGemini(g, b64, 1);
    }
    if (!res.ok) throw new Error('http ' + res.status);
    const data = await res.json();
    const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
    const text = parts.length ? (parts[0].text || '') : '';
    const clean = String(text).replace(/```json/gi, '').replace(/```/g, '').trim();
    let obj;
    try { obj = JSON.parse(clean); } catch (e) { throw new Error('not-json'); }
    if (!obj || typeof obj !== 'object') throw new Error('not-json');
    return obj;
  }

  function applyScanned(obj) {
    const name = String(obj.name || '').trim();
    const product = String(obj.product || '').trim();
    const price = num(obj.price);
    const paid = num(obj.paid);
    let date = String(obj.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) date = '';

    if (name) $('#fName').value = name;
    if (date) $('#fDate').value = date;
    const rows = $$('#itemsWrap .item-row');
    if (rows.length) {
      const row = rows[0];
      if (product) { const d = $('.it-desc', row); d.value = product; }
      if (price > 0) { const p = $('.it-price', row); p.value = price; }
      const q = $('.it-qty', row); if (!num(q.value)) q.value = 1;
    }
    if (paid > 0) $('#fPaid').value = paid;
    updateTotals();
    toast('تم قراءة الفاتورة — راجع البيانات');
  }

  async function scanInvoice(file) {
    if (!file) return;
    const g = window.DAFTAR_GEMINI;
    if (!geminiReady()) { toast('قراءة الفواتير مش متاحة دلوقتي'); return; }
    const btn = $('#btnScanInvoice');
    btn.disabled = true;
    try {
      const dataUrl = await shrinkImage(file, 1400, 0.8);
      const b64 = String(dataUrl).split(',')[1] || '';
      if (!b64) throw new Error('no-image');
      const obj = await callGemini(g, b64, 0);
      applyScanned(obj);
    } catch (err) {
      toast('الخدمة مشغولة دلوقتي');
    } finally {
      btn.disabled = false;
      const inp = $('#scanFile');
      if (inp) inp.value = '';
    }
  }

  /* ---------- wire ---------- */
  function wire() {
    $('#btnNewTop').addEventListener('click', () => { resetForm(); show('form'); });
    $('#btnOpenSettings').addEventListener('click', () => show('settings'));
    $('#btnOpenNetworks').addEventListener('click', () => show('networks'));
    $('#btnNetSettings').addEventListener('click', () => show('settings'));
    $('#networkSearch').addEventListener('input', (e) => { netQuery = e.target.value; renderNetworks(); });
    $('#btnAddNetwork').addEventListener('click', addNetwork);
    $('#btnAddClient').addEventListener('click', addClient);
    $('#clientSearch').addEventListener('input', (e) => { clientQuery = e.target.value; renderNetwork(); });
    $('#newClientName').addEventListener('keydown', (e) => { if (e.key === 'Enter') addClient(); });
    $('#btnEditNetwork').addEventListener('click', () => {
      const n = networks.find((x) => x.id === currentNetworkId);
      if (n) networkForm(n);
    });
    $('#btnEditClient').addEventListener('click', () => {
      const c = clients.find((x) => x.id === currentClientId);
      if (c) clientForm(c);
    });
    $('#btnEditItem').addEventListener('click', () => {
      const i = items.find((x) => x.id === currentItemId);
      if (i) itemForm(i);
    });
    $('#photoView').addEventListener('click', () => { $('#photoView').hidden = true; });
    $('#formSheet').addEventListener('click', (e) => { if (e.target === $('#formSheet')) $('#formSheet').hidden = true; });
    $('#newNetworkName').addEventListener('keydown', (e) => { if (e.key === 'Enter') addNetwork(); });
    $('#btnCloseSettings').addEventListener('click', () => show('ledger'));
    $('#ledgerSearch').addEventListener('input', (e) => { query = e.target.value; renderLedger(); });
    $$('[data-back]').forEach((b) => b.addEventListener('click', () => show(b.dataset.back)));
    $('#btnFormBack').addEventListener('click', () => show(editingId ? 'detail' : 'ledger'));
    $('#btnFormSave').addEventListener('click', saveForm);
    $('#recordForm').addEventListener('submit', saveForm);
    $('#btnAddItem').addEventListener('click', () => addItemRow({ desc: '', qty: 1, price: '' }));
    $('#btnScanInvoice').addEventListener('click', () => $('#scanFile').click());
    $('#scanFile').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) scanInvoice(f);
    });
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
    try { clients = await dbClients(); } catch (e) { clients = []; }
    try { items = await dbItems(); } catch (e) { items = []; }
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
    else afterAuth();
    registerSW();
    setTimeout(() => {
      const sp = $('#splash');
      if (sp) sp.classList.add('hide');
      setTimeout(() => sp && sp.remove(), 500);
    }, 500);
  }

  document.addEventListener('DOMContentLoaded', boot);
})();

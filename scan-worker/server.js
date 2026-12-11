import http from 'node:http';

const KEY = process.env.GEMINI_KEY || '';
const MODEL = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
const ALLOWED = ['https://qasasalquran1.github.io'];
const PORT = process.env.PORT || 10000;

const PROMPT = `اقرأ صورة الفاتورة أو الإيصال واستخرج البيانات وأرجعها JSON فقط بهذا الشكل:
{"date":"YYYY-MM-DD","items":[{"name":"اسم الصنف","qty":1,"price":0}],"paid":0,"note":""}
- qty عدد صحيح، price سعر الوحدة بالجنيه رقم.
- paid المبلغ المدفوع لو مكتوب، وإلا 0.
- لو الصورة مش فاتورة أرجع {"error":"not_invoice"}.
لا تكتب أي كلام خارج JSON.`;

const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const win = hits.get(ip) || [];
  const fresh = win.filter(t => now - t < 10 * 60 * 1000);
  fresh.push(now);
  hits.set(ip, fresh);
  return fresh.length > 20;
}

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': ALLOWED[0],
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'POST, GET, OPTIONS',
    'cache-control': 'no-store'
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { send(res, 204, {}); return; }
  if (req.method === 'GET') { send(res, 200, { ok: true, ready: Boolean(KEY) }); return; }
  if (req.method !== 'POST') { send(res, 405, { error: 'method' }); return; }

  const origin = req.headers.origin || '';
  if (origin && !ALLOWED.includes(origin)) { send(res, 403, { error: 'origin' }); return; }

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || 'x';
  if (rateLimited(ip)) { send(res, 429, { error: 'rate_limited' }); return; }
  if (!KEY) { send(res, 503, { error: 'no_key' }); return; }

  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 8 * 1024 * 1024) { send(res, 413, { error: 'too_large' }); return; }
  }
  let data;
  try { data = JSON.parse(raw); } catch { send(res, 400, { error: 'bad_json' }); return; }
  const image = data?.image;
  const mimeType = data?.mimeType || 'image/jpeg';
  if (!image || typeof image !== 'string') { send(res, 400, { error: 'no_image' }); return; }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${KEY}`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [ { text: PROMPT }, { inline_data: { mime_type: mimeType, data: image } } ] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json' }
      })
    });
    if (r.status === 429) { send(res, 429, { error: 'gemini_busy' }); return; }
    if (!r.ok) { const t = await r.text(); send(res, 502, { error: 'upstream', detail: t.slice(0, 300) }); return; }
    const j = await r.json();
    const text = j?.candidates?.[0]?.content?.parts?.map(p => p.text).filter(Boolean).join('') || '';
    const clean = text.replace(/```json|```/g, '').trim();
    let parsed;
    try { parsed = JSON.parse(clean); } catch { send(res, 502, { error: 'bad_model_output', raw: clean.slice(0, 400) }); return; }
    send(res, 200, parsed);
  } catch (e) {
    send(res, 502, { error: 'fetch_failed', detail: String(e).slice(0, 200) });
  }
});

server.listen(PORT, () => console.log('daftar scan worker on ' + PORT));

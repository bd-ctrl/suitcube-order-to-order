/* Suitcube Order-to-Order proxy (Cloudflare Worker).
   Holds the Salesforce and Gemini credentials so the public page never sees them.
   Exposes two fixed operations only: no free-form SOQL, no generic pass-through.

   Secrets (wrangler secret put): SF_CLIENT_ID, SF_CLIENT_SECRET, GEMINI_KEY
   Vars (wrangler.toml):          SF_TOKEN_URL, ALLOWED_ORIGINS                     */

const SF_API = 'v59.0';
const GEMINI_MODEL = 'gemini-2.5-flash';
const MAX_AUDIO_B64 = 15 * 1024 * 1024;   // about 11 MB of audio
const MAX_FIELDS = 40;
const RATE = { lookups: 60, windowMs: 60_000 };

let sfToken = '', sfInstance = '';        // cached per isolate
const hits = new Map();

function json(body, status, cors) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors }
  });
}

function corsFor(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!allowed.includes(origin)) return null;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

/* Best-effort: counters are per isolate. Add a Cloudflare rate-limit rule for a hard cap. */
function limited(request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const now = Date.now();
  const rec = hits.get(ip);
  if (!rec || now - rec.start > RATE.windowMs) { hits.set(ip, { start: now, n: 1 }); return false; }
  rec.n += 1;
  return rec.n > RATE.lookups;
}

/* ── Salesforce ─────────────────────────────────────────── */
async function sfAuth(env) {
  const resp = await fetch(env.SF_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: env.SF_CLIENT_ID,
      client_secret: env.SF_CLIENT_SECRET
    }).toString()
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || data.error) { console.error('sf auth failed', resp.status, data.error); throw new Error('SF_AUTH'); }
  sfToken = data.access_token;
  sfInstance = data.instance_url;
}

async function sfQuery(soql, env, retried) {
  if (!sfToken) await sfAuth(env);
  const url = `${sfInstance}/services/data/${SF_API}/query/?q=${encodeURIComponent(soql)}`;
  const resp = await fetch(url, { headers: { Authorization: `Bearer ${sfToken}`, Accept: 'application/json' } });
  if (resp.status === 401 && !retried) { sfToken = ''; return sfQuery(soql, env, true); }
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) { console.error('sf query failed', resp.status); throw new Error('SF_QUERY'); }
  return data;
}

function fmtPhone(d) {
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
}

async function customer(body, env, cors) {
  const phone = String(body.phone || '');
  if (!/^\d+$/.test(phone) || phone.length > 15) return json({ error: 'invalid phone' }, 400, cors);
  if (phone.length !== 9 && phone.length !== 10) return json({ contact: null, orders: [] }, 200, cors);

  const f = fmtPhone(phone);   // phone is digits only, so these literals cannot break out of SOQL
  const c = await sfQuery(
    `SELECT Id, Name, Field1__c FROM Contact
     WHERE MobilePhone='${phone}' OR MobilePhone='${f}' OR Phone='${phone}' OR Phone='${f}'
     ORDER BY LastModifiedDate DESC LIMIT 1`, env);
  const rec = (c.records || [])[0];
  if (!rec) return json({ contact: null, orders: [] }, 200, cors);
  if (!/^[a-zA-Z0-9]{15,18}$/.test(rec.Id || '')) throw new Error('SF_QUERY');

  let orders = [];
  try {
    const o = await sfQuery(
      `SELECT Id, Name, Purchase_Date__c, CreatedDate,
              (SELECT Id, Name, Suitcube_Product_Name__r.Name, Size1__c, Size2__c, Size__c, Sizeshirt__c
               FROM Suitcube_Product__r ORDER BY CreatedDate ASC)
       FROM Suitcube_Order__c
       WHERE Contact__c = '${rec.Id}'
       ORDER BY Purchase_Date__c DESC NULLS LAST, CreatedDate DESC`, env);
    orders = o.records || [];
  } catch (_) { /* same as before: contact still shows, history stays empty */ }

  return json({ contact: { Id: rec.Id, Name: rec.Name, Field1__c: rec.Field1__c }, orders }, 200, cors);
}

/* ── Gemini ─────────────────────────────────────────────── */
async function transcribe(body, env, cors) {
  const { audio, mimeType, fields } = body;
  if (typeof audio !== 'string' || !audio || audio.length > MAX_AUDIO_B64) return json({ error: 'invalid audio' }, 400, cors);
  if (!/^audio\/[\w.+-]+(;\s*codecs=[\w.,"-]+)?$/.test(String(mimeType || ''))) return json({ error: 'invalid audio type' }, 400, cors);
  if (!Array.isArray(fields) || !fields.length || fields.length > MAX_FIELDS ||
      fields.some(x => typeof x !== 'string' || x.length > 80)) return json({ error: 'invalid fields' }, 400, cors);

  // The prompt lives here so callers can only use this endpoint for measurements.
  const prompt = `You are a strict measurement transcription assistant for a Thai tailor shop.
RULES: 1.Transcribe ONLY numbers explicitly spoken. 2.NEVER guess. 3.null if unclear. 4.No back-calculation.
Fields: ${fields.join(', ')}
Return ONLY a JSON object using exact Thai field names. No explanation.`;

  const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY },
    body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: mimeType, data: audio } }, { text: prompt }] }] })
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || data.error) { console.error('gemini failed', resp.status); return json({ error: 'ถอดเสียงไม่สำเร็จ' }, 502, cors); }
  return json({ text: data.candidates?.[0]?.content?.parts?.[0]?.text || '{}' }, 200, cors);
}

/* ── Router ─────────────────────────────────────────────── */
export default {
  async fetch(request, env) {
    const cors = corsFor(request, env);
    if (!cors) return new Response('Forbidden', { status: 403 });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405, cors);
    if (limited(request)) return json({ error: 'คำขอถี่เกินไป กรุณารอสักครู่' }, 429, cors);

    let body;
    try { body = await request.json(); } catch (_) { return json({ error: 'invalid json' }, 400, cors); }

    const path = new URL(request.url).pathname;
    try {
      if (path === '/customer') return await customer(body, env, cors);
      if (path === '/transcribe') return await transcribe(body, env, cors);
    } catch (e) {
      return json({ error: 'เชื่อมต่อ Salesforce ไม่ได้' }, 502, cors);   // details stay in worker logs
    }
    return json({ error: 'not found' }, 404, cors);
  }
};

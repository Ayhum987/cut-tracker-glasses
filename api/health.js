// Steps from Apple Health, sent by an iPhone Shortcut and read by the glasses.
// Storage: Upstash Redis added from the Vercel Marketplace (KV_REST_API_URL and KV_REST_API_TOKEN).
const TZ = process.env.APP_TIMEZONE || 'America/Los_Angeles';

function redis(cmd) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw Object.assign(new Error('no_db'), { code: 'no_db' });
  return fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) })
    .then(r => r.json()).then(j => { if (j.error) throw new Error(j.error); return j.result; });
}
const localDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b || '{}'); } catch { b = {}; } }
  b = b || {};
  if (!process.env.APP_PASSCODE) return res.status(503).json({ error: 'not_configured' });
  if (String(b.passcode ?? '').trim() !== process.env.APP_PASSCODE) return res.status(401).json({ error: 'wrong_passcode' });
  try {
    if (b.action === 'get') {
      const s = await redis(['HGETALL', 'steps']) || [], t = await redis(['HGETALL', 'steps_at']) || [];
      const days = {}, at = {};
      for (let i = 0; i < s.length; i += 2) days[s[i]] = +s[i + 1];
      for (let i = 0; i < t.length; i += 2) at[t[i]] = t[i + 1];
      return res.json({ days, at, today: localDate() });
    }
    const steps = Math.round(parseFloat(String(b.steps ?? '').replace(/[^\d.]/g, '')));
    if (!Number.isFinite(steps) || steps < 0 || steps > 200000) return res.status(400).json({ error: 'Send steps as a number' });
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? b.date : localDate();
    await redis(['HSET', 'steps', date, String(steps)]);
    await redis(['HSET', 'steps_at', date, new Date().toISOString()]);
    return res.json({ ok: true, date, steps });
  } catch (e) {
    if (e.code === 'no_db') return res.status(503).json({ error: 'no_db' });
    return res.status(502).json({ error: String(e.message || e).slice(0, 200) });
  }
}

// Vercel serverless function for the Cut tracker glasses app.
// Keeps the Anthropic API key on the server. Needs two environment variables in Vercel:
//   ANTHROPIC_API_KEY  your Anthropic API key
//   APP_PASSCODE       any passcode you choose; you type it once on the glasses
const MODEL = process.env.AI_MODEL || 'claude-opus-5-5';
const EFFORT = process.env.AI_EFFORT || 'medium';

const RULES = `Estimate like a registered dietitian. Use USDA FoodData Central values, or the brand's published numbers for chain restaurants and packaged foods. Judge portion size from visual cues (a dinner plate is about 10 to 11 inches, a fork about 7 inches, a soda can 12 oz). Count hidden calories such as cooking oil, butter, sauces, dressings and sugary drinks. Round kcal to the nearest 5 and grams to whole numbers. Make sure kcal roughly equals protein*4 + carbs*4 + fat*9. Do not use dashes in any text.`;
const ITEMS_SHAPE = `Reply with JSON only, shaped exactly like {"items":[{"name":"short food name","portion":"amount you assumed","kcal":0,"protein":0,"carbs":0,"fat":0}],"confidence":"high|medium|low","assumptions":"one short plain sentence"}.`;

async function claude(content, system, maxTokens = 900) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system, messages: [{ role: 'user', content }], output_config: { effort: EFFORT } })
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error?.message || `AI error ${r.status}`);
  return (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('').trim();
}
function json(text) {
  const s = text.indexOf('{'), e = text.lastIndexOf('}');
  if (s < 0 || e < s) throw new Error('The AI answer could not be read. Try again.');
  return JSON.parse(text.slice(s, e + 1));
}
const img = b64 => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } });
const str = (v, n) => String(v ?? '').slice(0, n);

async function barcode(code) {
  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,brands,serving_size,serving_quantity,nutriments`;
  const r = await fetch(url, { headers: { 'User-Agent': 'CutTrackerGlasses/1.0 (https://github.com/Ayhum987/cut-tracker-glasses)' } });
  if (!r.ok) return { found: false };
  const j = await r.json(), p = j.product, n = p?.nutriments;
  if (j.status !== 1 || !p || !n) return { found: false };
  const q = +p.serving_quantity || 0;
  const per = k => n[`${k}_serving`] != null ? +n[`${k}_serving`] : (q && n[`${k}_100g`] != null ? +n[`${k}_100g`] * q / 100 : null);
  let kcal = per('energy-kcal');
  const name = [p.brands?.split(',')[0], p.product_name].filter(Boolean).join(' ').trim() || `Barcode ${code}`;
  if (kcal == null) {
    if (n['energy-kcal_100g'] == null) return { found: false };
    return { found: true, name, portion: '100 g (no serving size listed)', kcal: Math.round(n['energy-kcal_100g']), protein: Math.round(+n.proteins_100g || 0), carbs: Math.round(+n.carbohydrates_100g || 0), fat: Math.round(+n.fat_100g || 0) };
  }
  return { found: true, name, portion: p.serving_size || '1 serving', kcal: Math.round(kcal), protein: Math.round(per('proteins') || 0), carbs: Math.round(per('carbohydrates') || 0), fat: Math.round(per('fat') || 0) };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b || '{}'); } catch { b = {}; } }
  b = b || {};
  if (!process.env.APP_PASSCODE || !process.env.ANTHROPIC_API_KEY) return res.status(503).json({ error: 'not_configured' });
  if (str(b.passcode, 200) !== process.env.APP_PASSCODE) return res.status(401).json({ error: 'wrong_passcode' });
  if (b.image && (typeof b.image !== 'string' || b.image.length > 2_000_000)) return res.status(413).json({ error: 'Photo too large' });
  const note = b.note ? ` Extra info from the person: "${str(b.note, 300)}".` : '';
  try {
    switch (b.kind) {
      case 'barcode': {
        const code = str(b.code, 20).replace(/\D/g, '');
        if (code.length < 8) return res.status(400).json({ error: 'Bad barcode' });
        return res.json(await barcode(code));
      }
      case 'meal':
        return res.json(json(await claude([img(b.image), { type: 'text', text: `Estimate the calories and macros of the food in this photo. List each food as its own item.${note} ${ITEMS_SHAPE}` }], RULES)));
      case 'label':
        return res.json(json(await claude([img(b.image), { type: 'text', text: `This photo shows a Nutrition Facts label, maybe with the package. Read the numbers exactly as printed for ONE serving. Use the product name if you can see it. Put the printed serving size in portion.${note} If there is no readable label, return items as an empty list and say why in assumptions. ${ITEMS_SHAPE}` }], 'Read nutrition labels exactly. Do not use dashes in any text.')));
      case 'text':
        return res.json(json(await claude([{ type: 'text', text: `Estimate the calories and macros for what this person ate: "${str(b.text, 500)}".${note} ${ITEMS_SHAPE}` }], RULES)));
      case 'fix':
        return res.json(json(await claude([{ type: 'text', text: `A food entry: ${str(JSON.stringify(b.entry || {}), 600)}. The person says: "${str(b.text, 300)}". Correct the entry to match what they said. Reply with JSON only: {"name":"","portion":"","kcal":0,"protein":0,"carbs":0,"fat":0}` }], RULES)));
      case 'ask':
        return res.json({ text: await claude([{ type: 'text', text: `${str(b.context, 3000)}\nQuestion: ${str(b.question, 500)}` }], 'You are a straight talking nutrition coach for a college guy on a fat loss cut who lifts 4 days a week. Answer in 2 to 4 short plain sentences that fit on a small glasses screen. Use real foods with calories and protein when you suggest food. No markdown, no lists, no dashes.', 400) });
      default:
        return res.status(400).json({ error: 'Unknown request' });
    }
  } catch (e) {
    return res.status(502).json({ error: String(e.message || e).slice(0, 200) });
  }
}

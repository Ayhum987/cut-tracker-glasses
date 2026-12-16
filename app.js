(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n0 = v => Math.round(+v || 0);
const fmt = v => n0(v).toLocaleString('en-US');
const ymd = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const parse = s => { const [a,b,c] = s.split('-').map(Number); return new Date(a, b-1, c); };
const addDays = (s,k) => { const d = parse(s); d.setDate(d.getDate()+k); return ymd(d); };
const today = () => ymd(new Date());
const num = v => parseFloat(String(v ?? '').replace(/[^\d.]/g, ''));
const PROT = 180, GOAL = 1.25, FLOOR = 1500, KEY = 'cut_glasses_v1', PKEY = 'cut_glasses_pass';

/* ---------- storage ---------- */
let data = { food: [], days: {} };
try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); data.food = Array.isArray(o.food) ? o.food : []; data.days = o.days && typeof o.days === 'object' ? o.days : {}; } catch (e) {}
function save() {
  const cut = addDays(today(), -60);
  data.food = data.food.filter(f => f.date >= cut);
  try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { toast('Could not save on the glasses'); return false; }
}
const getPass = () => { try { return localStorage.getItem(PKEY) || ''; } catch (e) { return ''; } };
const newId = () => 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

/* ---------- targets (same rules as the phone tracker) ---------- */
function baseTarget(s) {
  if (s == null || s === '') return { k: 2200, t: 'No steps saved yet, showing your 5k day' };
  if (s >= 10000) return { k: 2450, t: `${fmt(s)} steps: 10k+ day` };
  if (s >= 5000) return { k: 2200, t: `${fmt(s)} steps: ${fmt(10000 - s)} more for 2,450` };
  const k = Math.max(1950, Math.round((2200 - (5000 - s) * 0.05) / 10) * 10);
  return { k, t: `${fmt(s)} steps: ${fmt(5000 - s)} more for 2,200` };
}
const dayFood = d => data.food.filter(f => f.date === d);
const sum = l => l.reduce((t, f) => { t.k += +f.kcal || 0; t.p += +f.protein || 0; return t; }, { k: 0, p: 0 });
function slope(pts) { const n = pts.length, mx = pts.reduce((a,p)=>a+p[0],0)/n, my = pts.reduce((a,p)=>a+p[1],0)/n; let u = 0, v = 0; for (const [x,y] of pts) { u += (x-mx)*(y-my); v += (x-mx)**2; } return v ? u/v : 0; }
function plan() {
  const ws = Object.keys(data.days).filter(d => +data.days[d].weight > 0).sort();
  const P = { adjOn: () => 0, trend: null, last: null };
  if (!ws.length) return P;
  let t = null; for (let d = ws[0]; d <= today(); d = addDays(d, 1)) { const w = +data.days[d]?.weight; if (w > 0) t = t == null ? w : t + 0.1 * (w - t); }
  P.trend = t;
  const checks = []; let adj = 0;
  for (let c = addDays(ws[0], 14); c <= today(); c = addDays(c, 7)) {
    const win = []; for (let i = 14; i >= 1; i--) win.push(addDays(c, -i));
    const wp = win.filter(d => +data.days[d]?.weight > 0).map(d => [(parse(d) - parse(win[0])) / 864e5, +data.days[d].weight]);
    const fd = win.filter(d => dayFood(d).length);
    if (wp.length < 8 || fd.length < 10) { checks.push({ c, adj }); continue; }
    const rate = -slope(wp) * 7, intake = fd.reduce((a, d) => a + sum(dayFood(d)).k, 0) / fd.length, burn = intake + rate * 500;
    const baseAvg = win.reduce((a, d) => a + baseTarget(data.days[d]?.steps).k, 0) / 14;
    let na = Math.round((burn - GOAL * 500 - baseAvg) / 10) * 10;
    na = Math.max(adj - 250, Math.min(adj + 250, na)); na = Math.max(-700, Math.min(500, na));
    checks.push({ c, adj: na }); adj = na; P.last = { rate, adj: na, c, intake };
  }
  P.adjOn = d => { let a = 0; for (const k of checks) if (k.c <= d) a = k.adj; return a; };
  return P;
}
function target(d) { const P = plan(), b = baseTarget(data.days[d]?.steps), a = P.adjOn(d); return { k: Math.max(FLOOR, b.k + a), t: b.t, a, P }; }

/* ---------- screens and Back (browser history, max 5 deep) ---------- */
const screens = ['home','add','cam','type','review','edit','log','body','ask','pass'];
const stack = [{ s: 'home', from: null }];
const current = () => stack[stack.length - 1].s;
function show(name) {
  for (const s of screens) $('#' + s).classList.toggle('hidden', s !== name);
  if (name !== 'cam') stopCam();
  render(name);
}
function go(name, from) {
  const entry = { s: name, from: from?.id || null };
  if (stack.length >= 5) { stack[stack.length - 1] = entry; history.replaceState({ s: name, d: stack.length - 1 }, ''); }
  else { stack.push(entry); history.pushState({ s: name, d: stack.length - 1 }, ''); }
  show(name);
  if (name === 'cam') startCam();
  const first = $('#' + name).querySelector('input, button:not(:disabled)');
  if (first) first.focus();
}
function backTo(name) {
  let i = stack.length - 1; while (i > 0 && stack[i].s !== name) i--;
  const n = stack.length - 1 - i; if (n > 0) history.go(-n);
}
window.addEventListener('popstate', e => {
  const d = Math.max(0, Math.min(e.state?.d ?? 0, stack.length - 1));
  const leaving = stack[d + 1];
  stack.length = d + 1;
  const name = stack[d].s;
  show(name);
  const want = leaving?.from && document.getElementById(leaving.from);
  const el = want && !want.closest('.hidden') ? want : $('#' + name).querySelector('button:not(:disabled), input');
  if (el) el.focus();
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-go]'); if (b) { go(b.dataset.go, b); return; }
  const c = e.target.closest('[data-cam]'); if (c) { camMode = c.dataset.cam; go('cam', c); }
});

/* ---------- busy + toast ---------- */
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.remove('hidden'); clearTimeout(tt); tt = setTimeout(() => t.classList.add('hidden'), 3000); }
function busy(m) { const b = $('#busy'); b.textContent = m || ''; b.classList.toggle('hidden', !m); }

/* ---------- AI server ---------- */
async function api(kind, payload) {
  const passcode = getPass();
  if (!passcode && kind !== 'barcode') throw { code: 'nopass' };
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 45000);
  try {
    const r = await fetch('api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, passcode, ...payload }), signal: ctl.signal });
    let j = null; try { j = await r.json(); } catch (e) {}
    if (r.status === 401) throw { code: 'badpass' };
    if (r.status === 404 || r.status === 405) throw { code: 'nosrv' };
    if (r.status === 503) throw { code: 'nocfg' };
    if (!r.ok) throw { message: j?.error || `Server error ${r.status}` };
    return j;
  } catch (e) {
    if (e?.name === 'AbortError') throw { message: 'That took too long. Try again.' };
    if (e instanceof TypeError) throw { message: 'No internet connection. Try again.' };
    throw e;
  } finally { clearTimeout(t); }
}
function aiErr(e) {
  if (e?.code === 'nopass' || e?.code === 'badpass') { toast(e.code === 'nopass' ? 'Set your AI passcode first' : 'Wrong AI passcode'); go('pass'); return; }
  if (e?.code === 'nosrv') return toast('AI is not set up yet. Finish the Vercel steps.');
  if (e?.code === 'nocfg') return toast('Add ANTHROPIC_API_KEY and APP_PASSCODE in Vercel');
  toast(e?.message || 'Something went wrong');
}

/* ---------- camera ---------- */
let camMode = 'meal', stream = null, scanTimer = null, camReq = 0;
const CAMH = { meal: 'Snap meal', label: 'Nutrition label', barcode: 'Barcode' };
async function startCam() {
  const id = ++camReq, msg = $('#camMsg'), snap = $('#snap');
  $('#camH').textContent = CAMH[camMode];
  snap.textContent = camMode === 'barcode' ? 'Scanning…' : 'Snap';
  snap.disabled = true;
  msg.textContent = 'Starting camera…';
  const gum = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
  if (!gum) { msg.textContent = 'Camera is not available. Use Type it instead.'; return; }
  try {
    const s = await gum({ video: true });
    if (id !== camReq || current() !== 'cam') { s.getTracks().forEach(t => t.stop()); return; }
    stream = s; const v = $('#video'); v.srcObject = s; await v.play().catch(() => {});
    msg.textContent = camMode === 'barcode' ? 'Hold the barcode close and steady' : camMode === 'label' ? 'Fill the view with the label' : 'Get the whole plate in view';
    if (camMode === 'barcode') startScan(); else { snap.disabled = false; snap.focus(); }
  } catch (e) {
    if (id !== camReq) return;
    msg.textContent = e?.name === 'NotAllowedError' ? 'Camera access was not allowed. Check Permissions in the app menu.' : e?.name === 'NotReadableError' ? 'The camera is busy. End the other capture and try again.' : 'Camera is not available here. It needs verified Developer Mode. Use Type it instead.';
  }
}
function stopCam() {
  camReq++; clearInterval(scanTimer); scanTimer = null;
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  const v = $('#video'); if (v) v.srcObject = null;
}
function frame(max) {
  const v = $('#video'); if (!v.videoWidth) return null;
  const s = Math.min(1, max / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * s); c.height = Math.round(v.videoHeight * s);
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); return c;
}
$('#snap').addEventListener('click', async () => {
  const c = frame(1024); if (!c) return toast('Camera is not ready yet');
  const image = c.toDataURL('image/jpeg', 0.85).split(',')[1];
  stopCam();
  busy(camMode === 'label' ? 'Reading the label…' : 'Looking at your meal…');
  try { const o = await api(camMode, { image }); busy(); review(camMode, o, camMode === 'label'); }
  catch (e) { busy(); aiErr(e); if (current() === 'cam') startCam(); }
});

/* barcode: built in detector when present, otherwise the bundled ZXing reader */
let zx = null;
function loadZx() {
  if (window.ZXing) return Promise.resolve(window.ZXing);
  return zx || (zx = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/zxing.min.js'; s.onload = () => ok(window.ZXing); s.onerror = () => { zx = null; no(new Error('Barcode reader failed to load')); }; document.head.appendChild(s); }));
}
async function startScan() {
  let detect;
  try {
    if ('BarcodeDetector' in window) {
      const bd = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
      detect = async () => { const r = await bd.detect($('#video')); return r[0]?.rawValue || ''; };
    } else {
      const Z = await loadZx(), reader = new Z.MultiFormatReader(), hints = new Map();
      hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
      hints.set(Z.DecodeHintType.TRY_HARDER, true); reader.setHints(hints);
      detect = async () => { const c = frame(800); if (!c) return ''; try { return reader.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(c)))).getText(); } catch (e) { return ''; } };
    }
  } catch (e) { $('#camMsg').textContent = 'Barcode reader is not available. Type the number in Type it.'; return; }
  let running = false;
  scanTimer = setInterval(async () => {
    if (running || current() !== 'cam') return; running = true;
    try { const code = String(await detect() || '').replace(/\D/g, ''); if (code.length >= 8) { stopCam(); await lookup(code); } }
    catch (e) {} finally { running = false; }
  }, 450);
}
async function lookup(code) {
  busy(`Looking up ${code}…`);
  try {
    const o = await api('barcode', { code }); busy();
    if (!o?.found) { toast('Not in the food database. Snap the label instead.'); if (current() === 'cam') { camMode = 'label'; startCam(); } return; }
    review('barcode', { items: [o], assumptions: `Barcode ${code}. Check the name matches.` }, true);
  } catch (e) { busy(); aiErr(e); }
}

/* ---------- review before adding ---------- */
let pending = null;
const clean = o => ({ name: String(o?.name || 'Food').slice(0, 60), portion: String(o?.portion || '').slice(0, 80), kcal: Math.max(0, n0(o?.kcal)), protein: Math.max(0, Math.round((+o?.protein || 0) * 10) / 10), carbs: Math.max(0, n0(o?.carbs)), fat: Math.max(0, n0(o?.fat)) });
function review(kind, o, perServing) {
  const items = (Array.isArray(o?.items) ? o.items : []).map(clean);
  if (!items.length) { toast(o?.assumptions || 'No food found. Try again.'); return; }
  pending = { kind, items, servings: 1, perServing, note: o?.assumptions || '' };
  if (current() === 'review') render('review'); else go('review');
}
function renderReview() {
  const p = pending; if (!p) return;
  const m = p.servings, t = p.items.reduce((a, i) => a + i.kcal * m, 0), pr = p.items.reduce((a, i) => a + i.protein * m, 0);
  $('#revH').textContent = `${fmt(t)} kcal · ${fmt(pr)} g protein`;
  $('#revList').innerHTML = (p.perServing ? `<button class="btn" id="revSrv"><span>Servings eaten</span><span>${m} (select to change)</span></button>` : '') +
    p.items.map((i, k) => `<button class="btn" data-pi="${k}" id="pi${k}"><span>${esc(i.name)}</span><span>${fmt(i.kcal * m)} · ${fmt(i.protein * m)}g</span></button>`).join('') +
    (p.note ? `<p class="meta">${esc(p.note)}</p>` : '');
}
$('#revList').addEventListener('click', e => {
  if (e.target.closest('#revSrv')) { const s = [1, 1.5, 2, 3, 0.5], i = s.indexOf(pending.servings); pending.servings = s[(i + 1) % s.length]; renderReview(); $('#revSrv').focus(); return; }
  const b = e.target.closest('[data-pi]'); if (b) { editing = { pending: +b.dataset.pi }; go('edit', b); }
});
$('#revFixGo').addEventListener('click', async () => {
  const t = $('#revFix').value.trim(); if (!t) return $('#revFix').focus();
  busy('Fixing…');
  try {
    const o = await api('text', { text: `${pending.items.map(i => `${i.name} (${i.portion})`).join(', ')}. Correction: ${t}` });
    busy(); $('#revFix').value = ''; const items = (o?.items || []).map(clean); if (items.length) { pending.items = items; pending.note = o.assumptions || ''; renderReview(); }
  } catch (e) { busy(); aiErr(e); }
});
$('#revAdd').addEventListener('click', () => {
  const p = pending; if (!p) return; const m = p.servings; let k = 0;
  for (const i of p.items) { const e = { id: newId(), date: today(), name: i.name, portion: m !== 1 ? `${m} x ${i.portion}` : i.portion, kcal: n0(i.kcal * m), protein: Math.round(i.protein * m * 10) / 10, carbs: n0(i.carbs * m), fat: n0(i.fat * m), src: p.kind, ts: Date.now() }; data.food.push(e); k += e.kcal; }
  if (save()) { pending = null; toast(`Added ${fmt(k)} kcal`); backTo('home'); }
});

/* ---------- type it ---------- */
$('#tGo').addEventListener('click', async () => {
  const txt = $('#tTxt').value.trim(), k = num($('#tK').value), p = num($('#tP').value), code = $('#tCode').value.replace(/\D/g, '');
  if (code.length >= 8) { $('#tCode').value = ''; return lookup(code); }
  if (k > 0 || p > 0) { $('#tK').value = $('#tP').value = ''; review('manual', { items: [{ name: txt || 'Food', kcal: k || 0, protein: p || 0 }] }, false); $('#tTxt').value = ''; return; }
  if (!txt) { toast('Type what you ate, calories, or a barcode'); return $('#tTxt').focus(); }
  busy('Estimating…');
  try { const o = await api('text', { text: txt }); busy(); $('#tTxt').value = ''; review('text', o, false); } catch (e) { busy(); aiErr(e); }
});

/* ---------- edit (pending item or logged entry) ---------- */
let editing = null;
const edTarget = () => editing?.pending != null ? pending?.items[editing.pending] : data.food.find(f => f.id === editing?.id);
function renderEdit() {
  const t = edTarget(); if (!t) return;
  $('#edH').textContent = editing.pending != null ? 'Edit before adding' : 'Edit entry';
  $('#eName').value = t.name; $('#eK').value = n0(t.kcal); $('#eP').value = Math.round(t.protein);
  $('#eDel').textContent = editing.pending != null ? 'Remove' : 'Delete';
}
$('#eSave').addEventListener('click', () => {
  const t = edTarget(); if (!t) return history.back();
  const k = num($('#eK').value), p = num($('#eP').value);
  if (k >= 0 && k !== n0(t.kcal) && t.kcal > 0) { const r = k / t.kcal; t.carbs = n0(t.carbs * r); t.fat = n0(t.fat * r); }
  t.name = $('#eName').value.trim() || t.name; t.kcal = n0(k || 0); t.protein = Math.round((p || 0) * 10) / 10;
  if (editing.pending == null && !save()) return;
  toast('Saved'); history.back();
});
$('#eDel').addEventListener('click', () => {
  if (editing.pending != null) { pending.items.splice(editing.pending, 1); if (!pending.items.length) { pending = null; toast('Removed'); backTo('add'); return; } toast('Removed'); history.back(); return; }
  const b = $('#eDel'); if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Select again'; return; }
  b.dataset.armed = ''; data.food = data.food.filter(f => f.id !== editing.id); if (save()) { toast('Deleted'); history.back(); }
});
$('#eFixGo').addEventListener('click', async () => {
  const t = $('#eFix').value.trim(), cur = edTarget(); if (!t || !cur) return $('#eFix').focus();
  busy('Fixing…');
  try { const o = clean(await api('fix', { entry: { name: $('#eName').value, portion: cur.portion, kcal: num($('#eK').value), protein: num($('#eP').value), carbs: cur.carbs, fat: cur.fat }, text: t })); busy(); $('#eFix').value = ''; Object.assign(cur, { portion: o.portion || cur.portion, carbs: o.carbs, fat: o.fat }); $('#eName').value = o.name; $('#eK').value = o.kcal; $('#eP').value = Math.round(o.protein); toast('Updated. Check it, then Save.'); $('#eSave').focus(); }
  catch (e) { busy(); aiErr(e); }
});
$('#list').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) { editing = { id: b.dataset.id }; go('edit', b); } });
$('#recent').addEventListener('click', e => { const b = e.target.closest('[data-rec]'); if (b) { const f = recentList[+b.dataset.rec]; review('manual', { items: [f] }, true); } });

/* ---------- body ---------- */
$('#bGo').addEventListener('click', () => {
  const d = today(), sv = $('#sIn').value.trim(), wv = num($('#wIn').value), o = { ...(data.days[d] || {}) };
  o.steps = sv === '' ? null : n0(num(sv));
  if ($('#wIn').value.trim() !== '') { if (!(wv >= 70 && wv <= 600)) { toast('Type your weight in pounds'); return $('#wIn').focus(); } o.weight = Math.round(wv * 10) / 10; }
  data.days[d] = o; if (save()) { toast('Saved'); history.back(); }
});

/* ---------- ask ---------- */
$('#qGo').addEventListener('click', async () => {
  const q = $('#qIn').value.trim(); if (!q) return $('#qIn').focus();
  const d = today(), t = sum(dayFood(d)), tg = target(d), P = tg.P;
  const wk = []; for (let i = 6; i >= 1; i--) { const x = addDays(d, -i), l = dayFood(x); if (l.length) { const s = sum(l); wk.push(`${x}: ${n0(s.k)} kcal, ${n0(s.p)} g protein`); } }
  const context = `His rules: 2450 kcal on 10k+ step days, 2200 on 5k to 9,999, under 5k it drops 50 kcal per 1,000 steps short (min 1950); a weekly weight check-in adds or removes calories to lose about 1.25 lb a week; floor 1500. Protein goal 180 g. Now: ${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}. Steps today: ${data.days[d]?.steps ?? 'not saved'}. Target today: ${tg.k} kcal. Eaten: ${n0(t.k)} kcal, ${n0(t.p)} g protein. Left: ${n0(tg.k - t.k)} kcal, ${Math.max(0, n0(PROT - t.p))} g protein. Foods today: ${dayFood(d).map(f => `${f.name} ${n0(f.kcal)} kcal ${n0(f.protein)} g`).join('; ') || 'none'}. Past days: ${wk.join('; ') || 'none'}. Trend weight: ${P.trend != null ? P.trend.toFixed(1) + ' lb' : 'none'}${P.last ? `, losing ${P.last.rate.toFixed(2)} lb a week` : ''}.`;
  const a = $('#ans'); a.textContent = 'Thinking…';
  try { const o = await api('ask', { question: q, context }); a.textContent = o?.text || 'No answer.'; $('#qIn').value = ''; }
  catch (e) { a.textContent = ''; aiErr(e); }
});

/* ---------- passcode ---------- */
$('#pGo').addEventListener('click', () => {
  const v = $('#pIn').value.trim(); if (!v) return $('#pIn').focus();
  try { localStorage.setItem(PKEY, v); toast('Passcode saved'); history.back(); setTimeout(() => syncSteps(true), 300); } catch (e) { toast('Could not save on the glasses'); }
});

/* ---------- render ---------- */
let recentList = [];
function render(name) {
  const d = today(), t = sum(dayFood(d)), tg = target(d), left = tg.k - t.k;
  if (name === 'home') {
    $('#kLeft').textContent = fmt(Math.abs(left)); $('#kLeft').classList.toggle('over', left < 0);
    $('#kLbl').textContent = left >= 0 ? `kcal left of ${fmt(tg.k)}` : `kcal over ${fmt(tg.k)}`;
    $('#kBar').style.width = Math.min(100, t.k / tg.k * 100) + '%'; $('#kBar').classList.toggle('over', left < 0);
    const pl = PROT - t.p;
    $('#pLeft').textContent = pl > 0 ? `${fmt(pl)} g` : 'Done'; $('#pLeft').classList.toggle('done', pl <= 0);
    $('#pLbl').textContent = pl > 0 ? 'protein left' : `${fmt(t.p)} g protein`;
    $('#kEat').textContent = fmt(t.k);
    $('#sub').textContent = tg.t + (tg.a ? `, check-in ${tg.a > 0 ? '+' : ''}${fmt(tg.a)}` : '');
  }
  if (name === 'add') {
    const seen = new Set(); recentList = [];
    for (let i = data.food.length - 1; i >= 0 && recentList.length < 4; i--) { const f = data.food[i], k = (f.name || '').toLowerCase(); if (f.name && !seen.has(k)) { seen.add(k); recentList.push({ name: f.name, portion: f.portion || '', kcal: f.kcal, protein: f.protein, carbs: f.carbs || 0, fat: f.fat || 0 }); } }
    $('#recent').innerHTML = recentList.map((f, i) => `<button class="btn" data-rec="${i}" id="rec${i}"><span>${esc(f.name)}</span><span>${fmt(f.kcal)} · ${fmt(f.protein)}g</span></button>`).join('');
  }
  if (name === 'review') renderReview();
  if (name === 'edit') renderEdit();
  if (name === 'log') {
    const l = dayFood(d);
    $('#logH').textContent = `Today: ${fmt(t.k)} kcal, ${fmt(t.p)} g protein`;
    $('#list').innerHTML = l.length ? l.slice().reverse().map(f => `<button class="btn" data-id="${esc(f.id)}" id="li_${esc(f.id)}"><span>${esc(f.name || 'Food')}</span><span>${fmt(f.kcal)} · ${fmt(f.protein)}g</span></button>`).join('') : '<p class="meta">Nothing logged today.</p>';
  }
  if (name === 'body') {
    $('#sIn').value = data.days[d]?.steps ?? ''; $('#wIn').value = data.days[d]?.weight ?? '';
    const P = tg.P;
    $('#bInfo').textContent = (syncInfo ? syncInfo + ' ' : '') + `Target ${fmt(tg.k)} kcal. ${tg.t}. ` + (P.trend == null ? 'Weigh in each morning after the bathroom.' : `Trend ${P.trend.toFixed(1)} lb.` + (P.last ? ` Losing ${P.last.rate.toFixed(2)} lb a week.` : ' First check-in after 14 days of weigh-ins and food logs.'));
  }
  if (name === 'pass') { $('#pIn').value = ''; $('#pInfo').textContent = getPass() ? 'A passcode is saved. Type a new one to replace it.' : 'Typed once, then saved on these glasses.'; }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopCam(); else { render(current()); if (current() === 'cam') startCam(); } });

/* ---------- steps from iPhone (Shortcut sends them to the server) ---------- */
let lastSync = 0, syncInfo = '';
async function syncSteps(force) {
  const passcode = getPass(); if (!passcode || (!force && Date.now() - lastSync < 60000)) return;
  lastSync = Date.now();
  try {
    const r = await fetch('api/health', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'get', passcode }) });
    if (!r.ok) { syncInfo = r.status === 503 ? 'Step sync is not set up yet.' : ''; return; }
    const j = await r.json(), cut = addDays(today(), -60); let changed = false;
    for (const [d, s] of Object.entries(j.days || {})) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < cut || d > today() || !(s >= 0)) continue;
      const o = data.days[d] || {};
      if (o.steps == null || s > o.steps) { data.days[d] = { ...o, steps: s, ssrc: 'health' }; changed = true; }
    }
    const at = j.at?.[today()];
    syncInfo = at ? `Steps from iPhone at ${new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}.` : 'No steps from iPhone yet today.';
    if (changed) save();
    if (changed || current() === 'body') render(current());
  } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncSteps(); });

history.replaceState({ s: 'home', d: 0 }, '');
show('home');
$('#goAdd').focus();
syncSteps(true);
})();

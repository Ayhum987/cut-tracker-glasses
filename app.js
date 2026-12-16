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
const PROT = 180, GOAL = 1.25, FLOOR = 1500, KEY = 'cut_glasses_v1';

/* storage */
let data = { food: [], days: {} };
try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); data.food = Array.isArray(o.food) ? o.food : []; data.days = o.days && typeof o.days === 'object' ? o.days : {}; } catch (e) {}
function save() {
  const cut = addDays(today(), -60);
  data.food = data.food.filter(f => f.date >= cut);
  try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { toast('Could not save on the glasses'); return false; }
}

/* targets: same rules as the phone tracker */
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
    checks.push({ c, adj: na, rate }); adj = na; P.last = { rate, adj: na, c };
  }
  P.adjOn = d => { let a = 0; for (const k of checks) if (k.c <= d) a = k.adj; return a; };
  return P;
}
function target(d) { const P = plan(), b = baseTarget(data.days[d]?.steps), a = P.adjOn(d); return { k: Math.max(FLOOR, b.k + a), t: b.t, a, P }; }

/* screens and Back (browser history) */
const screens = ['home', 'add', 'steps', 'weight', 'log'];
let opener = null;
function show(name) {
  for (const s of screens) $('#' + s).classList.toggle('hidden', s !== name);
  render(name);
}
function go(name, from) {
  opener = from ? from.dataset.go || from.id : null;
  history.pushState({ s: name, from: opener }, '');
  show(name);
  const first = $('#' + name).querySelector('input, button');
  if (first) first.focus();
}
window.addEventListener('popstate', e => {
  const name = e.state?.s || 'home';
  armed = null;
  show(name);
  const want = name === 'home' && opener ? document.querySelector(`[data-go="${opener}"]`) : null;
  const el = want || $('#' + name).querySelector('button, input');
  if (el) el.focus();
});

/* render */
function render(name) {
  const d = today(), t = sum(dayFood(d)), tg = target(d), left = tg.k - t.k;
  if (name === 'home') {
    $('#kLeft').textContent = fmt(Math.abs(left));
    $('#kLeft').classList.toggle('over', left < 0);
    $('#kLbl').textContent = left >= 0 ? `kcal left of ${fmt(tg.k)}` : `kcal over ${fmt(tg.k)}`;
    $('#kBar').style.width = Math.min(100, t.k / tg.k * 100) + '%';
    $('#kBar').classList.toggle('over', left < 0);
    const pl = PROT - t.p;
    $('#pLeft').textContent = pl > 0 ? `${fmt(pl)} g` : 'Done';
    $('#pLeft').classList.toggle('done', pl <= 0);
    $('#pLbl').textContent = pl > 0 ? 'protein left' : `${fmt(t.p)} g protein`;
    $('#tgt').textContent = fmt(t.k);
    $('#tgt').nextElementSibling.textContent = 'kcal eaten';
    $('#sub').textContent = tg.t + (tg.a ? `, check-in ${tg.a > 0 ? '+' : ''}${fmt(tg.a)}` : '');
  }
  if (name === 'add') {
    const seen = new Set(), rec = [];
    for (let i = data.food.length - 1; i >= 0 && rec.length < 6; i--) { const f = data.food[i], k = (f.name || '').toLowerCase(); if (f.name && !seen.has(k)) { seen.add(k); rec.push(f); } }
    $('#recent').innerHTML = rec.length ? rec.map((f, i) => `<button class="btn" data-rec="${i}"><span>${esc(f.name)}</span><span>${fmt(f.kcal)} · ${fmt(f.protein)}g</span></button>`).join('') : '<p class="meta">Foods you add show up here for one tap adding next time.</p>';
    $('#recent').onclick = e => { const b = e.target.closest('[data-rec]'); if (b) { const f = rec[+b.dataset.rec]; addFood(f.name, f.kcal, f.protein); } };
  }
  if (name === 'steps') { const s = data.days[d]?.steps; $('#sIn').value = s ?? ''; $('#sInfo').textContent = `Today's target: ${fmt(tg.k)} kcal. ${tg.t}.`; }
  if (name === 'weight') {
    const w = data.days[d]?.weight; $('#wIn').value = w ?? '';
    const P = tg.P;
    $('#wInfo').textContent = P.trend == null ? 'Weigh in every morning after the bathroom, before eating.' : `Trend ${P.trend.toFixed(1)} lb.` + (P.last ? ` Last check-in: ${P.last.rate >= 0 ? 'losing' : 'gaining'} ${Math.abs(P.last.rate).toFixed(2)} lb a week.` : ' First check-in after 14 days of weigh-ins and food logs.');
  }
  if (name === 'log') {
    const l = dayFood(d);
    $('#logH').textContent = `Today: ${fmt(t.k)} kcal, ${fmt(t.p)} g protein`;
    $('#list').innerHTML = l.length ? l.slice().reverse().map(f => `<button class="btn" data-del="${esc(f.id)}"><span>${esc(f.name || 'Food')}</span><span>${fmt(f.kcal)} · ${fmt(f.protein)}g</span></button>`).join('') + '<p class="meta">Select an item twice to delete it.</p>' : '<p class="meta">Nothing logged today.</p>';
  }
}

/* actions */
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.remove('hidden'); clearTimeout(tt); tt = setTimeout(() => t.classList.add('hidden'), 2500); }
const num = v => parseFloat(String(v).replace(/[^\d.]/g, ''));
function addFood(name, k, p) {
  const kcal = n0(k), protein = Math.round((+p || 0) * 10) / 10;
  if (!(kcal > 0) && !(protein > 0)) { toast('Type the calories first'); $('#fK').focus(); return; }
  data.food.push({ id: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), date: today(), name: String(name || 'Food').trim().slice(0, 60) || 'Food', kcal, protein, ts: Date.now() });
  if (!save()) return;
  $('#fName').value = $('#fK').value = $('#fP').value = '';
  toast(`Added ${fmt(kcal)} kcal`);
  history.back();
}
$('#addGo').addEventListener('click', () => addFood($('#fName').value, num($('#fK').value), num($('#fP').value)));
$('#sGo').addEventListener('click', () => {
  const v = $('#sIn').value.trim(), d = today();
  data.days[d] = { ...(data.days[d] || {}), steps: v === '' ? null : n0(num(v)) };
  if (save()) { toast(v === '' ? 'Steps cleared' : `Saved ${fmt(num(v))} steps`); history.back(); }
});
$('#wGo').addEventListener('click', () => {
  const v = num($('#wIn').value), d = today();
  if (!(v >= 70 && v <= 600)) { toast('Type your weight in pounds'); $('#wIn').focus(); return; }
  data.days[d] = { ...(data.days[d] || {}), weight: Math.round(v * 10) / 10 };
  if (save()) { toast(`Saved ${v.toFixed(1)} lb`); history.back(); }
});
let armed = null;
$('#list').addEventListener('click', e => {
  const b = e.target.closest('[data-del]'); if (!b) return;
  if (armed !== b.dataset.del) { armed = b.dataset.del; b.firstElementChild.textContent = 'Select again to delete'; return; }
  data.food = data.food.filter(f => f.id !== armed); armed = null;
  if (save()) { toast('Deleted'); render('log'); const f = $('#list').querySelector('button'); (f || document.body).focus(); if (!f) history.back(); }
});
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go, b)));
document.addEventListener('visibilitychange', () => { if (!document.hidden) { const cur = screens.find(s => !$('#' + s).classList.contains('hidden')) || 'home'; render(cur); } });

show('home');
$('[data-go="add"]').focus();
})();

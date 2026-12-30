'use strict';
const C = Calc, $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const STATUS = { good: 'Good', ok: 'Okay', off: 'Off day' };
const REASONS = ['Ate out', 'Late snacking', 'Big portions', 'Sweet things', 'Tired', 'Stressed'];
const ACTIVE = [[1.2, 'Mostly sitting, little training'], [1.375, 'Train 1 to 3 times a week'], [1.55, 'Train 3 to 5 times a week'], [1.725, 'Train hard most days']];

/* ---- storage: the phone keeps it; a browser (for testing) keeps it in memory ---- */
const bridge = window.Phone || (() => {
  const m = {};
  return { all: () => JSON.stringify(m), put: (k, i, j) => { (m[k] = m[k] || {})[i] = JSON.parse(j); }, remove: (k, i) => { if (m[k]) m[k][i] = { gone: true }; }, saveCopy() {}, restoreCopy() {}, scan() {}, lookup() {}, secret() {}, dropPicture() {}, home: () => JSON.stringify(window.fakeHome || { state: 'none' }), homeConnect() {}, homeCancel() {}, homeSync() {}, homeLeave() {}, picture: id => (window.fakePictures || {})[id] || '', version: () => 'test' };
})();
let db = {};
const reload = () => { db = JSON.parse(bridge.all()); };
const get = (k, i) => { const o = (db[k] || {})[i]; return o && !o.gone ? o : null; };
const list = k => Object.entries(db[k] || {}).filter(([, o]) => o && !o.gone).map(([id, o]) => ({ id, ...o }));
const put = (k, i, o) => { (db[k] = db[k] || {})[i] = o; bridge.put(k, i, JSON.stringify(o)); };
const drop = (k, i) => { if (db[k]) db[k][i] = { gone: true }; bridge.remove(k, i); };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function seed() {
  if (get('meta', 'seeded')) return;
  const start = { Push: ['Bench press', 'Overhead press'], Pull: ['Row', 'Pull-down'], Legs: ['Squat', 'Deadlift'], Conditioning: [], Walk: [] };
  Object.entries(start).forEach(([name, ex], i) => put('workouts', name.toLowerCase(), { name, ex, n: i, seed: true }));
  put('meta', 'seeded', { yes: true, seed: true });
}
/* Runs came later: give existing copies of the app a Run workout and distance on Walk, once. */
function addRuns() {
  if (get('meta', 'runs')) return;
  const all = list('workouts'), run = all.find(w => /^run/i.test(w.name)), walk = all.find(w => /^walk/i.test(w.name)), set = w => { const { id, ...o } = w; put('workouts', id, { ...o, track: true, ...(o.t > 1 ? {} : { seed: true }) }); };
  if (run) set(run); else put('workouts', 'run', { name: 'Run', ex: [], n: 3.5, track: true, seed: true });
  if (walk) set(walk);
  put('meta', 'runs', { yes: true, seed: true });
}
const daysMap = () => Object.fromEntries(list('days').map(d => [d.id, d]));
const sessions = () => list('sessions').sort((a, b) => a.date === b.date ? (a.id < b.id ? 1 : -1) : a.date < b.date ? 1 : -1);
const workouts = () => list('workouts').sort((a, b) => a.n - b.n);
const weights = () => list('weights').map(w => ({ d: w.id, kg: w.kg })).sort((a, b) => a.d < b.d ? -1 : 1);
const waists = () => list('waists').map(w => ({ d: w.id, cm: w.cm })).sort((a, b) => a.d < b.d ? -1 : 1);

const nice = (k, o = { weekday: 'long', day: 'numeric', month: 'long' }) => C.parse(k).toLocaleDateString('en-GB', o);
const ago = k => { const n = C.gap(k, C.today()); return n === 0 ? 'today' : n === 1 ? 'yesterday' : n < 7 ? n + ' days ago' : nice(k, { day: 'numeric', month: 'short' }); };

/* ---- the barbell: one plate a day, the better the day the bigger the plate ---- */
function barbell(mon) {
  const days = daysMap(), now = C.today(), H = { good: 112, ok: 80, off: 48 };
  let g = '<rect class="bar" x="0" y="59" width="340" height="7" rx="3.5"/><rect class="collar" x="20" y="48" width="8" height="29" rx="2"/><rect class="collar" x="312" y="48" width="8" height="29" rx="2"/>', b = '';
  for (let i = 0; i < 7; i++) {
    const k = C.add(mon, i), s = (days[k] || {}).s, x = 38 + i * 38.5, h = H[s] || 0, future = k > now;
    if (h) g += `<rect class="p-${s}" x="${x}" y="${62.5 - h / 2}" width="33" height="${h}" rx="6"/><rect class="shine" x="${x + 6}" y="${62.5 - h / 2 + 8}" width="3" height="${h - 16}" rx="1.5"/>`;
    else g += `<rect class="slot${k === now ? ' now' : ''}" x="${x}" y="38.5" width="33" height="48" rx="6"/>`;
    b += `<button data-act="day" data-k="${k}" ${future ? 'disabled' : ''} class="${k === now ? 'now' : ''}" aria-label="${esc(nice(k))}, ${s ? STATUS[s] : 'not marked'}">${nice(k, { weekday: 'short' })}</button>`;
  }
  return `<div class="barbell"><svg viewBox="0 0 340 125" aria-hidden="true">${g}</svg><div class="names">${b}</div></div>`;
}
const choices = (k, s) => `<div class="choices">${Object.entries(STATUS).map(([v, t]) => `<button class="c-${v}" data-act="mark" data-k="${k}" data-v="${v}" aria-pressed="${s === v}">${t}</button>`).join('')}</div>`;
const reasons = (k, d) => !d || d.s === 'good' ? '' : `<div class="why"><p>What threw you off? Skip it if you like.</p><div class="chips">${REASONS.map(r => `<button data-act="why" data-k="${k}" data-v="${r}" aria-pressed="${(d.why || []).includes(r)}">${r}</button>`).join('')}</div></div>`;

function trainChips(k) {
  const done = sessions().filter(s => s.date === k);
  return `<div class="train">${workouts().map(w => { const s = done.find(x => x.w === w.id); return `<button data-act="${s ? 'open-session' : 'quick'}" data-id="${s ? s.id : w.id}" data-k="${k}" aria-pressed="${!!s}">${esc(w.name)}${s ? '<span>Done</span>' : ''}</button>`; }).join('')}</div>`;
}

const screens = {
  today() {
    const now = C.today(), d = get('days', now), mon = C.monday(now), w = C.weekCounts(daysMap(), sessions(), mon), draft = get('meta', 'draft'), pts = weights(), last = pts[pts.length - 1];
    return `<div class="cols"><section class="main"><p class="date">${nice(now)}</p><h1>${d ? { good: 'Good day. Done.', ok: 'Okay day. Done.', off: 'Off day. Done.' }[d.s] : 'How did today go?'}</h1>
      ${barbell(mon)}${choices(now, d && d.s)}${reasons(now, d)}
      <p class="sum"><b>${plural(w.good, 'good day')}</b> and <b>${plural(w.workouts, 'workout')}</b> this week</p></section>
      <section class="side">${draft ? `<button class="resume" data-act="resume"><b>Carry on with ${esc(draft.name)}</b><span>You left it unfinished ${ago(draft.date)}</span></button>` : ''}
      <h2>Trained today?</h2><p class="hint">One tap logs it. Tap it again to add weights or a note.</p>${trainChips(now)}
      ${fastBlock()}
      <h2>Weight</h2>${weighRow()}${last ? `<p class="hint">Last: ${last.kg} kg, ${ago(last.d)}</p>` : '<p class="hint">Weigh yourself whenever you like. Once or twice a week is plenty.</p>'}</section></div>${eatenBlock(now)}`;
  },
  workouts() {
    const all = sessions();
    return `<h1>Workouts</h1><div class="cols"><section><ul class="rows">${workouts().map(w => { const l = all.find(s => s.w === w.id); return `<li><button data-act="start" data-id="${w.id}"><b>${esc(w.name)}</b><span>${w.ex.length ? plural(w.ex.length, 'exercise') : w.track ? 'Distance and time' : 'No exercises listed'}${l ? ', last done ' + ago(l.date) : ''}</span></button><button class="quiet" data-act="edit" data-id="${w.id}" aria-label="Edit ${esc(w.name)}">Edit</button></li>`; }).join('')}</ul>
      <button class="btn" data-act="edit" data-id="">Add a workout</button></section>
      <section><h2>What you've done</h2>${all.length ? `<ul class="rows">${all.slice(0, 40).map(s => `<li><button data-act="open-session" data-id="${s.id}"><b>${esc(s.name)}</b><span>${nice(s.date, { weekday: 'short', day: 'numeric', month: 'short' })}${setCount(s) ? ', ' + plural(setCount(s), 'set') : ''}${runText(s)}${s.note ? ', ' + esc(s.note) : ''}</span></button></li>`).join('')}</ul>` : '<p class="hint">Nothing logged yet. Tap a workout to start one, or use the one-tap buttons on Today.</p>'}</section></div>`;
  },
  scan() {
    const f = foods();
    return `<h1>Check before you buy</h1><div class="cols"><section>${pairWith ? `<div class="resume still"><b>Comparing with ${esc(get('foods', pairWith).name)}</b><span>Scan or choose the other product.</span><button class="quiet" data-act="pair-stop">Stop comparing</button></div>` : ''}
      <button class="btn wide" data-act="scan">Scan a barcode</button><button class="btn plain wide" data-act="photo">Photograph a label</button><button class="btn plain wide" data-act="eat-add">Everyday foods without a barcode</button>
      <form class="inline" data-form="code"><input inputmode="numeric" name="v" maxlength="14" aria-label="Barcode number" placeholder="Or type the barcode number"><button class="btn plain">Look up</button></form>
      <p class="hint">Looking doesn't add anything to your day. New barcodes need a signal. Labels and anything you've checked before work offline.</p></section>
      <section><h2>Checked before</h2>${f.length ? `${f.length > 6 ? `<input data-find aria-label="Search products" placeholder="Search" value="${esc(find)}">` : ''}<div id="found">${foodList()}</div>` : '<p class="hint">Products you check are kept here, ready for next time.</p>'}</section></div>`;
  },
  calendar() {
    const now = C.today(), first = month || now.slice(0, 7) + '-01', days = daysMap(), all = sessions(), start = C.monday(first), ym = first.slice(0, 7);
    let cells = '', n = { good: 0, ok: 0, off: 0 };
    for (let i = 0; i < 42; i++) {
      const k = C.add(start, i), inside = k.slice(0, 7) === ym;
      if (i % 7 === 0 && i > 27 && k.slice(0, 7) > ym) break;
      if (!inside) { cells += '<span></span>'; continue; }
      const s = (days[k] || {}).s, t = all.some(x => x.date === k); if (s) n[s]++;
      cells += `<button data-act="day" data-k="${k}" ${k > now ? 'disabled' : ''} class="${k === now ? 'now' : ''}" aria-label="${esc(nice(k))}, ${s ? STATUS[s] : 'not marked'}${t ? ', trained' : ''}"><i class="${s ? 'p-' + s : ''}"></i><em>${+k.slice(8)}</em>${t ? '<u></u>' : ''}</button>`;
    }
    const m = all.filter(s => s.date.slice(0, 7) === ym).length;
    return `<div class="monthbar"><button data-act="month" data-v="-1" aria-label="Earlier month">‹</button><h1>${nice(first, { month: 'long', year: 'numeric' })}</h1><button data-act="month" data-v="1" aria-label="Later month" ${ym >= now.slice(0, 7) ? 'disabled' : ''}>›</button></div>
      <div class="cal"><b>Mon</b><b>Tue</b><b>Wed</b><b>Thu</b><b>Fri</b><b>Sat</b><b>Sun</b>${cells}</div>
      <p class="key"><span><i class="p-good"></i>Good, ${n.good}</span><span><i class="p-ok"></i>Okay, ${n.ok}</span><span><i class="p-off"></i>Off day, ${n.off}</span><span><u></u>Trained, ${m}</span></p><p class="hint">Tap any day to change it. Blank days don't count against you.</p>`;
  },
  health() {
    const p = get('meta', 'profile'), pts = weights(), tr = C.trend(pts), now = C.today(), cur = tr[tr.length - 1], rate = C.weeklyRate(pts, now), wa = waists(), lw = wa[wa.length - 1];
    let head = '<p class="hint">Add your first weight to start the line.</p>';
    if (cur) {
      let r = 'A few more weigh-ins, spread over ten days or more, will show which way you are heading.';
      if (rate !== null) r = Math.abs(rate) < 0.1 ? 'Holding steady over the last four weeks.' : `${rate < 0 ? 'Down' : 'Up'} about ${C.round(Math.abs(rate))} kg a week over the last four weeks.`;
      head = `<p class="big">${C.round(cur.t)}<small>kg, smoothed</small></p><p>${r}</p>${rate !== null && rate < -1.05 ? '<p class="note">That is faster than the usual guide of 0.5 to 1 kg a week. The first week or two is often water. If it carries on, eat a bit more, and see your GP if you are not trying to lose this much.</p>' : ''}`;
    }
    let body = '';
    if (!p) body = '<section class="need"><h2>Your details</h2><p>Add your height, year of birth and sex once, and this page works out your body mass index, waist ratio and energy use.</p><button class="btn" data-act="profile">Add my details</button></section>';
    else {
      if (cur) {
        const b = C.bmi(cur.t, p.cm), c = C.cuts(p.lower), x = v => Math.max(0, Math.min(100, (v - 15) / 25 * 100)), h2 = (p.cm / 100) ** 2;
        body += `<section><h2>Body mass index</h2><p class="big">${C.round(b)}<small>${C.bmiBand(b, p.lower)}</small></p>
          <div class="scale" aria-hidden="true"><s style="left:${x(c[0])}%;width:${x(c[1]) - x(c[0])}%"></s><b style="left:${x(b)}%"></b><em style="left:${x(c[0])}%">${c[0]}</em><em style="left:${x(c[1])}%">${c[1]}</em></div>
          <p class="hint">Healthy for your height is about ${Math.ceil(c[0] * h2)} to ${Math.floor((c[1] - .1) * h2)} kg. This compares weight with height and can't tell muscle from fat, so it can read high if you lift.</p></section>`;
        const e = C.energy(cur.t, p.cm, +now.slice(0, 4) - p.born, p.sex, p.active);
        body += `<section><h2>Energy you use in a day</h2><p class="big">${e.low.toLocaleString('en-GB')} to ${e.high.toLocaleString('en-GB')}<small>calories</small></p><p class="hint">An estimate from your weight, height, age and activity. It's for judging portions, not a target.</p></section>`;
      }
      const ratio = lw ? lw.cm / p.cm : null;
      body += `<section><h2>Waist against height</h2>${ratio ? `<p class="big">${ratio.toFixed(2)}<small>${C.waistBand(ratio)}</small></p><p class="hint">Aim for under half your height, which is ${C.round(p.cm / 2)} cm for you. Last measured ${lw.cm} cm, ${ago(lw.d)}.</p>` : '<p class="hint">Measure midway between the bottom of your ribs and the top of your hips, breathing out naturally.</p>'}
        <form class="inline" data-form="waist"><input inputmode="decimal" name="v" aria-label="Waist in centimetres" placeholder="Waist"><span>cm</span><button class="btn">Save</button></form></section>`;
    }
    const lf = Object.entries(C.lifts(sessions())).sort((a, b) => a[1][a[1].length - 1].d < b[1][b[1].length - 1].d ? 1 : -1);
    const strength = `<section><h2>Strength</h2>${lf.length ? `<ul class="lifts">${lf.map(([n, l]) => { const a = l[0].max, z = l[l.length - 1].max, d = C.round(z - a); return `<li><div><b>${esc(n)}</b><span>${l.length < 2 ? 'First record' : d === 0 ? 'Same as when you started' : (d > 0 ? 'Up ' : 'Down ') + Math.abs(d) + ' kg since ' + nice(l[0].d, { day: 'numeric', month: 'short' })}</span></div>${spark(l.map(x => x.max))}<strong>${Math.round(z)} kg</strong></li>`; }).join('')}</ul><p class="hint">The most you could probably lift once, worked out from sets of 12 reps or fewer.</p>` : '<p class="hint">Add weights and reps to a workout and your progress on each lift shows here.</p>'}</section>`;
    return `<h1>Health</h1><div class="cols"><section class="weightcard"><h2>Weight</h2>${head}${pts.length > 1 ? chart(tr) : ''}${weighRow()}${pts.length ? '<button class="quiet" data-act="weights">See every weigh-in</button>' : ''}</section><div>${body}</div></div>
      <div class="cols"><section><h2>What your numbers say</h2>${insightsBlock(now)}</section><div>${strength}<section><h2>Runs and walks</h2>${runsBlock(now)}</section><section><h2>Progress pictures</h2><p class="hint">${plural(pics().length, 'picture')}. They stay out of your gallery and Google Photos.</p><button class="btn plain wide" data-act="pics">Open pictures</button></section></div></div>
      <section class="foot" id="homebox">${homeBlock()}</section>
      <section class="foot">${p ? '<button class="quiet" data-act="profile">Change my details</button>' : ''}<button class="quiet" data-act="copy">Save or restore a copy</button><p class="hint">These are estimates for spotting patterns, not medical advice. Version ${esc(bridge.version())}.</p></section>`;
  }
};
/* ---- food: look before you buy, never logged ---- */
let pairWith = null, find = '', shot = null;
const foods = () => list('foods').sort((a, b) => (b.seen || 0) - (a.seen || 0));
const kc = f => { if (f.n.kcal === undefined) return 'Calories missing'; const a = amountOf(f); return `${Math.round(f.n.kcal * a.g / 100)} calories in ${a.text}`; };
/* Any food: one you've checked, or an everyday one. Borrowed pieces come from the typical food it was matched to. */
const foodOf = id => { const e = Everyday.find(x => x.id === id); if (e) return { ...e, src: 'typical', everyday: true }; const f = get('foods', id); if (!f) return null; const m = f.like && Everyday.find(x => x.id === f.like); return { ...f, id, pieces: m ? m.pieces : undefined }; };
function amountOf(f) {
  const saved = get('amounts', f.id) || {}, list = Amounts.units(f, saved.count), d = Amounts.usual(list, f), u = list.find(x => x.id === saved.u) || list.find(x => x.id === d.u), q = saved.u === u.id && saved.q > 0 ? saved.q : u.id === d.u ? d.q : 1;
  return { u, q, list, count: saved.count, g: u.g * q, text: Amounts.describe(u, q, f.per) };
}
const setAmount = (id, o) => { const { t, ...old } = get('amounts', id) || {}; put('amounts', id, { ...old, ...o }); };
const foodList = () => { const q = find.trim().toLowerCase(), f = foods().map(x => foodOf(x.id)).filter(x => x.id !== pairWith && (x.name + ' ' + (x.brand || '')).toLowerCase().includes(q)).slice(0, 60); return f.length ? `<ul class="rows">${f.map(x => `<li><button data-act="food" data-id="${x.id}"><b>${esc(x.name)}</b><span>${x.brand ? esc(x.brand) + ', ' : ''}${kc(x)}</span></button></li>`).join('')}</ul>` : '<p class="hint">No match.</p>'; };
const fmt = (k, v) => v === undefined ? 'Not given' : k === 'kcal' ? String(Math.round(v)) : C.round(v, v < 1 ? 2 : 1) + ' g';
const uses = () => { const p = get('meta', 'profile'), t = C.trend(weights()), w = t[t.length - 1]; return p && w ? C.energy(w.t, p.cm, +C.today().slice(0, 4) - p.born, p.sex, p.active).day : null; };
function shareOfDay(kcal) { const e = uses(); if (!e) return '<button class="quiet flat" data-act="to-health">Add your details to see your daily share</button>'; const p = kcal / e; return p < 0.03 ? 'Hardly any of what you use in a day' : p < 0.075 ? 'Under a tenth of what you use in a day' : p > 1.12 ? 'More than you use in a day' : `About ${Amounts.part(p)} of what you use in a day`; }
let eatFor = null, fromAdd = false;
function openFood(id) {
  if (pairWith && pairWith !== id && foodOf(pairWith)) return compareSheet(pairWith, id);
  const f = get('foods', id); if (f) put('foods', id, { ...f, seen: Date.now() }); foodSheet(id);
}
const sourceLine = f => f.src === 'mine' ? 'Your own figures, taken from the packet.' : f.src === 'typical' ? 'Typical figures for this kind of food. Yours may differ a little.' : 'Figures from Open Food Facts, which volunteers fill in. The packet is the final word.';
function foodSheet(id) {
  const f = foodOf(id), top = headRow(esc(f.name)) + `<p class="hint">${[f.brand, f.size].filter(Boolean).map(esc).join(', ')}</p>`;
  if (f.n.kcal === undefined) {
    const m = Amounts.like(f.name, Everyday);
    return open(top + `<p>The database has this product but no figures for it.${m ? ` ${esc(m.name)} is much the same whatever the brand, so typical figures will do.` : ''}</p>
      ${m ? `<button class="btn wide" data-act="typical" data-id="${id}" data-like="${m.id}">Use typical figures for ${esc(m.name.toLowerCase())}</button>` : ''}<button class="btn wide ${m ? 'plain' : ''}" data-act="photo" data-id="${id}">Photograph the label</button><button class="btn plain wide" data-act="figures" data-id="${id}">Type the figures</button><button class="quiet danger" data-act="food-drop" data-id="${id}">Delete</button>`);
  }
  const a = amountOf(f), n = Amounts.scale(f.n, a.g), bad = f.src === 'typical' ? [] : Label.check(f.n), band = k => Label.band(k, f.n[k], f.per), size = Amounts.pack(f.size), day = eatFor || C.today();
  open(top + `<div class="answer"><p class="big">${Math.round(n.kcal)}<small>calories</small></p><p class="for">in ${esc(a.text)}</p><p>${shareOfDay(n.kcal)}</p></div>
    ${bad.length ? `<p class="note">These figures don't add up. ${esc(bad[0])} Trust the packet, and correct them if you can.</p>` : ''}
    <div class="said">${Amounts.verdict(f.n, n, band).map(v => `<p class="${v.bad ? 'bad' : 'fine'}">${esc(v.text)}</p>`).join('')}</div>
    <h3 class="tight">How much?</h3><div class="chips amounts">${a.list.map(u => `<button data-act="unit" data-id="${id}" data-v="${u.id}" aria-pressed="${u.id === a.u.id}">${esc(Amounts.chip(u))}</button>`).join('')}</div>
    ${a.u.kind === 'exact' ? `<div class="stepper"><label><input inputmode="decimal" data-exact="${id}" value="${Math.round(a.q)}" aria-label="Weight">${f.per === 'ml' ? 'millilitres' : 'grams'}</label></div>` : `<div class="stepper"><button data-act="less" data-id="${id}" aria-label="Less">−</button><b>${esc(a.text)}</b><button data-act="more" data-id="${id}" aria-label="More">+</button></div>`}
    ${a.u.kind === 'rough' ? '<p class="hint">A rough guide. Part of the pack is more exact when you know it.</p>' : ''}${size && a.u.id !== 'each' && !f.pieces ? `<form class="inline" data-form="count"><input inputmode="numeric" name="v" maxlength="3" value="${a.count || ''}" aria-label="How many in the pack" placeholder="How many in the pack?"><button class="btn plain">Count them</button></form>` : ''}
    <div class="do"><button class="btn" data-act="eat" data-id="${id}">${day === C.today() ? 'Add to today' : 'Add to ' + nice(day, { weekday: 'long' })}</button><button class="btn plain" data-act="pair" data-id="${id}">Compare</button></div>
    <ul class="plain">${['sugar', 'salt', 'sat', 'fat', 'fibre', 'protein'].map(k => { const b = band(k); return `<li><span><b>${Label.NAMES[k] === 'Saturates' ? 'Saturated fat' : Label.NAMES[k]}</b>${b ? `<em class="t-${b}">${b}</em>` : ''}</span><span>${Amounts.words(k, n[k])}</span></li>`; }).join('')}</ul>
    <details><summary>Exact figures in 100 ${f.per}</summary><table class="facts">${Label.KEYS.map(k => `<tr class="${k === 'sat' || k === 'sugar' ? 'sub' : ''}"><th scope="row">${Label.NAMES[k]}</th><td>${fmt(k, f.n[k])}</td></tr>`).join('')}</table></details>
    <p class="hint">${sourceLine(f)} Low, medium and high are the UK food label bands. A day's limit is for an average adult.</p>
    ${f.everyday ? '' : `<div class="actions"><button class="quiet" data-act="photo" data-id="${id}">Correct from a photo</button><button class="quiet" data-act="figures" data-id="${id}">Type corrections</button><button class="quiet danger" data-act="food-drop" data-id="${id}">Delete</button></div>`}`);
  shot = { id, food: true };
}
function compareSheet(a, b) {
  const A = foodOf(a), B = foodOf(b); pairWith = null; const known = A.n.kcal !== undefined && B.n.kcal !== undefined;
  const short = f => esc(f.name.length > 34 ? f.name.slice(0, 32) + '…' : f.name), low = known && A.n.kcal <= B.n.kcal ? A : B, high = low === A ? B : A, diff = known && high.n.kcal > 0 ? 1 - low.n.kcal / high.n.kcal : 0;
  const lead = !known ? "One of these has no calorie figure, so there's no overall answer." : diff < 0.04 ? 'About the same calories, for the same amount.' : diff >= 0.45 && diff <= 0.55 ? `${short(low)} has half the calories, for the same amount.` : `${short(low)} has ${Math.round(diff * 100)}% fewer calories, for the same amount.`;
  const up = { protein: 1, fibre: 1 }, tell = (k, v) => v === undefined ? 'Not given' : k === 'kcal' ? String(Math.round(v)) : k === 'sugar' ? Amounts.words(k, v).replace('About ', '') : (v / Amounts.DAY[k] < 0.01 ? 'None' : Math.round(v / Amounts.DAY[k] * 100) + '% of a day');
  const row = (k, name, x, y) => { const w = x === undefined || y === undefined || tell(k, x) === tell(k, y) ? -1 : (x < y) !== !!up[k] ? 0 : 1; return `<tr><th scope="row">${name}</th>${[x, y].map((v, i) => `<td class="${w === i ? 'win' : ''}">${tell(k, v)}${w === i ? '<span class="sr"> (better)</span>' : ''}</td>`).join('')}</tr>`; };
  const aa = amountOf(A), bb = amountOf(B);
  open(headRow('Side by side') + `<p class="lead">${lead}</p><table class="facts versus"><tr><td></td><th scope="col"><button data-act="food" data-id="${a}">${short(A)}</button></th><th scope="col"><button data-act="food" data-id="${b}">${short(B)}</button></th></tr>${[['kcal', 'Calories'], ['sugar', 'Sugars'], ['salt', 'Salt'], ['sat', 'Saturated fat'], ['fat', 'Fat'], ['fibre', 'Fibre'], ['protein', 'Protein']].map(([k, t]) => row(k, t, A.n[k], B.n[k])).join('')}${known ? `<tr><th scope="row">What you'd have</th>${[[A, aa], [B, bb]].map(([f, m]) => `<td><b>${Math.round(f.n.kcal * m.g / 100)} calories</b><br>${esc(m.text)}</td>`).join('')}</tr>` : ''}</table><p class="hint">Apart from the last row, this compares the same amount of each (100 ${A.per === B.per ? A.per : 'g or ml'}). The better figure is marked: lower for most, higher for fibre and protein.</p>`);
}

/* ---- eating: only if you want to, one day at a time ---- */
const eaten = k => list('eaten').filter(e => e.date === k).sort((a, b) => a.id < b.id ? -1 : 1);
function eatenBlock(k) {
  const all = eaten(k), today = k === C.today(); if (!all.length) return `<section class="foot"><button class="quiet flat" data-act="eat-add" data-k="${k}">${today ? 'Track what you eat today' : 'Add something you ate'}</button>${today ? '<button class="btn plain wide" data-act="plate">Guess a meal: build your plate</button>' : ''}<p class="hint">Only if you want to. It never affects your check-in.</p></section>`;
  const t = Amounts.total(all.map(e => e.n)), e = uses(), p = e ? t.kcal / e : null;
  return `<section class="foot ate"><h2>${today ? 'Eaten today' : 'Eaten'}</h2><p class="big">${Math.round(t.kcal).toLocaleString('en-GB')}<small>calories${today ? ' so far' : ''}</small></p>
    ${e ? `<div class="fill" aria-hidden="true"><i style="width:${Math.min(100, p * 100)}%"></i></div><p>${shareOfDay(t.kcal)}</p>` : `<p>${shareOfDay(t.kcal)}</p>`}
    <ul class="plain">${['sugar', 'salt', 'sat', 'fibre', 'protein'].filter(k => t[k] !== undefined).map(k => `<li><span><b>${k === 'sat' ? 'Saturated fat' : Label.NAMES[k]}</b></span><span>${Amounts.words(k, t[k])}</span></li>`).join('')}</ul>
    <ul class="rows">${all.map(x => `<li><b>${esc(x.name)}<span>${esc(x.what)}${x.what ? ', ' : ''}${Math.round(x.n.kcal)} calories</span></b><button class="quiet" data-act="eat-drop" data-id="${x.id}" aria-label="Remove ${esc(x.name)}">Remove</button></li>`).join('')}</ul>
    <button class="btn plain wide" data-act="eat-add" data-k="${k}">Add something else</button><p class="hint">Counts only what you've added here, so it can only be a guide.${all.some(x => x.n.salt === undefined) ? ' Built plates and rough entries have no figures for salt or sugar, so those lines run low.' : ''}</p></section>`;
}
let foodFind = '';
function addSheet(k) {
  if (k !== undefined) { eatFor = k || null; foodFind = ''; } fromAdd = true;
  open(headRow(eatFor ? 'What did you eat?' : 'Everyday foods') + `<input data-eatfind aria-label="Search foods" placeholder="Search, such as egg or rice" value="${esc(foodFind)}"><div class="two"><button class="btn plain" data-act="scan">Scan a barcode</button><button class="btn plain" data-act="photo">Photograph a label</button></div>${eatFor ? `<button class="btn wide" data-act="plate">Build your plate</button>${usualList()}<h3>Single foods</h3>` : ''}<div id="eatlist">${eatList()}</div>
    ${eatFor ? `<h3>Not listed?</h3><p class="hint">For something like a curry or a takeaway, a rough number is fine.</p><form class="stack" data-form="quick"><label class="field">What it was<input name="name" maxlength="50" placeholder="Chicken curry"></label><label class="field">Calories, roughly<input name="kcal" inputmode="numeric" maxlength="4"></label><button class="btn">Add it</button></form>` : ''}`);
}
function eatList() {
  const q = foodFind.trim().toLowerCase(), count = {}; list('eaten').forEach(e => { if (e.food) count[e.food] = (count[e.food] || 0) + 1; });
  const all = [...foods().map(x => foodOf(x.id)).filter(f => f.n.kcal !== undefined), ...Everyday.map(x => foodOf(x.id))].filter(f => (f.name + ' ' + (f.brand || '')).toLowerCase().includes(q)).sort((a, b) => (count[b.id] || 0) - (count[a.id] || 0)).slice(0, q ? 40 : 12);
  return all.length ? `<ul class="rows">${all.map(f => `<li><button data-act="food" data-id="${f.id}"><b>${esc(f.name)}</b><span>${kc(f)}</span></button></li>`).join('')}</ul>${q ? '' : '<p class="hint">Search to see more.</p>'}` : '<p class="hint">Nothing by that name.</p>';
}

/* ---- the backup at home ---- */
const homeNow = () => JSON.parse(bridge.home()), safe = () => homeNow().state === 'linked';
function homeBlock() {
  const h = homeNow(), why = { away: 'Couldn\'t reach it. Check this phone is on the home Wi-Fi.', notfound: 'Couldn\'t find it. Check this phone is on the home Wi-Fi, and that fitness.py is installed on the bot.', refused: h.state === 'linked' ? 'The command centre no longer knows this phone. Connect again.' : 'The request wasn\'t approved.', busy: 'It\'s busy with another request. Try again in half a minute.' }[h.trouble];
  if (h.state === 'searching') return '<h2>Backup at home</h2><p>Looking for the command centre on your Wi-Fi. This can take a few seconds.</p>';
  if (h.state === 'asking') return `<h2>Backup at home</h2><p>Found it. Open Telegram, check the bot shows this number, then tap <b>/fitnessallow</b>.</p><p class="big">${esc(h.number)}</p><button class="quiet" data-act="home-cancel">Cancel</button>`;
  if (h.state !== 'linked') return `<h2>Backup at home</h2><p>Keep a copy of your entries and progress pictures on the command centre. It updates by itself whenever you're on the home Wi-Fi, and brings everything back on a new phone.</p>${why ? `<p class="note">${why}</p>` : ''}<button class="btn wide" data-act="home-connect">Connect</button>`;
  const d = h.last ? new Date(h.last) : null, when = d ? `${C.key(d) === C.key(new Date()) ? 'today' : nice(C.key(d), { weekday: 'long', day: 'numeric', month: 'long' })} at ${clockAt(h.last)}` : '';
  return `<h2>Backup at home</h2><p>${h.syncing ? 'Syncing now.' : d ? `Last synced ${when}.` : 'Connected. Waiting for the first sync.'}${h.waiting && !h.syncing ? ` ${plural(h.waiting, 'change')} will go next time you're home.` : ''}</p>${h.trouble === 'refused' ? `<p class="note">${why}</p><button class="btn" data-act="home-connect">Connect again</button>` : `<button class="quiet flat" data-act="home-sync">Sync now</button>`} <button class="quiet" data-act="home-leave">Disconnect</button>`;
}
let homeSeen = 0;
window.onHome = () => {
  const h = homeNow(); if (h.last && h.last !== homeSeen && !h.syncing) { const first = homeSeen; homeSeen = h.last; reload(); if (first !== 0 || tab === 'health') { const a = document.activeElement; if (!(a && a.closest('#view') && a.tagName === 'INPUT' && a.value)) return render(); } }
  const box = $('#homebox'); if (box) box.innerHTML = homeBlock();
};

/* ---- build a plate ---- */
let plan = null;
const usuals = () => list('meals').sort((a, b) => (b.used || 0) - (a.used || 0));
const plateArt = p => `<svg class="plate" viewBox="0 0 200 200" role="img" aria-label="Your plate">${p.plate === 'bowl' ? '<circle cx="100" cy="100" r="96" class="rim deep"/>' : '<circle cx="100" cy="100" r="96" class="rim"/>'}<circle cx="100" cy="100" r="74" class="well"/><g transform="translate(100 100) scale(${p.plate === 'small' ? 0.82 : 1}) translate(-100 -100)">${Plate.wedges(p, 72, 100, 100).map(w => `<path d="${w.d}" fill="${w.colour}"/>`).join('')}</g>${p.items.length ? '' : '<text x="100" y="96" text-anchor="middle">Tap foods below</text><text x="100" y="114" text-anchor="middle">to fill the plate</text>'}</svg>`;
const pickRow = (key, opts, cur, label) => `<div class="pick"><span>${label}</span><div class="ranges">${Object.entries(opts).map(([k, o]) => `<button data-act="plate-set" data-k="${key}" data-v="${k}" aria-pressed="${cur === k}">${o[0]}</button>`).join('')}</div></div>`;
function plateSheet() {
  sheetDay = null; plan = plan || Plate.blank(); const w = Plate.work(plan), any = plan.items.length || plan.sides.length, e = uses(), day = eatFor || C.today(), oily = plan.items.some(i => Plate.food(i.id).oil), n = x => x.toLocaleString('en-GB');
  open(headRow('Build your plate') + `<div class="platebox">${plateArt(plan)}<div class="platesum" aria-live="polite">${any ? `<p class="big">${n(w.low)} to ${n(w.high)}</p><p class="for">calories</p><p>${e ? shareOfDay(w.kcal) : 'A rough guess, not a measurement'}</p>` : '<p>Rice, curry, salad: tap what you had, then set how much of the plate each one took up.</p>'}</div></div>
    ${plan.items.map(i => { const f = Plate.food(i.id), l = w.lines.find(x => x.id === i.id); return `<div class="portionrow"><i style="background:${f.colour}"></i><span><b>${f.name}</b><small>${Plate.FRAC[i.parts]} of the plate, ${l.n.kcal < 10 ? 'hardly any' : 'about ' + Math.round(l.n.kcal / 10) * 10} calories</small></span><button data-act="plate-less" data-id="${i.id}" aria-label="Less ${f.name}">−</button><button data-act="plate-more" data-id="${i.id}" aria-label="More ${f.name}">+</button></div>`; }).join('')}
    ${plan.sides.map((s, i) => `<div class="portionrow"><i class="side"></i><span><b>${esc(s.name)}</b><small>${esc(s.what)}, ${Math.round(s.n.kcal)} calories</small></span><button class="quiet" data-act="side-drop" data-i="${i}">Remove</button></div>`).join('')}
    ${plan.items.length ? pickRow('plate', Plate.PLATES, plan.plate, 'Served on') + pickRow('pile', Plate.PILES, plan.pile, 'How full') + (oily ? pickRow('oil', Plate.OILS, plan.oil, 'Oil or ghee') : '') : ''}
    ${any ? `<div class="said">${Plate.ideas(plan).map(x => `<p class="fine">${x}</p>`).join('')}</div><div class="do"><button class="btn" data-act="plate-add">${day === C.today() ? 'Add to today' : 'Add to ' + nice(day, { weekday: 'long' })}</button><button class="btn plain" data-act="plate-keep">Save meal</button></div>` : ''}
    ${['Starchy', 'Main', 'Vegetables'].map(g => `<h3>${g === 'Main' ? 'Curries and mains' : g}</h3><div class="chips">${Plate.FOODS.filter(f => f.group === g).map(f => `<button data-act="plate-food" data-id="${f.id}" aria-pressed="${plan.items.some(i => i.id === f.id)}">${f.name}</button>`).join('')}</div>`).join('')}
    <h3>On the side</h3><div class="chips">${['e-naan', 'e-roti', 'e-rotifat', 'e-pitta', 'e-oil', 'e-yoghurt', 'e-cola', 'e-orangejuice'].map(id => { const f = foodOf(id), a = f.pieces[0]; return `<button data-act="side-add" data-id="${id}">+ ${esc(a[0] === 'chapati' ? (id === 'e-roti' ? 'chapati, no fat' : 'chapati with fat') : a[0] + (/(oil|yoghurt|cola|juice)/.test(id) ? ' of ' + f.name.split(',')[0].toLowerCase() : ''))}</button>`; }).join('')}</div>
    <p class="hint">Uses standard recipes for home-made dishes, so yours will differ. The range allows for that and for judging the plate by eye. Salt and sugar aren't worked out here.</p>`);
}
const redoPlate = () => keep(plateSheet);
function eatMeal(m) {
  const id = newId(), k = eatFor || C.today(), more = fromAdd && eatFor; put('eaten', id, { date: k, name: m.name, what: m.what, n: m.n, meal: m.id || null });
  more ? addSheet() : close(); toast('Added to ' + (k === C.today() ? 'today' : nice(k, { weekday: 'long' })), () => { drop('eaten', id); if (more && sheet.open) addSheet(); });
}
const planned = () => { const w = Plate.work(plan); return { what: `${Plate.PLATES[plan.plate][0].toLowerCase()}, estimated ${w.low} to ${w.high} calories`, n: Object.fromEntries(Object.entries(w.n).map(([k, v]) => [k, C.round(v, 1)])) }; };
const usualList = () => { const u = usuals(); return u.length ? `<h3>Your usual meals</h3><ul class="rows">${u.map(m => `<li><button data-act="meal-eat" data-id="${m.id}"><b>${esc(m.name)}</b><span>About ${Math.round(m.n.kcal / 10) * 10} calories. Tap to add</span></button><button class="quiet" data-act="meal-open" data-id="${m.id}" aria-label="Change ${esc(m.name)}">Change</button></li>`).join('')}</ul>` : ''; };

/* ---- runs ---- */
const paceText = r => { const p = Watch.pace(r.dist, r.secs); return p ? `${Watch.clock(p)} a ${r.unit === 'mi' ? 'mile' : 'kilometre'}` : ''; };
const runText = s => { const r = s.run; if (!r) return ''; return (r.dist ? `, ${C.round(r.dist, 2)} ${r.unit === 'mi' ? 'miles' : 'km'}` : '') + (r.secs ? ` in ${Watch.clock(r.secs)}` : ''); };
function runsBlock(now) {
  const by = {}; sessions().filter(s => s.run && s.run.dist && s.run.secs).reverse().forEach(s => (by[s.name] = by[s.name] || []).push(s));
  const names = Object.keys(by); if (!names.length) return '<p class="hint">Log a run or walk with its distance and time, or photograph your watch, and your pace shows here.</p>';
  return `<ul class="lifts">${names.map(n => { const l = by[n], z = l[l.length - 1].run, km = r => r.dist * (r.unit === 'mi' ? 1.609344 : 1), sp = r => km(r) / r.secs, month = l.filter(s => C.gap(s.date, now) < 28).reduce((t, s) => t + km(s.run), 0) / (z.unit === 'mi' ? 1.609344 : 1), best = l.reduce((a, b) => sp(b.run) > sp(a.run) ? b : a); return `<li><div><b>${esc(n)}</b><span>${C.round(month)} ${z.unit === 'mi' ? 'miles' : 'km'} in the last four weeks${l.length > 1 ? `. Fastest was ${paceText(best.run)}, ${ago(best.date)}` : ''}${z.bpm ? `. Heart rate last time: ${z.bpm}` : ''}</span></div>${spark(l.map(s => sp(s.run)))}<strong>${Watch.clock(Watch.pace(z.dist, z.secs))}<small>per ${z.unit === 'mi' ? 'mile' : 'km'}</small></strong></li>`; }).join('')}</ul><p class="hint">The line climbs as you get faster.</p>`;
}
const blankRun = r => ({ dist: r && r.dist ? String(r.dist) : '', unit: (r && r.unit) || lastUnit(), time: r && r.secs ? Watch.clock(r.secs) : '', bpm: r && r.bpm ? String(r.bpm) : '', kcal: r && r.kcal ? String(r.kcal) : '' });
const lastUnit = () => { const s = sessions().find(x => x.run && x.run.unit); return s ? s.run.unit : 'km'; };
const livePace = () => { const r = live.run, p = Watch.pace(num(r.dist), Watch.secs(r.time)); return p ? `That's ${Watch.clock(p)} a ${r.unit === 'mi' ? 'mile' : 'kilometre'}.` : ''; };
const runFields = () => `<button class="btn plain wide" data-act="watch">Photograph your watch</button><p class="hint">${live.watch ? esc(live.watch) : 'Open the workout summary on the watch and take a photo. If it needs scrolling, take a second one and it fills in the rest.'}</p>
  <div class="grid2"><label class="field">Distance<input data-run="dist" inputmode="decimal" value="${esc(live.run.dist)}"></label><label class="field">Measured in<select data-run="unit"><option value="km" ${live.run.unit === 'km' ? 'selected' : ''}>Kilometres</option><option value="mi" ${live.run.unit === 'mi' ? 'selected' : ''}>Miles</option></select></label>
  <label class="field">Time<input data-run="time" value="${esc(live.run.time)}" placeholder="32:15"></label><label class="field">Average heart rate<input data-run="bpm" inputmode="numeric" value="${esc(live.run.bpm)}"></label><label class="field">Active calories<input data-run="kcal" inputmode="numeric" value="${esc(live.run.kcal)}"></label></div><p id="pace">${livePace()}</p>`;
function gotWatch(r) {
  const back = JSON.parse(r.back || '{}'); if (!live) { const d = get('meta', 'draft'); if (d) live = JSON.parse(JSON.stringify(d)); else if (back.w && get('workouts', back.w)) startSession(back.w, C.today()); else return; }
  live.run = live.run || blankRun(); const w = Watch.parse(r.words, Label.rows), got = [], put1 = (k, v, name) => { if (v) { live.run[k] = String(v); got.push(name); } };
  if (w.unit) live.run.unit = w.unit; put1('dist', w.dist, 'distance'); if (w.secs && !(w.worked && live.run.time)) put1('time', Watch.clock(w.secs), 'time'); put1('bpm', w.bpm, 'heart rate'); put1('kcal', w.kcal, 'calories');
  live.watch = !got.length ? 'Nothing could be read. Hold the watch still, fill the screen with its face, and tilt it away from reflections.' : `Read the ${got.join(', ')}. ${w.clash ? "The pace on the watch doesn't match, so check them." : 'Check them against the watch.'}`;
  draft(); sessionSheet();
}

/* ---- progress pictures: inside the app only ---- */
const pics = () => list('pictures').sort((a, b) => a.date === b.date ? (a.id < b.id ? -1 : 1) : a.date < b.date ? -1 : 1);
const POSES = { front: 'Front', side: 'Side', back: 'Back' }; let pose = 'front', pair = null;
function picsSheet() {
  bridge.secret(true); const all = pics().filter(p => p.pose === pose), at = i => all.find(p => p.id === i); let [l, r] = pair || []; l = at(l) || all[0]; r = at(r) || all[all.length - 1];
  const wt = d => { const w = weights().filter(x => Math.abs(C.gap(x.d, d)) <= 7).sort((a, b) => Math.abs(C.gap(a.d, d)) - Math.abs(C.gap(b.d, d)))[0]; return w ? w.kg : null; }, day = p => nice(p.date, { day: 'numeric', month: 'short', year: 'numeric' });
  const side = (p, w) => `<figure><img src="${bridge.picture(p.id, 900)}" alt="${POSES[pose]}, ${day(p)}"><figcaption><select data-pair="${w}" aria-label="${w ? 'Later' : 'Earlier'} picture">${all.map(x => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${day(x)}</option>`).join('')}</select>${wt(p.date) ? `<span>${wt(p.date)} kg</span>` : ''}</figcaption></figure>`;
  open(headRow('Progress pictures') + `<div class="ranges">${Object.entries(POSES).map(([k, t]) => `<button data-act="pose" data-v="${k}" aria-pressed="${pose === k}">${t}</button>`).join('')}</div>
    ${!all.length ? `<p class="gap">No ${POSES[pose].toLowerCase()} pictures yet. Same spot, same light and same time of day make the best comparison. Every two to four weeks is enough to see a change.</p>` : all.length === 1 ? `<div class="pair one">${side(all[0], 0)}</div>` : `<div class="pair">${side(l, 0)}${side(r, 1)}</div><p class="gap">${l.id === r.id ? 'Choose two different dates to compare.' : `${plural(Math.abs(C.gap(l.date, r.date)), 'day')} apart.`}</p>`}
    <button class="btn wide" data-act="pic-take">Take a ${POSES[pose].toLowerCase()} picture</button>${all.length ? `<details><summary>Delete a picture</summary><ul class="rows plainrows">${all.slice().reverse().map(p => `<li><b>${day(p)}</b><button class="quiet danger" data-act="pic-drop" data-id="${p.id}">Delete</button></li>`).join('')}</ul></details>` : ''}
    <p class="hint">Kept inside this app on this phone. Screenshots are blocked while they're open. ${safe() ? 'They are backed up to your command centre at home.' : 'They aren\'t part of "Save a copy", so connect the backup at the bottom of Health to keep them safe.'}</p>`);
  shot = { pics: true };
}
window.onPicture = (id, back) => { const b = JSON.parse(back || '{}'); pose = b.pose || pose; put('pictures', id, { date: C.today(), pose }); pair = null; tab = 'health'; render(); picsSheet(); };

function figuresSheet(id, read, code) {
  const old = id && get('foods', id), n = { ...(old ? old.n : {}), ...(read ? read.n : {}) }, per = read && Object.keys(read.n).length ? read.per : old ? old.per : 'g', nothing = read && !Object.keys(read.n).length;
  shot = { id: id || null, code: code || null };
  open(headRow(read ? 'Check against the packet' : old ? 'Correct the figures' : 'Add a product') + `${read && read.photo ? `<img class="shot" src="${read.photo}" alt="Your photo of the label">` : ''}
    ${nothing ? '<p class="note">No figures could be read. Try again closer, flatter and with more light, or type them in.</p>' : read ? `<p>${read.missing.length ? 'Not found: ' + read.missing.map(k => Label.NAMES[k].toLowerCase()).join(', ') + '. ' : ''}${read.guessed.length ? 'Look twice at ' + read.guessed.map(k => Label.NAMES[k].toLowerCase()).join(', ') + ', where a letter g looked like a 9. ' : ''}${read.energyClash ? 'The two energy figures disagree, so check the calories. ' : ''}Fix anything that doesn't match, then save.</p>` : ''}
    <form data-form="figures"><label class="field">Product name<input name="name" maxlength="80" value="${esc(old ? old.name : '')}" placeholder="Greek yoghurt"></label>
    <label class="field">Figures are for<select name="per"><option value="g" ${per === 'g' ? 'selected' : ''}>100 g</option><option value="ml" ${per === 'ml' ? 'selected' : ''}>100 ml</option></select></label>
    <div class="grid2">${Label.KEYS.map(k => `<label class="field ${read && read.guessed.includes(k) ? 'look' : ''}">${Label.NAMES[k]}${k === 'kcal' ? ' (kcal)' : ' (g)'}<input name="${k}" inputmode="decimal" value="${n[k] === undefined ? '' : n[k]}"></label>`).join('')}<label class="field">Your portion (${per})<input name="portion" inputmode="decimal" value="${(old && old.portion) || ''}"></label></div>
    <p class="note" id="sums" hidden></p><p class="error" role="alert"></p><div class="actions"><button class="btn">Save product</button>${read ? `<button type="button" class="quiet" data-act="photo" data-id="${id || ''}" data-code="${code || ''}">Take it again</button>` : ''}</div></form>`); sums();
}
const typed = () => { const n = {}; Label.KEYS.forEach(k => { const v = num($(`[data-form=figures] [name=${k}]`).value); if (v !== null && v >= 0) n[k] = v; }); return n; };
function sums() { const e = $('#sums'); if (!e) return; const c = Label.check(typed()); e.hidden = !c.length; e.textContent = c.length ? c.join(' ') + ' Check them against the packet.' : ''; }
function gotCode(raw) {
  const code = Label.sameCode(raw), f = get('foods', code); if (f) return openFood(code);
  open(headRow('Looking it up') + `<p>Barcode ${esc(code)}</p>`); shot = { code, waiting: true }; bridge.lookup(code);
}
window.onScan = (what, code) => { if (what === 'code') gotCode(code); else if (what === 'denied') open(headRow('Camera is off') + "<p>Fitness needs the camera to scan. Open your phone's Settings, then Apps, Fitness, Permissions, and allow the camera. You can still type a barcode number.</p>"); };
window.onLabel = r => { if (JSON.parse(r.back || '{}').watch) return gotWatch(r); const back = JSON.parse(r.back || '{}'); figuresSheet(back.id, { ...Label.parse(r.words), photo: r.photo }, back.code); };
window.onLookup = (code, state, product) => {
  if (!sheet.open || !shot || !shot.waiting || shot.code !== code) { if (state !== 'found') return; }
  if (state === 'found') { if (!get('foods', code)) put('foods', code, { ...Label.online(code, product), seen: Date.now() }); if (sheet.open && shot && shot.code === code) { shot = null; openFood(code); } else render(); return; }
  const t = { missing: ['Not in the database', "Nobody has added this product yet. Photograph its label and it's yours for next time, signal or not."], offline: ['No signal', "This barcode hasn't been checked before, so it needs a connection. Photograph the label instead, which works offline."], busy: ['The database is busy', 'Try again in a minute, or photograph the label.'] }[state];
  open(headRow(t[0]) + `<p>${t[1]}</p><button class="btn wide" data-act="photo" data-code="${code}">Photograph the label</button>${state === 'missing' ? '' : `<button class="btn plain wide" data-act="again" data-code="${code}">Try again</button>`}<button class="quiet" data-act="figures" data-code="${code}">Type the figures</button>`);
};
const setCount = s => Object.values(s.sets || {}).reduce((n, a) => n + a.length, 0);
const weighRow = () => '<form class="inline" data-form="weight"><input inputmode="decimal" name="v" aria-label="Weight in kilograms" placeholder="Today\'s weight"><span>kg</span><button class="btn">Save</button></form>';

function insightsBlock(now) {
  const r = Insights.build({ days: daysMap(), sessions: sessions(), weights: weights(), workouts: Object.fromEntries(list('workouts').map(w => [w.id, w])), fasts: list('fasts'), now }), out = r.out.slice();
  const since = C.add(now, -29), tally = {}; list('days').filter(d => d.id >= since && d.s !== 'good').forEach(d => (d.why || []).forEach(w => tally[w] = (tally[w] || 0) + 1));
  const top = Object.entries(tally).sort((x, y) => y[1] - x[1])[0]; if (top && top[1] > 2) out.push({ title: 'What throws you off', text: `"${top[0]}" came up most in the last 30 days, ${top[1]} times.`, why: 'A simple count of the reasons you tapped on Okay and Off days.' });
  const f = list('fasts').filter(x => x.end).sort((a, b) => b.end - a.end).slice(0, 7); if (f.length > 2) out.push({ title: 'Fasting', text: `Your last ${f.length} fasts averaged ${Insights.span(f.reduce((t, x) => t + x.end - x.start, 0) / f.length)}.`, why: 'Trials generally find fasting works about as well for weight as eating a bit less every day, so do whichever you find easier. A 2025 review of 99 trials in the BMJ came to that view.' });
  const wait = r.tested ? (r.found ? '' : `Compared ${r.tested} possible ${r.tested === 1 ? 'pattern' : 'patterns'} in your days. None is clearer than chance so far.`) : `Patterns between training, weekends, fasting and good days start after a few weeks of marking your day.${r.rated ? ` You've marked ${plural(r.rated, 'day')}.` : ''}`;
  return `${out.map(x => `<div class="find ${x.tone || ''}"><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p><details><summary>How it's worked out</summary><p>${esc(x.why)}</p></details></div>`).join('')}${wait ? `<p class="hint">${wait}</p>` : ''}`;
}

/* ---- fasting: a clock, with no targets ---- */
const openFast = () => list('fasts').find(f => !f.end), clockAt = ms => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
function fastBlock() {
  const f = openFast(); if (!f) return `<h2>Fasting</h2><button class="btn plain wide" data-act="fast-start">Start from my last meal</button>`;
  const ms = Date.now() - f.start; return `<h2>Fasting</h2><p class="big" id="fast">${Insights.span(ms)}</p><p class="hint">Since you last ate, at ${clockAt(f.start)}${C.key(new Date(f.start)) === C.key(new Date()) ? '' : C.key(new Date(f.start)) === C.key(new Date(Date.now() - 864e5)) ? ' yesterday' : ' on ' + nice(C.key(new Date(f.start)), { weekday: 'long' })}.</p>
    ${ms >= 24 * 36e5 ? '<p class="note">That is over a day. Time to eat something. If you simply forgot to stop the clock, set the time you ate.</p>' : ''}<div class="two"><button class="btn" data-act="fast-end">I've eaten</button><button class="btn plain" data-act="fast-start">Change start</button></div>`;
}
function fastSheet(end) {
  const f = openFast(), at = end ? Date.now() : f ? f.start : null;
  open(headRow(end ? 'When did you eat?' : 'When did you last eat?') + `<form class="stack" data-form="${end ? 'fastend' : 'faststart'}"><label class="field">Time<input type="time" name="v" value="${at ? clockAt(at) : ''}" required></label><p class="hint">${end ? 'Change it if it was earlier.' : 'It takes the most recent time, so 18:30 typed in the morning means last night.'}</p><button class="btn">${end ? 'Stop the clock' : f ? 'Save' : 'Start the clock'}</button></form>${f ? '<button class="quiet danger" data-act="fast-drop">Cancel this fast</button>' : '<p class="hint">Drink water as normal. Check with a doctor or pharmacist first if you have diabetes or take regular medicine with food.</p>'}`);
}
setInterval(() => { const e = $('#fast'), f = openFast(); if (e && f) e.textContent = Insights.span(Date.now() - f.start); }, 15000);

function spark(v) {
  if (v.length < 2) return '<svg class="spark" viewBox="0 0 70 26"></svg>';
  const lo = Math.min(...v), hi = Math.max(...v), f = hi - lo || 1, P = v.map((y, i) => [3 + i * 64 / (v.length - 1), hi === lo ? 13 : 23 - (y - lo) / f * 20]);
  return `<svg class="spark" viewBox="0 0 70 26" aria-hidden="true"><polyline points="${P.map(p => p.join()).join(' ')}"/><circle cx="${P[P.length - 1][0]}" cy="${P[P.length - 1][1]}" r="3"/></svg>`;
}
let range = 90, plotted = [];
function chart(tr) {
  const now = C.today(), W = 340, H = 180, L = 34, R = 8, T = 10, B = 24;
  let r = tr.filter(p => range === 0 || C.gap(p.d, now) <= range); if (r.length < 2) r = tr.slice(-2);
  const lo0 = Math.min(...r.map(p => Math.min(p.kg, p.t))), hi0 = Math.max(...r.map(p => Math.max(p.kg, p.t))), step = [0.5, 1, 2, 5, 10, 20, 50].find(s => (hi0 - lo0) / s <= 4) || 100;
  const lo = Math.floor(lo0 / step) * step, hi = Math.max(lo + step, Math.ceil(hi0 / step) * step), span = C.gap(r[0].d, r[r.length - 1].d) || 1;
  const x = d => L + 5 + C.gap(r[0].d, d) / span * (W - L - R - 10), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  let g = ''; for (let v = lo; v <= hi + 1e-9; v += step) g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${C.round(v)}</text>`;
  const sd = { day: 'numeric', month: 'short' }; g += `<text x="${L}" y="${H - 5}">${nice(r[0].d, sd)}</text><text x="${W - R}" y="${H - 5}" text-anchor="end">${nice(r[r.length - 1].d, sd)}</text>`;
  plotted = r.map(p => ({ ...p, x: x(p.d), y: y(p.t) }));
  return `<div class="ranges">${[[30, '1 month'], [90, '3 months'], [0, 'All']].map(([v, t]) => `<button data-act="range" data-v="${v}" aria-pressed="${range === v}">${t}</button>`).join('')}</div>
    <div class="plot"><svg id="plot" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight over time">${g}${r.map(p => `<circle class="dot" cx="${x(p.d)}" cy="${y(p.kg)}" r="3"/>`).join('')}<polyline class="line" points="${plotted.map(p => p.x + ',' + p.y).join(' ')}"/><g id="cross"></g></svg><div id="tip" hidden></div></div><p class="key"><span><i class="dotkey"></i>Each weigh-in</span><span><i class="linekey"></i>Smoothed</span></p>`;
}
function hover(e) {
  const s = e.target.closest && e.target.closest('#plot'); if (!s || !plotted.length) return;
  const b = s.getBoundingClientRect(), px = (e.clientX - b.left) / b.width * 340, p = plotted.reduce((a, c) => Math.abs(c.x - px) < Math.abs(a.x - px) ? c : a), t = $('#tip');
  $('#cross').innerHTML = `<line x1="${p.x}" x2="${p.x}" y1="10" y2="156"/><circle cx="${p.x}" cy="${p.y}" r="4.5"/>`;
  t.hidden = false; t.innerHTML = `<b>${p.kg} kg</b> on ${nice(p.d, { day: 'numeric', month: 'short' })}<br>Smoothed ${C.round(p.t)} kg`;
  t.style.left = Math.max(0, Math.min(b.width - t.offsetWidth, p.x / 340 * b.width - t.offsetWidth / 2)) + 'px';
}

/* ---- sheets ---- */
let tab = 'today', month = null, sheetDay = null, live = null;
const sheet = $('#sheet');
function open(html) { const t = $('#toast'), inside = sheet.contains(t); document.body.append(t); sheet.innerHTML = '<div class="in">' + html + '</div>'; if (inside) sheet.append(t); if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; }
function close() { sheetDay = null; live = null; if (sheet.open) sheet.close(); render(); }
const headRow = t => `<div class="head"><h2>${t}</h2><button class="quiet" data-act="close">Close</button></div>`;
function daySheet(k) { sheetDay = k; const d = get('days', k); open(headRow(nice(k)) + choices(k, d && d.s) + reasons(k, d) + `<h3>Workouts</h3>${trainChips(k)}${eatenBlock(k)}`); }

function startSession(wid, date) {
  const old = get('meta', 'draft'); if (old) { live = old; storeSession(); }   // an unfinished one is saved, never lost
  const w = get('workouts', wid), id = newId();
  live = { id, w: wid, name: w.name, date, note: '', ex: w.ex.map(n => ({ n, sets: [{ kg: '', reps: '' }] })), run: w.track ? blankRun() : null, fresh: true }; sessionSheet();
}
function openSession(id) {
  const s = get('sessions', id), w = get('workouts', s.w), names = [...new Set([...Object.keys(s.sets || {}), ...(w ? w.ex : [])])];
  live = { id, w: s.w, name: s.name, date: s.date, note: s.note || '', ex: names.map(n => ({ n, sets: ((s.sets || {})[n] || [{ kg: '', reps: '' }]).map(x => ({ kg: x.kg == null ? '' : x.kg, reps: x.reps == null ? '' : x.reps })) })), run: s.run || (w && w.track) ? blankRun(s.run) : null }; sessionSheet();
}
const draft = () => put('meta', 'draft', live);
function lastTime(n) {
  const s = sessions().find(s => s.id !== live.id && s.date <= live.date && (s.sets || {})[n]); if (!s) return '';
  return `Last time (${ago(s.date)}): ` + s.sets[n].map(x => (x.kg ? x.kg + ' kg' : '') + (x.kg && x.reps ? ' × ' : '') + (x.reps ? x.reps + (x.kg ? '' : ' reps') : '')).join(', ');
}
function sessionSheet() {
  open(headRow(esc(live.name)) + `<p class="hint">${nice(live.date)}. Fill in as much or as little as you like.</p>` + (live.run ? runFields() : '') + live.ex.map((e, i) => `<fieldset><legend>${esc(e.n)}</legend>${lastTime(e.n) ? `<p class="hint">${esc(lastTime(e.n))}</p>` : ''}${e.sets.map((s, j) => `<div class="set"><span>Set ${j + 1}</span><label><input inputmode="decimal" data-set="${i},${j},kg" value="${esc(s.kg)}" aria-label="Weight, ${esc(e.n)} set ${j + 1}">kg</label><label><input inputmode="numeric" data-set="${i},${j},reps" value="${esc(s.reps)}" aria-label="Reps, ${esc(e.n)} set ${j + 1}">reps</label><button class="quiet" data-act="set-del" data-i="${i}" data-j="${j}" aria-label="Remove set ${j + 1}">×</button></div>`).join('')}<button class="quiet" data-act="set-add" data-i="${i}">Add a set</button></fieldset>`).join('') +
    `<form class="inline" data-form="live-ex"><input name="v" maxlength="40" aria-label="Exercise name" placeholder="Add an exercise"><button class="btn plain">Add</button></form><label class="field">Note<input data-note maxlength="200" value="${esc(live.note)}" placeholder="Bench felt strong"></label><div class="actions"><button class="btn" data-act="session-save">Save workout</button><button class="quiet danger" data-act="session-drop">${live.fresh ? 'Discard' : 'Delete workout'}</button></div>`);
}
function storeSession() {
  const sets = {};
  live.ex.forEach(e => { const a = e.sets.map(s => ({ kg: num(s.kg), reps: num(s.reps) })).filter(s => s.reps > 0 || s.kg > 0); if (a.length) sets[e.n] = a; });
  const o = { date: live.date, w: live.w, name: live.name, note: (live.note || '').trim(), sets }, v = live.run;
  if (v) { const run = { unit: v.unit }, set = (k, n) => { if (n > 0) run[k] = n; }; set('dist', num(v.dist)); set('secs', Watch.secs(v.time)); set('bpm', Math.round(num(v.bpm))); set('kcal', Math.round(num(v.kcal))); if (Object.keys(run).length > 1) o.run = run; }
  put('sessions', live.id, o); drop('meta', 'draft');
}
function saveSession() {
  if (live.run && live.run.time.trim() && !Watch.secs(live.run.time)) { $('[data-run=time]').focus(); return toast('Enter the time like 32:15, or 1:02:10 for over an hour'); }
  storeSession(); close(); toast('Workout saved'); }
let editing = null;
function editSheet(id) {
  if (id !== undefined) { const w = id && get('workouts', id); editing = w ? { id, name: w.name, ex: w.ex.slice(), n: w.n, track: !!w.track } : { id: '', name: '', ex: [], n: Date.now(), track: false }; }
  open(headRow(editing.id ? 'Edit workout' : 'New workout') + `<label class="field">Name<input data-ename maxlength="30" value="${esc(editing.name)}" placeholder="Upper body"></label><label class="tick"><input type="checkbox" data-track ${editing.track ? 'checked' : ''}>Record distance and time, like a run</label><h3>Exercises</h3>${editing.ex.length ? `<ul class="rows plainrows">${editing.ex.map((n, i) => `<li><b>${esc(n)}</b><button class="quiet" data-act="ex-del" data-i="${i}" aria-label="Remove ${esc(n)}">Remove</button></li>`).join('')}</ul>` : '<p class="hint">Optional. Leave it empty for something like a walk.</p>'}
    <form class="inline" data-form="edit-ex"><input name="v" maxlength="40" aria-label="Exercise name" placeholder="Exercise name"><button class="btn plain">Add</button></form><div class="actions"><button class="btn" data-act="edit-save">Save</button>${editing.id ? '<button class="quiet danger" data-act="edit-drop">Delete</button>' : ''}</div>`);
}
function profileSheet() {
  const p = get('meta', 'profile') || {}, opt = (v, t, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${t}</option>`;
  open(headRow('Your details') + `<form data-form="profile" class="stack"><label class="field">Height<input name="cm" value="${p.cm ? p.cm + ' cm' : ''}" placeholder="178 cm, or 5'10"></label><label class="field">Year of birth<input name="born" inputmode="numeric" maxlength="4" value="${p.born || ''}"></label>
    <label class="field">Sex<select name="sex">${opt('', 'Choose', p.sex || '')}${opt('m', 'Male', p.sex)}${opt('f', 'Female', p.sex)}</select></label>
    <label class="field">Background<select name="lower">${opt('', 'Choose', p.lower === undefined ? '' : 'x')}${opt('1', 'South Asian, Chinese, other Asian, Middle Eastern, Black African or African-Caribbean', p.lower === true ? 1 : 'x')}${opt('0', 'Any other background', p.lower === false ? 0 : 'x')}</select><small>The NHS uses lower body mass index limits for some backgrounds, because health risks start at a lower weight.</small></label>
    <label class="field">How active you are<select name="active">${ACTIVE.map(([v, t]) => opt(v, t, p.active || 1.375)).join('')}</select></label><p class="error" role="alert"></p><button class="btn">Save my details</button></form>`);
}

let toastTimer, exactTimer;
function toast(t, undo) { const el = $('#toast'); el.innerHTML = `<span>${esc(t)}</span>${undo ? '<button>Undo</button>' : ''}`; if (undo) $('button', el).onclick = () => { undo(); el.hidden = true; render(); }; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => el.hidden = true, undo ? 6000 : 2500); (sheet.open ? sheet : document.body).append(el); }
sheet.addEventListener('close', () => { if (sheet.open) return;   // already reopened for something else
  if (shot && shot.pics) bridge.secret(false); eatFor = null; fromAdd = false; document.body.append($('#toast')); shot = null; if (sheetDay || live || editing || tab === 'scan') { sheetDay = null; live = null; editing = null; render(); } });
function remove(kind, id, text) { const old = { ...(db[kind] || {})[id] }; drop(kind, id); toast(text, () => put(kind, id, old)); }
function render() { $('#view').innerHTML = screens[tab](); document.querySelectorAll('nav button').forEach(b => b.toggleAttribute('aria-current', b.dataset.tab === tab)); }

const acts = {
  mark(d) { const o = get('days', d.k); if (o && o.s === d.v) drop('days', d.k); else put('days', d.k, { s: d.v, why: d.v === 'good' ? [] : (o && o.why) || [] }); again(d.k); },
  why(d) { const o = get('days', d.k), w = o.why || []; put('days', d.k, { s: o.s, why: w.includes(d.v) ? w.filter(x => x !== d.v) : [...w, d.v] }); again(d.k); },
  day(d) { daySheet(d.k); },
  quick(d) { const w = get('workouts', d.id), id = newId(); put('sessions', id, { date: d.k, w: d.id, name: w.name, note: '', sets: {} }); again(d.k); toast(w.name + ' logged', () => { drop('sessions', id); if (sheetDay) daySheet(sheetDay); }); },
  start(d) { startSession(d.id, C.today()); }, 'open-session'(d) { sheetDay = null; openSession(d.id); },
  resume() { live = JSON.parse(JSON.stringify(get('meta', 'draft'))); sessionSheet(); },
  'set-add'(d) { const s = live.ex[d.i].sets, l = s[s.length - 1]; s.push(l ? { ...l } : { kg: '', reps: '' }); draft(); keep(sessionSheet); },
  'set-del'(d) { live.ex[d.i].sets.splice(d.j, 1); draft(); keep(sessionSheet); },
  'session-save': saveSession,
  'session-drop'() { const id = live.id, fresh = live.fresh; drop('meta', 'draft'); live = null; if (!fresh) remove('sessions', id, 'Workout deleted'); close(); },
  edit(d) { editSheet(d.id); }, 'ex-del'(d) { editing.ex.splice(d.i, 1); keep(() => editSheet()); },
  'edit-save'() { const n = editing.name.trim(); if (!n) { $('[data-ename]').focus(); return toast('Give the workout a name'); } put('workouts', editing.id || newId(), { name: n, ex: editing.ex, n: editing.n, track: editing.track }); editing = null; close(); },
  'edit-drop'() { const id = editing.id; editing = null; remove('workouts', id, 'Workout deleted. Past sessions are kept'); close(); },
  month(d) { const c = C.parse(month || C.today()); c.setDate(1); c.setMonth(c.getMonth() + +d.v); month = C.key(c); render(); },
  range(d) { range = +d.v; render(); }, profile() { profileSheet(); }, close,
  weights() { open(headRow('Every weigh-in') + `<ul class="rows plainrows">${weights().reverse().map(w => `<li><b>${w.kg} kg</b><span>${nice(w.d, { day: 'numeric', month: 'short', year: 'numeric' })}</span><button class="quiet" data-act="weight-del" data-k="${w.d}">Delete</button></li>`).join('')}</ul>`); },
  'weight-del'(d) { const old = db.weights[d.k]; drop('weights', d.k); acts.weights(); toast('Weigh-in deleted', () => { put('weights', d.k, old); acts.weights(); }); },
  scan() { bridge.scan('code', '{}'); }, photo(d) { bridge.scan('label', JSON.stringify({ id: d.id || '', code: d.code || '' })); }, again(d) { gotCode(d.code); },
  food(d) { sheetDay = null; openFood(d.id); },
  unit(d) { const f = foodOf(d.id), a = amountOf(f), u = a.list.find(x => x.id === d.v); setAmount(d.id, { u: d.v, q: u.kind === 'exact' ? Math.max(1, Math.round(a.g)) : 1 }); keep(() => foodSheet(d.id)); },
  less(d) { nudge(d.id, -1); }, more(d) { nudge(d.id, 1); },
  typical(d) { const f = get('foods', d.id), e = Everyday.find(x => x.id === d.like); put('foods', d.id, { ...f, n: { ...e.n }, per: e.per, src: 'typical', like: e.id }); openFood(d.id); },
  eat(d) { const f = foodOf(d.id), a = amountOf(f), id = newId(), k = eatFor || C.today(); put('eaten', id, { date: k, food: d.id, name: f.name, what: a.text, g: C.round(a.g), n: Object.fromEntries(Object.entries(Amounts.scale(f.n, a.g)).map(([x, v]) => [x, C.round(v, 2)])) }); setAmount(d.id, { u: a.u.id, q: a.q }); const more = fromAdd && eatFor; more ? addSheet() : close(); toast('Added to ' + (k === C.today() ? 'today' : nice(k, { weekday: 'long' })), () => { drop('eaten', id); if (more && sheet.open) addSheet(); }); },
  'eat-add'(d) { sheetDay = null; addSheet(d.k || ''); }, 'eat-drop'(d) { remove('eaten', d.id, 'Removed'); again(sheetDay); }, 'to-health'() { close(); tab = 'health'; render(); scrollTo(0, 0); if (!get('meta', 'profile')) profileSheet(); },
  'fast-start'() { fastSheet(false); }, 'fast-end'() { fastSheet(true); }, 'fast-drop'() { const f = openFast(); close(); if (f) { const { id, ...o } = f; drop('fasts', id); render(); toast('Fast cancelled', () => put('fasts', id, o)); } },
  'home-connect'() { bridge.homeConnect(); onHome(); }, 'home-cancel'() { bridge.homeCancel(); onHome(); }, 'home-sync'() { bridge.homeSync(); onHome(); }, 'home-leave'(d, b) { if (b.dataset.sure) { bridge.homeLeave(); onHome(); toast('Disconnected. The copy at home is kept'); } else { b.dataset.sure = 1; b.textContent = 'Tap again to disconnect'; } },
  plate() { if (!eatFor) eatFor = C.today(); plan = Plate.blank(); plateSheet(); },
  'plate-food'(d) { if (plan.items.length >= 6 && !plan.items.some(i => i.id === d.id)) return toast('Six foods is the most for one plate'); plan = Plate.toggle(plan, d.id); redoPlate(); },
  'plate-less'(d) { const i = plan.items.find(x => x.id === d.id); plan = i.parts === 1 ? Plate.toggle(plan, d.id) : Plate.share(plan, d.id, -1); redoPlate(); }, 'plate-more'(d) { plan = Plate.share(plan, d.id, 1); redoPlate(); }, 'plate-set'(d) { plan[d.k] = d.v; redoPlate(); },
  'side-add'(d) { const f = foodOf(d.id), [one, many, g] = f.pieces[0], old = plan.sides.find(s => s.id === d.id), q = old ? old.q + 1 : 1, s = { id: d.id, q, name: f.name, what: q > 1 ? `${q} ${many}` : `1 ${one}`, n: Amounts.scale(f.n, g * q) }; if (old) Object.assign(old, s); else plan.sides.push(s); redoPlate(); toast(s.what + ' added'); }, 'side-drop'(d) { plan.sides.splice(d.i, 1); redoPlate(); },
  'plate-add'() { const p = planned(); eatMeal({ name: (plan.name || Plate.say(plan)).slice(0, 70), ...p }); plan = null; },
  'plate-keep'() { open(headRow('Save this meal') + `<form class="stack" data-form="keepmeal"><label class="field">Name<input name="name" maxlength="50" value="${esc(plan.name || Plate.say(plan)).slice(0, 80)}"></label><p class="hint">It then appears under Your usual meals, one tap to add.</p><button class="btn">Save meal</button></form>`); },
  'meal-eat'(d) { const m = get('meals', d.id); put('meals', d.id, { ...m, used: Date.now() }); eatMeal({ id: d.id, name: m.name, what: m.what, n: m.n }); },
  'meal-open'(d) { const m = get('meals', d.id); open(headRow(esc(m.name)) + `<p>About ${Math.round(m.n.kcal / 10) * 10} calories.</p><button class="btn wide" data-act="meal-edit" data-id="${d.id}">Open the plate</button><button class="quiet danger" data-act="meal-drop" data-id="${d.id}">Delete this meal</button>`); }, 'meal-edit'(d) { const m = get('meals', d.id); plan = { ...JSON.parse(JSON.stringify(m.plan)), name: m.name, meal: d.id }; plateSheet(); }, 'meal-drop'(d) { remove('meals', d.id, 'Meal deleted'); addSheet(); },
  watch() { draft(); bridge.scan('watch', JSON.stringify({ watch: true, w: live.w })); },
  pics() { picsSheet(); }, pose(d) { pose = d.v; pair = null; picsSheet(); }, 'pic-take'() { const l = pics().filter(p => p.pose === pose).pop(); bridge.scan('picture', JSON.stringify({ pose, last: l ? l.id : '' })); },
  'pic-drop'(d, b) { if (b.dataset.sure) { drop('pictures', d.id); bridge.dropPicture(d.id); pair = null; picsSheet(); toast('Picture deleted'); } else { b.dataset.sure = 1; b.textContent = 'Tap again to delete for good'; } }, figures(d) { figuresSheet(d.id, null, d.code); },
  pair(d) { close(); pairWith = d.id; tab = 'scan'; render(); scrollTo(0, 0); }, 'pair-stop'() { pairWith = null; render(); },
  'food-drop'(d) { if (pairWith === d.id) pairWith = null; remove('foods', d.id, 'Product deleted'); close(); },
  copy() { open(headRow('Save or restore a copy') + `<p>${safe() ? 'Your entries are backed up at home already. A copy is an extra.' : 'Everything is kept on this phone only. If you uninstall the app or lose the phone, it goes too.'} Progress pictures aren\'t included in a copy.</p><button class="btn" data-act="copy-save">Save a copy</button><h3>Restore</h3><p>This replaces everything in the app now with the copy you choose.</p><button class="btn plain" data-act="copy-load">Choose a copy to restore</button>`); },
  'copy-save'() { bridge.saveCopy(); }, 'copy-load'() { bridge.restoreCopy(); }
};
const nudge = (id, way) => { const a = amountOf(foodOf(id)); setAmount(id, { u: a.u.id, q: Amounts.step(a.u, a.q, way) }); keep(() => foodSheet(id)); };
const again = k => { if (sheetDay) daySheet(k); render(); };
const keep = f => { const y = sheet.scrollTop; f(); sheet.scrollTop = y; };
const forms = {
  code(f) { const v = f.v.value.replace(/\D/g, ''); if (!Label.validCode(v)) return toast("That isn't a complete barcode number. Check the digits"); document.activeElement.blur(); gotCode(v); },
  figures(f) {
    const n = typed(), name = f.name.value.trim(), err = $('.error', sheet); if (!name) { f.name.focus(); return err.textContent = 'Give the product a name so you can find it again.'; }
    if (n.kcal === undefined) { f.kcal.focus(); return err.textContent = 'Enter the calories (kcal).'; }
    const id = shot.id || shot.code || 'own-' + newId(), old = get('foods', id) || {}, portion = num(f.portion.value);
    put('foods', id, { name, brand: old.brand || '', size: old.size || '', per: f.per.value, n, portion: portion > 0 ? portion : null, src: 'mine', seen: Date.now() }); if (f.portion && portion > 0 && portion !== old.portion) setAmount(id, { u: 'serving', q: 1 }); shot = null; openFood(id); toast('Product saved');
  },
  weight(f) { const v = num(f.v.value); if (!(v >= 30 && v <= 300)) return toast('Enter a weight between 30 and 300 kg'); const k = C.today(), old = get('weights', k), kg = C.round(v); put('weights', k, { kg }); document.activeElement.blur(); render(); toast(kg + ' kg saved', () => old ? put('weights', k, old) : drop('weights', k)); },
  waist(f) { const v = num(f.v.value); if (!(v >= 40 && v <= 200)) return toast('Enter a waist between 40 and 200 cm'); put('waists', C.today(), { cm: C.round(v) }); document.activeElement.blur(); render(); toast('Waist saved'); },
  'live-ex'(f) { const n = f.v.value.trim(); if (!n) return; if (live.ex.some(e => e.n.toLowerCase() === n.toLowerCase())) return toast('Already in this workout'); live.ex.push({ n, sets: [{ kg: '', reps: '' }] }); const w = get('workouts', live.w); if (w && !w.ex.includes(n)) put('workouts', live.w, { name: w.name, n: w.n, ex: [...w.ex, n], track: !!w.track }); draft(); keep(sessionSheet); },
  'edit-ex'(f) { const n = f.v.value.trim(); if (!n || editing.ex.some(e => e.toLowerCase() === n.toLowerCase())) return; editing.ex.push(n); keep(() => editSheet()); $('[data-form="edit-ex"] input').focus(); },
  faststart(f) { const at = Insights.lastAt(f.v.value, Date.now()), o = openFast(); if (!at) return toast('Enter the time you last ate'); put('fasts', o ? o.id : newId(), { start: at, end: null }); close(); toast('Clock running'); },
  fastend(f) { const at = Insights.lastAt(f.v.value, Date.now()), o = openFast(); if (!at) return toast('Enter the time you ate'); if (!o || at <= o.start) return toast('That is before the fast started. Check the time'); put('fasts', o.id, { start: o.start, end: at }); close(); toast('Fasted for ' + Insights.span(at - o.start)); },
  keepmeal(f) { const name = f.name.value.trim(); if (!name) return toast('Give the meal a name'); const id = plan.meal || newId(), { meal, ...p } = plan; put('meals', id, { name, plan: { ...p, name }, used: Date.now(), ...planned() }); plan.name = name; plan.meal = id; plateSheet(); toast('Meal saved'); },
  count(f) { const id = shot.id, n = Math.round(num(f.v.value)); if (!(n >= 2 && n <= 200)) return toast('Enter how many are in the pack'); setAmount(id, { count: n, u: 'each', q: 1 }); keep(() => foodSheet(id)); },
  quick(f) { const kcal = Math.round(num(f.kcal.value)), name = f.name.value.trim() || 'Something else'; if (!(kcal > 0 && kcal <= 5000)) return toast('Enter roughly how many calories'); const id = newId(), k = eatFor || C.today(); put('eaten', id, { date: k, name, what: '', n: { kcal } }); addSheet(); toast(name + ' added', () => { drop('eaten', id); if (sheet.open) addSheet(); }); },
  profile(f) {
    const cm = C.height(f.cm.value), born = +f.born.value, y = +C.today().slice(0, 4), err = $('.error', sheet);
    if (!cm) return err.textContent = "Enter your height like 178 cm or 5'10."; if (!(born > y - 100 && born <= y - 18)) return err.textContent = 'Enter your year of birth as four digits. These sums are for adults only.';
    if (!f.sex.value) return err.textContent = 'Choose your sex. The energy estimate needs it.'; if (!f.lower.value) return err.textContent = 'Choose a background, so the right limits are used.';
    put('meta', 'profile', { cm, born, sex: f.sex.value, lower: f.lower.value === '1', active: +f.active.value }); close(); toast('Details saved');
  }
};
document.addEventListener('click', e => { const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; month = null; find = ''; render(); scrollTo(0, 0); return; } const b = e.target.closest('[data-act]'); if (b) acts[b.dataset.act](b.dataset, b); else hover(e); });
document.addEventListener('pointermove', hover);
document.addEventListener('submit', e => { e.preventDefault(); forms[e.target.dataset.form](e.target.elements); });
document.addEventListener('input', e => { const t = e.target; if (t.dataset.set && live) { const [i, j, f] = t.dataset.set.split(','); live.ex[i].sets[j][f] = t.value; draft(); } else if ('note' in t.dataset && live) { live.note = t.value; draft(); } else if ('ename' in t.dataset && editing) editing.name = t.value; else if ('find' in t.dataset) { find = t.value; $('#found').innerHTML = foodList(); } else if ('eatfind' in t.dataset) { foodFind = t.value; $('#eatlist').innerHTML = eatList(); } else if (t.dataset.exact) { const g = num(t.value), id = t.dataset.exact; if (g > 0) { setAmount(id, { u: 'exact', q: Math.min(5000, g) }); clearTimeout(exactTimer); exactTimer = setTimeout(() => { if (t.isConnected) { const at = t.selectionStart; keep(() => foodSheet(id)); const n = $('[data-exact]'); if (n) { n.focus(); n.setSelectionRange(at, at); } } }, 700); } } else if (t.dataset.run && live) { live.run[t.dataset.run] = t.value; draft(); $('#pace').textContent = livePace(); } else if ('track' in t.dataset && editing) editing.track = t.checked; else if (t.dataset.pair !== undefined) { const v = [...document.querySelectorAll('[data-pair]')].map(x => x.value); pair = v; picsSheet(); } else if (t.closest('[data-form=figures]')) sums(); });

/* ---- called by the phone ---- */
window.goBack = () => { if (sheet.open) { close(); return true; } if (tab !== 'today') { tab = 'today'; render(); return true; } return false; };
window.refresh = text => { reload(); const a = document.activeElement; if (!(a && a.closest('#view') && a.tagName === 'INPUT' && a.value)) render(); if (text) { if (sheet.open) close(); toast(text); } };
reload(); seed(); addRuns(); render();

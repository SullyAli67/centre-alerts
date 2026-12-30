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
  return { all: () => JSON.stringify(m), put: (k, i, j) => { (m[k] = m[k] || {})[i] = JSON.parse(j); }, remove: (k, i) => { if (m[k]) m[k][i] = { gone: true }; }, saveCopy() {}, restoreCopy() {}, version: () => 'test' };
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
  Object.entries(start).forEach(([name, ex], i) => put('workouts', name.toLowerCase(), { name, ex, n: i }));
  put('meta', 'seeded', { yes: true });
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
      <h2>Weight</h2>${weighRow()}${last ? `<p class="hint">Last: ${last.kg} kg, ${ago(last.d)}</p>` : '<p class="hint">Weigh yourself whenever you like. Once or twice a week is plenty.</p>'}</section></div>`;
  },
  workouts() {
    const all = sessions();
    return `<h1>Workouts</h1><div class="cols"><section><ul class="rows">${workouts().map(w => { const l = all.find(s => s.w === w.id); return `<li><button data-act="start" data-id="${w.id}"><b>${esc(w.name)}</b><span>${w.ex.length ? plural(w.ex.length, 'exercise') : 'No exercises listed'}${l ? ', last done ' + ago(l.date) : ''}</span></button><button class="quiet" data-act="edit" data-id="${w.id}" aria-label="Edit ${esc(w.name)}">Edit</button></li>`; }).join('')}</ul>
      <button class="btn" data-act="edit" data-id="">Add a workout</button></section>
      <section><h2>What you've done</h2>${all.length ? `<ul class="rows">${all.slice(0, 40).map(s => `<li><button data-act="open-session" data-id="${s.id}"><b>${esc(s.name)}</b><span>${nice(s.date, { weekday: 'short', day: 'numeric', month: 'short' })}${setCount(s) ? ', ' + plural(setCount(s), 'set') : ''}${s.note ? ', ' + esc(s.note) : ''}</span></button></li>`).join('')}</ul>` : '<p class="hint">Nothing logged yet. Tap a workout to start one, or use the one-tap buttons on Today.</p>'}</section></div>`;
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
      <div class="cols">${strength}<section><h2>What's working</h2>${patterns(pts, now)}</section></div>
      <section class="foot">${p ? '<button class="quiet" data-act="profile">Change my details</button>' : ''}<button class="quiet" data-act="copy">Save or restore a copy</button><p class="hint">These are estimates for spotting patterns, not medical advice. Version ${esc(bridge.version())}.</p></section>`;
  }
};
const setCount = s => Object.values(s.sets || {}).reduce((n, a) => n + a.length, 0);
const weighRow = () => '<form class="inline" data-form="weight"><input inputmode="decimal" name="v" aria-label="Weight in kilograms" placeholder="Today\'s weight"><span>kg</span><button class="btn">Save</button></form>';

function patterns(pts, now) {
  const days = daysMap(), ss = sessions(), out = [];
  const say = (field, word) => {
    const r = C.pattern(days, ss, pts, now, field); if (r.mid === undefined) return r;
    const f = v => Math.abs(v) < 0.05 ? 'stayed level' : (v < 0 ? 'fell ' : 'rose ') + Math.abs(v).toFixed(1) + ' kg';
    out.push(`<p>In weeks with ${plural(r.mid, word)} or more, your weight ${f(r.more)} on average. In the other weeks it ${f(r.less)}.</p>`); return r;
  };
  const a = say('good', 'good day'); say('workouts', 'workout');
  const since = C.add(now, -29), tally = {};
  list('days').filter(d => d.id >= since && d.s !== 'good').forEach(d => (d.why || []).forEach(w => tally[w] = (tally[w] || 0) + 1));
  const top = Object.entries(tally).sort((x, y) => y[1] - x[1])[0];
  if (top && top[1] > 1) out.push(`<p>"${esc(top[0])}" threw you off most in the last 30 days, ${top[1]} times.</p>`);
  if (out.length) return out.join('') + '<p class="hint">Patterns in your own records, not proof of cause.</p>';
  return `<p class="hint">After about six weeks of marking days and weighing in, this compares your better weeks with the rest.${a.weeks ? ` You have ${plural(a.weeks, 'usable week')} so far.` : ''}</p>`;
}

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
function open(html) { sheet.innerHTML = '<div class="in">' + html + '</div>'; if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; }
function close() { sheetDay = null; live = null; if (sheet.open) sheet.close(); render(); }
const headRow = t => `<div class="head"><h2>${t}</h2><button class="quiet" data-act="close">Close</button></div>`;
function daySheet(k) { sheetDay = k; const d = get('days', k); open(headRow(nice(k)) + choices(k, d && d.s) + reasons(k, d) + `<h3>Workouts</h3>${trainChips(k)}`); }

function startSession(wid, date) {
  const old = get('meta', 'draft'); if (old) { live = old; storeSession(); }   // an unfinished one is saved, never lost
  const w = get('workouts', wid), id = newId();
  live = { id, w: wid, name: w.name, date, note: '', ex: w.ex.map(n => ({ n, sets: [{ kg: '', reps: '' }] })), fresh: true }; sessionSheet();
}
function openSession(id) {
  const s = get('sessions', id), w = get('workouts', s.w), names = [...new Set([...Object.keys(s.sets || {}), ...(w ? w.ex : [])])];
  live = { id, w: s.w, name: s.name, date: s.date, note: s.note || '', ex: names.map(n => ({ n, sets: ((s.sets || {})[n] || [{ kg: '', reps: '' }]).map(x => ({ kg: x.kg == null ? '' : x.kg, reps: x.reps == null ? '' : x.reps })) })) }; sessionSheet();
}
const draft = () => put('meta', 'draft', live);
function lastTime(n) {
  const s = sessions().find(s => s.id !== live.id && s.date <= live.date && (s.sets || {})[n]); if (!s) return '';
  return `Last time (${ago(s.date)}): ` + s.sets[n].map(x => (x.kg ? x.kg + ' kg' : '') + (x.kg && x.reps ? ' × ' : '') + (x.reps ? x.reps + (x.kg ? '' : ' reps') : '')).join(', ');
}
function sessionSheet() {
  open(headRow(esc(live.name)) + `<p class="hint">${nice(live.date)}. Fill in as much or as little as you like.</p>` + live.ex.map((e, i) => `<fieldset><legend>${esc(e.n)}</legend>${lastTime(e.n) ? `<p class="hint">${esc(lastTime(e.n))}</p>` : ''}${e.sets.map((s, j) => `<div class="set"><span>Set ${j + 1}</span><label><input inputmode="decimal" data-set="${i},${j},kg" value="${esc(s.kg)}" aria-label="Weight, ${esc(e.n)} set ${j + 1}">kg</label><label><input inputmode="numeric" data-set="${i},${j},reps" value="${esc(s.reps)}" aria-label="Reps, ${esc(e.n)} set ${j + 1}">reps</label><button class="quiet" data-act="set-del" data-i="${i}" data-j="${j}" aria-label="Remove set ${j + 1}">×</button></div>`).join('')}<button class="quiet" data-act="set-add" data-i="${i}">Add a set</button></fieldset>`).join('') +
    `<form class="inline" data-form="live-ex"><input name="v" maxlength="40" aria-label="Exercise name" placeholder="Add an exercise"><button class="btn plain">Add</button></form><label class="field">Note<input data-note maxlength="200" value="${esc(live.note)}" placeholder="Bench felt strong"></label><div class="actions"><button class="btn" data-act="session-save">Save workout</button><button class="quiet danger" data-act="session-drop">${live.fresh ? 'Discard' : 'Delete workout'}</button></div>`);
}
function storeSession() {
  const sets = {};
  live.ex.forEach(e => { const a = e.sets.map(s => ({ kg: num(s.kg), reps: num(s.reps) })).filter(s => s.reps > 0 || s.kg > 0); if (a.length) sets[e.n] = a; });
  put('sessions', live.id, { date: live.date, w: live.w, name: live.name, note: (live.note || '').trim(), sets }); drop('meta', 'draft');
}
function saveSession() { storeSession(); close(); toast('Workout saved'); }
let editing = null;
function editSheet(id) {
  if (id !== undefined) { const w = id && get('workouts', id); editing = w ? { id, name: w.name, ex: w.ex.slice(), n: w.n } : { id: '', name: '', ex: [], n: Date.now() }; }
  open(headRow(editing.id ? 'Edit workout' : 'New workout') + `<label class="field">Name<input data-ename maxlength="30" value="${esc(editing.name)}" placeholder="Upper body"></label><h3>Exercises</h3>${editing.ex.length ? `<ul class="rows plainrows">${editing.ex.map((n, i) => `<li><b>${esc(n)}</b><button class="quiet" data-act="ex-del" data-i="${i}" aria-label="Remove ${esc(n)}">Remove</button></li>`).join('')}</ul>` : '<p class="hint">Optional. Leave it empty for something like a walk.</p>'}
    <form class="inline" data-form="edit-ex"><input name="v" maxlength="40" aria-label="Exercise name" placeholder="Exercise name"><button class="btn plain">Add</button></form><div class="actions"><button class="btn" data-act="edit-save">Save</button>${editing.id ? '<button class="quiet danger" data-act="edit-drop">Delete</button>' : ''}</div>`);
}
function profileSheet() {
  const p = get('meta', 'profile') || {}, opt = (v, t, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${t}</option>`;
  open(headRow('Your details') + `<form data-form="profile" class="stack"><label class="field">Height<input name="cm" value="${p.cm ? p.cm + ' cm' : ''}" placeholder="178 cm, or 5'10"></label><label class="field">Year of birth<input name="born" inputmode="numeric" maxlength="4" value="${p.born || ''}"></label>
    <label class="field">Sex<select name="sex">${opt('', 'Choose', p.sex || '')}${opt('m', 'Male', p.sex)}${opt('f', 'Female', p.sex)}</select></label>
    <label class="field">Background<select name="lower">${opt('', 'Choose', p.lower === undefined ? '' : 'x')}${opt('1', 'South Asian, Chinese, other Asian, Middle Eastern, Black African or African-Caribbean', p.lower === true ? 1 : 'x')}${opt('0', 'Any other background', p.lower === false ? 0 : 'x')}</select><small>The NHS uses lower body mass index limits for some backgrounds, because health risks start at a lower weight.</small></label>
    <label class="field">How active you are<select name="active">${ACTIVE.map(([v, t]) => opt(v, t, p.active || 1.375)).join('')}</select></label><p class="error" role="alert"></p><button class="btn">Save my details</button></form>`);
}

let toastTimer;
function toast(t, undo) { const el = $('#toast'); el.innerHTML = `<span>${esc(t)}</span>${undo ? '<button>Undo</button>' : ''}`; if (undo) $('button', el).onclick = () => { undo(); el.hidden = true; render(); }; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => el.hidden = true, undo ? 6000 : 2500); (sheet.open ? sheet : document.body).append(el); }
sheet.addEventListener('close', () => { document.body.append($('#toast')); if (sheetDay || live || editing) { sheetDay = null; live = null; editing = null; render(); } });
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
  'edit-save'() { const n = editing.name.trim(); if (!n) { $('[data-ename]').focus(); return toast('Give the workout a name'); } put('workouts', editing.id || newId(), { name: n, ex: editing.ex, n: editing.n }); editing = null; close(); },
  'edit-drop'() { const id = editing.id; editing = null; remove('workouts', id, 'Workout deleted. Past sessions are kept'); close(); },
  month(d) { const c = C.parse(month || C.today()); c.setDate(1); c.setMonth(c.getMonth() + +d.v); month = C.key(c); render(); },
  range(d) { range = +d.v; render(); }, profile() { profileSheet(); }, close,
  weights() { open(headRow('Every weigh-in') + `<ul class="rows plainrows">${weights().reverse().map(w => `<li><b>${w.kg} kg</b><span>${nice(w.d, { day: 'numeric', month: 'short', year: 'numeric' })}</span><button class="quiet" data-act="weight-del" data-k="${w.d}">Delete</button></li>`).join('')}</ul>`); },
  'weight-del'(d) { const old = db.weights[d.k]; drop('weights', d.k); acts.weights(); toast('Weigh-in deleted', () => { put('weights', d.k, old); acts.weights(); }); },
  copy() { open(headRow('Save or restore a copy') + '<p>Everything is kept on this phone only. If you uninstall the app or lose the phone, it goes too, so save a copy now and then until home syncing is added.</p><button class="btn" data-act="copy-save">Save a copy</button><h3>Restore</h3><p>This replaces everything in the app now with the copy you choose.</p><button class="btn plain" data-act="copy-load">Choose a copy to restore</button>'); },
  'copy-save'() { bridge.saveCopy(); }, 'copy-load'() { bridge.restoreCopy(); }
};
const again = k => { if (sheetDay) daySheet(k); render(); };
const keep = f => { const y = sheet.scrollTop; f(); sheet.scrollTop = y; };
const forms = {
  weight(f) { const v = num(f.v.value); if (!(v >= 30 && v <= 300)) return toast('Enter a weight between 30 and 300 kg'); const k = C.today(), old = get('weights', k), kg = C.round(v); put('weights', k, { kg }); document.activeElement.blur(); render(); toast(kg + ' kg saved', () => old ? put('weights', k, old) : drop('weights', k)); },
  waist(f) { const v = num(f.v.value); if (!(v >= 40 && v <= 200)) return toast('Enter a waist between 40 and 200 cm'); put('waists', C.today(), { cm: C.round(v) }); document.activeElement.blur(); render(); toast('Waist saved'); },
  'live-ex'(f) { const n = f.v.value.trim(); if (!n) return; if (live.ex.some(e => e.n.toLowerCase() === n.toLowerCase())) return toast('Already in this workout'); live.ex.push({ n, sets: [{ kg: '', reps: '' }] }); const w = get('workouts', live.w); if (w && !w.ex.includes(n)) put('workouts', live.w, { name: w.name, n: w.n, ex: [...w.ex, n] }); draft(); keep(sessionSheet); },
  'edit-ex'(f) { const n = f.v.value.trim(); if (!n || editing.ex.some(e => e.toLowerCase() === n.toLowerCase())) return; editing.ex.push(n); keep(() => editSheet()); $('[data-form="edit-ex"] input').focus(); },
  profile(f) {
    const cm = C.height(f.cm.value), born = +f.born.value, y = +C.today().slice(0, 4), err = $('.error', sheet);
    if (!cm) return err.textContent = "Enter your height like 178 cm or 5'10."; if (!(born > y - 100 && born <= y - 18)) return err.textContent = 'Enter your year of birth as four digits. These sums are for adults only.';
    if (!f.sex.value) return err.textContent = 'Choose your sex. The energy estimate needs it.'; if (!f.lower.value) return err.textContent = 'Choose a background, so the right limits are used.';
    put('meta', 'profile', { cm, born, sex: f.sex.value, lower: f.lower.value === '1', active: +f.active.value }); close(); toast('Details saved');
  }
};
document.addEventListener('click', e => { const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; month = null; render(); scrollTo(0, 0); return; } const b = e.target.closest('[data-act]'); if (b) acts[b.dataset.act](b.dataset); else hover(e); });
document.addEventListener('pointermove', hover);
document.addEventListener('submit', e => { e.preventDefault(); forms[e.target.dataset.form](e.target.elements); });
document.addEventListener('input', e => { const t = e.target; if (t.dataset.set && live) { const [i, j, f] = t.dataset.set.split(','); live.ex[i].sets[j][f] = t.value; draft(); } else if ('note' in t.dataset && live) { live.note = t.value; draft(); } else if ('ename' in t.dataset && editing) editing.name = t.value; });

/* ---- called by the phone ---- */
window.goBack = () => { if (sheet.open) { close(); return true; } if (tab !== 'today') { tab = 'today'; render(); return true; } return false; };
window.refresh = text => { reload(); const a = document.activeElement; if (!(a && a.closest('#view') && a.tagName === 'INPUT' && a.value)) render(); if (text) { if (sheet.open) close(); toast(text); } };
reload(); seed(); render();

/* All the sums, kept apart from the screens so they can be tested on their own. */
(function (root) {
  const DAY = 864e5;
  const pad = n => String(n).padStart(2, '0');
  const key = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parse = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const add = (k, n) => { const d = parse(k); d.setDate(d.getDate() + n); return key(d); };
  const gap = (a, b) => Math.round((parse(b) - parse(a)) / DAY);
  // Up to 3 in the morning still belongs to the day before. Store.kt uses the same rule.
  const today = (now = Date.now()) => key(new Date(now - 3 * 36e5));
  const monday = k => add(k, -((parse(k).getDay() + 6) % 7));
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const round = (n, p = 1) => Math.round(n * 10 ** p) / 10 ** p;

  /* Smoothed weight. Each new reading pulls the line towards it; the longer the gap
     since the last reading, the harder it pulls. */
  function trend(points) {
    let t = null, last = null;
    return points.map(p => {
      t = t === null ? p.kg : t + (1 - Math.pow(0.9, Math.max(1, gap(last, p.d)))) * (p.kg - t);
      last = p.d;
      return { d: p.d, kg: p.kg, t };
    });
  }

  /* Kilograms a week, from a straight line through the last four weeks of readings. */
  function weeklyRate(points, now) {
    const r = points.filter(p => gap(p.d, now) <= 28 && gap(p.d, now) >= 0);
    if (r.length < 4 || gap(r[0].d, r[r.length - 1].d) < 10) return null;
    const x = r.map(p => gap(r[0].d, p.d)), y = r.map(p => p.kg), mx = mean(x), my = mean(y);
    const top = x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0), low = x.reduce((s, v) => s + (v - mx) ** 2, 0);
    return top / low * 7;
  }

  const bmi = (kg, cm) => kg / (cm / 100) ** 2;
  // NHS bands. 'lower' is for South Asian, Chinese, other Asian, Middle Eastern, Black African and African-Caribbean backgrounds.
  const cuts = lower => lower ? [18.5, 23, 27.5] : [18.5, 25, 30];
  const bmiBand = (b, lower) => { const c = cuts(lower); b = round(b); return b < c[0] ? 'Underweight' : b < c[1] ? 'Healthy weight' : b < c[2] ? 'Overweight' : 'Obese'; };
  // NICE bands for waist divided by height.
  const waistBand = r => { r = Math.floor(r * 100 + 1e-6) / 100; return r < 0.4 ? 'Below the usual range' : r < 0.5 ? 'Healthy' : r < 0.6 ? 'Increased risk' : 'High risk'; };

  /* Mifflin-St Jeor resting energy, times how active you are. */
  function energy(kg, cm, age, sex, active) {
    const rest = 10 * kg + 6.25 * cm - 5 * age + (sex === 'f' ? -161 : 5);
    const r50 = n => Math.round(n / 50) * 50;
    return { rest, day: rest * active, low: r50(rest * active * 0.9), high: r50(rest * active * 1.1) };
  }

  /* Epley estimate of a one-lift maximum. Unreliable above 12 reps, so not given there. */
  const oneMax = (kg, reps) => !(kg > 0) || !(reps >= 1) || reps > 12 ? null : reps === 1 ? kg : kg * (1 + reps / 30);

  function lifts(sessions) {
    const out = {};
    sessions.slice().sort((a, b) => a.date < b.date ? -1 : 1).forEach(s => Object.entries(s.sets || {}).forEach(([name, sets]) => {
      const best = Math.max(0, ...sets.map(x => oneMax(x.kg, x.reps) || 0));
      if (!best) return;
      const list = out[name] = out[name] || [], prev = list[list.length - 1];
      if (prev && prev.d === s.date) prev.max = Math.max(prev.max, best); else list.push({ d: s.date, max: best });
    }));
    return out;
  }

  function weekCounts(days, sessions, mon) {
    let good = 0, ok = 0, off = 0;
    for (let i = 0; i < 7; i++) { const s = (days[add(mon, i)] || {}).s; if (s === 'good') good++; if (s === 'ok') ok++; if (s === 'off') off++; }
    const end = add(mon, 6);
    return { good, ok, off, closed: good + ok + off, workouts: sessions.filter(s => s.date >= mon && s.date <= end).length };
  }

  /* Do weeks with more good days (or workouts) go with a falling weight?
     Compares each full week's average weight with the week before. */
  function pattern(days, sessions, points, now, field) {
    const by = {};
    points.forEach(p => { const m = monday(p.d); (by[m] = by[m] || []).push(p.kg); });
    const rows = Object.keys(by).filter(m => m < monday(now) && by[add(m, -7)])
      .map(m => ({ change: mean(by[m]) - mean(by[add(m, -7)]), ...weekCounts(days, sessions, m) }))
      .filter(r => r.closed >= 4);
    if (rows.length < 6) return { weeks: rows.length };
    const sorted = rows.map(r => r[field]).sort((a, b) => a - b), mid = sorted[Math.floor(sorted.length / 2)];
    const more = rows.filter(r => r[field] >= mid), less = rows.filter(r => r[field] < mid);
    if (more.length < 2 || less.length < 2) return { weeks: rows.length, flat: true };
    return { weeks: rows.length, mid, more: mean(more.map(r => r.change)), less: mean(less.map(r => r.change)) };
  }

  function height(text) {
    const s = String(text).trim().toLowerCase();
    const ft = s.match(/^(\d)\s*(?:'|’|ft|feet|foot)\s*(\d{1,2}(?:\.\d)?)?\s*(?:"|”|''|in|inches)?$/);
    const cm = ft ? (+ft[1] * 12 + +(ft[2] || 0)) * 2.54 : +s.replace(/\s*cm$/, '').replace(',', '.');
    return cm >= 120 && cm <= 230 ? round(cm) : null;
  }

  root.Calc = { key, parse, add, gap, today, monday, mean, round, trend, weeklyRate, bmi, cuts, bmiBand, waistBand, energy, oneMax, lifts, weekCounts, pattern, height };
  if (typeof module !== 'undefined') module.exports = root.Calc;
})(typeof window !== 'undefined' ? window : globalThis);

/* What your records can honestly tell you. Trends carry their uncertainty; comparisons must beat a
   shuffle test (would a random reshuffle of your own days look this good?), stricter the more are tried. */
(function (root) {
  const C = root.Calc || require('./calc.js'), mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  function random(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const shuffled = (a, r) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  /* Chance of a gap this big between two groups if there were nothing in it. */
  function gapTest(a, b, runs = 3000) { const all = [...a, ...b], seen = Math.abs(mean(a) - mean(b)), r = random(7); let hit = 0; for (let i = 0; i < runs; i++) { const s = shuffled(all, r); if (Math.abs(mean(s.slice(0, a.length)) - mean(s.slice(a.length))) >= seen - 1e-12) hit++; } return (hit + 1) / (runs + 1); }
  function link(x, y) { const mx = mean(x), my = mean(y); let a = 0, b = 0, c = 0; x.forEach((v, i) => { a += (v - mx) * (y[i] - my); b += (v - mx) ** 2; c += (y[i] - my) ** 2; }); return b && c ? a / Math.sqrt(b * c) : 0; }
  function linkTest(x, y, runs = 3000) { const seen = Math.abs(link(x, y)), r = random(11); let hit = 0; for (let i = 0; i < runs; i++) if (Math.abs(link(x, shuffled(y, r))) >= seen - 1e-12) hit++; return (hit + 1) / (runs + 1); }

  /* Kilograms a week over the last four weeks, with the range it could really be (95%). */
  function weightTrend(points, now) {
    const p = points.filter(q => { const g = C.gap(q.d, now); return g >= 0 && g <= 28; }), n = p.length;
    if (n < 5 || C.gap(p[0].d, p[n - 1].d) < 10) return null;
    const x = p.map(q => C.gap(p[0].d, q.d)), y = p.map(q => q.kg), mx = mean(x), my = mean(y), sxx = x.reduce((s, v) => s + (v - mx) ** 2, 0);
    const b = x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0) / sxx, left = y.map((v, i) => v - my - b * (x[i] - mx)), sd = Math.sqrt(left.reduce((s, v) => s + v * v, 0) / (n - 2)), df = n - 2, t = 1.96 + 2.37 / df + 3.2 / df ** 2, e = t * sd / Math.sqrt(sxx) * 7;
    return { week: b * 7, low: b * 7 - e, high: b * 7 + e, sure: Math.abs(b * 7) > e, swing: sd, n, days: C.gap(points[0].d, now) };
  }

  const kmOf = r => r.dist * (r.unit === 'mi' ? 1.609344 : 1);
  function build({ days, sessions, weights, workouts, fasts = [], now }) {
    const out = [], one = n => C.round(Math.abs(n)).toFixed(1), say = (title, text, why, tone = '') => out.push({ title, text, why, tone });
    const w = weightTrend(weights, now);
    if (w) {
      if (!w.sure) say('Weight', `No clear direction yet. The last four weeks fit anything from ${w.low < 0 ? 'losing ' + one(w.low) : 'gaining ' + one(w.low)} to ${w.high > 0 ? 'gaining ' + one(w.high) : 'losing ' + one(w.high)} kg a week.`, 'A straight line is fitted through your weigh-ins, and the range shows where the true rate probably lies (a 95% confidence interval). When it includes zero, day-to-day noise could explain the change. More weigh-ins narrow it.');
      else {
        const lo = Math.min(Math.abs(w.low), Math.abs(w.high)), hi = Math.max(Math.abs(w.low), Math.abs(w.high)), down = w.week < 0;
        say('Weight', `You're ${down ? 'losing' : 'gaining'} about ${one(w.week)} kg a week, and it's a real trend: probably between ${lo.toFixed(1)} and ${hi.toFixed(1)}.${w.days >= 28 ? ` That fits eating roughly ${Math.round(Math.abs(w.week) * 1100 / 50) * 50} calories a day ${down ? 'less' : 'more'} than you use.` : ''}`, `The range is a 95% confidence interval from a line through your last four weeks. ${w.days >= 28 ? 'The calorie figure uses the common estimate of about 7,700 calories in a kilogram of body fat. It is approximate, because some of any change is water and muscle.' : "The calorie estimate appears after four weeks, because early loss is partly water."}`, down ? 'good' : '');
      }
      if (w.n >= 6 && w.swing >= 0.2) say('Normal ups and downs', `Your weight usually lands within about ${C.round(w.swing * 2).toFixed(1)} kg either side of your trend. A single reading inside that isn't fat gained or lost.`, 'This is twice the typical distance of your own weigh-ins from your trend line. Water, salt, food still being digested and time of day cause most of it.');
    }
    const last7 = sessions.filter(s => { const g = C.gap(s.date, now); return g >= 0 && g < 7; }), lift = s => (workouts[s.w] && workouts[s.w].ex.length) || Object.keys(s.sets || {}).length;
    if (last7.length) {
      const mins = Math.round(last7.reduce((t, s) => t + (s.run && s.run.secs ? s.run.secs / 60 * (/run|jog|interval/i.test(s.name) ? 2 : 1) : 0), 0)), str = new Set(last7.filter(lift).map(s => s.date)).size;
      say('Activity in the last 7 days', `${mins} of 150 active minutes, and ${str} of 2 strength days.${mins >= 150 && str >= 2 ? ' You met both.' : ''}`, 'The UK guideline for adults is 150 minutes of moderate activity a week, or 75 of vigorous, plus strengthening work on 2 days. Running counts double here because it is vigorous. Only sessions with a time count towards minutes.', mins >= 150 && str >= 2 ? 'good' : '');
    }
    const runs = sessions.filter(s => s.run && s.run.dist && /run|jog/i.test(s.name)).sort((a, b) => a.date < b.date ? -1 : 1), last = runs[runs.length - 1];
    if (last) {
      const before = runs.filter(s => s !== last && s.date <= last.date && C.gap(s.date, last.date) <= 30), recent = runs.filter(s => C.gap(s.date, now) <= 30 && s.date <= now), mi = last.run.unit === 'mi', show = km => `${C.round(mi ? km / 1.609344 : km)} ${mi ? 'miles' : 'km'}`;
      const why = 'A 2025 study of 5,205 runners in the British Journal of Sports Medicine found more overuse injuries after any single run over 10% longer than the longest in the previous 30 days. Weekly totals predicted injuries less well.';
      if (before.length >= 2 && C.gap(last.date, now) <= 7 && kmOf(last.run) > 1.1 * Math.max(...before.map(s => kmOf(s.run)))) say('That was a big jump', `Your last run was ${show(kmOf(last.run))}. Your longest in the month before was ${show(Math.max(...before.map(s => kmOf(s.run))))}. Take the next one or two easier.`, why, 'care');
      else if (recent.length >= 2) say('Your next run', `Up to about ${show(1.1 * Math.max(...recent.map(s => kmOf(s.run))))} keeps you within the safer range.`, why);
      const fit = runs.filter(s => s.run.bpm && s.run.secs && C.gap(s.date, now) <= 120);
      if (fit.length >= 8) { const x = fit.map(s => C.gap(fit[0].date, s.date)), y = fit.map(s => kmOf(s.run) * 1000 / (s.run.secs / 60) / s.run.bpm); if (new Set(x).size > 4 && linkTest(x, y) < 0.05) { const up = link(x, y) > 0; say('Running fitness', up ? "You're getting fitter: you cover more ground for each heartbeat than you did." : "You're covering less ground for each heartbeat lately. Heat, tiredness, hills or illness can all do that.", 'This divides speed by average heart rate for each run over the last four months, then checks the trend against chance.', up ? 'good' : ''); } }
    }
    /* Comparisons inside your own days. */
    const tests = [], rated = Object.keys(days).filter(k => k <= now && C.gap(k, now) <= 180), good = k => days[k].s === 'good' ? 1 : 0, split = (name, f, text, need = 8) => { const a = rated.filter(f), b = rated.filter(k => !f(k)); if (a.length < need || b.length < need) return; const A = a.map(good), B = b.map(good); tests.push({ p: gapTest(A, B), text: text(mean(A), mean(B)), tone: mean(A) > mean(B) ? 'good' : '' }); };
    const pc = v => Math.round(v * 100) + '%', trained = new Set(sessions.map(s => s.date));
    split('train', k => trained.has(k), (a, b) => `${pc(a)} of the days you train are Good, against ${pc(b)} of the days you don't.`);
    split('after', k => trained.has(C.add(k, -1)), (a, b) => `The day after training is Good ${pc(a)} of the time, against ${pc(b)} otherwise.`);
    const fasted = new Set(fasts.filter(f => f.end && f.end - f.start >= 14 * 36e5).map(f => C.today(f.end))); split('fast', k => fasted.has(k), (a, b) => `${pc(a)} of your days with a fast of 14 hours or more are Good, against ${pc(b)} of the rest.`);
    split('weekend', k => [0, 5, 6].includes(C.parse(k).getDay()), (a, b) => `Fridays to Sundays are Good ${pc(a)} of the time, against ${pc(b)} from Monday to Thursday.`);
    const by = {}; weights.forEach(q => { const m = C.monday(q.d); (by[m] = by[m] || []).push(q.kg); });
    const list = Object.entries(sessions.length ? { good: 'good days', workouts: 'workouts' } : { good: 'good days' }), dayMap = days;
    const weeks = Object.keys(by).filter(m => m < C.monday(now) && by[C.add(m, -7)]).map(m => ({ change: mean(by[m]) - mean(by[C.add(m, -7)]), ...C.weekCounts(dayMap, sessions, m) })).filter(r => r.closed >= 4);
    if (weeks.length >= 8) list.forEach(([f, name]) => { const x = weeks.map(r => r[f]), y = weeks.map(r => r.change); if (new Set(x).size < 2) return; tests.push({ p: linkTest(x, y), text: link(x, y) < 0 ? `Weeks with more ${name} are weeks your weight falls more.` : `Weeks with more ${name} are not the weeks your weight falls. Portions on those days may be worth a look.`, tone: link(x, y) < 0 ? 'good' : '' }); });
    const found = tests.filter(t => t.p < 0.05 / tests.length);
    found.forEach(t => say('A pattern', t.text, `If nothing were going on, a gap this big would turn up by luck about ${t.p < 0.001 ? 'less than once in 1,000' : `${Math.max(1, Math.round(t.p * 1000))} times in 1,000`}. It shows the two go together, not that one causes the other.`, t.tone));
    return { out, tested: tests.length, found: found.length, rated: rated.length, weeks: weeks.length };
  }

  /* Fasting: just a clock. */
  const span = ms => { const m = Math.max(0, Math.floor(ms / 6e4)); return `${Math.floor(m / 60)} h ${m % 60} min`; };
  /* "18:30" means the most recent half past six in the evening. */
  function lastAt(text, now) { const m = String(text).match(/^(\d{1,2}):(\d{2})$/); if (!m || +m[1] > 23 || +m[2] > 59) return null; const d = new Date(now); d.setHours(+m[1], +m[2], 0, 0); if (d.getTime() > now) d.setDate(d.getDate() - 1); return d.getTime(); }

  root.Insights = { weightTrend, gapTest, linkTest, build, span, lastAt };
  if (typeof module !== 'undefined') module.exports = root.Insights;
})(typeof window !== 'undefined' ? window : globalThis);

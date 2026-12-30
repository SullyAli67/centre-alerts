const t = require('node:test'), a = require('node:assert'), C = require('../src/main/assets/calc.js'), I = require('../src/main/assets/insights.js');
const now = '2026-12-30', rnd = s => () => (s = s * 16807 % 2147483647) / 2147483647;
const noisy = (rate, sd, seed, step = 2) => { const r = rnd(seed), o = []; for (let i = 28; i >= 0; i -= step) o.push({ d: C.add(now, -i), kg: 85 - rate * (28 - i) / 7 + (r() + r() + r() - 1.5) * sd * 2 }); return o; };
t('a real loss is called real, with a range round it', () => { const w = I.weightTrend(noisy(0.5, 0.4, 5), now); a.ok(w.sure); a.ok(w.low < -0.5 && w.high > -0.5 || Math.abs(w.week + 0.5) < 0.2); a.ok(w.high < 0); });
t('noise alone is rarely called a trend', () => { let wrong = 0; for (let s = 1; s <= 200; s++) if (I.weightTrend(noisy(0, 0.6, s * 37), now).sure) wrong++; a.ok(wrong <= 20, wrong + ' of 200'); });
t('too little data says nothing', () => { a.equal(I.weightTrend(noisy(0.5, 0.3, 3).slice(-3), now), null); a.deepEqual(I.build({ days: {}, sessions: [], weights: [], workouts: {}, now }).out, []); });
const life = (seed, effect) => { const r = rnd(seed), days = {}, sessions = []; for (let i = 120; i > 0; i--) { const k = C.add(now, -i), tr = i % 3 === 0; if (tr) sessions.push({ date: k, w: 'push', name: 'Push', sets: {} }); days[k] = { s: r() < 0.5 + (tr ? effect : 0) ? 'good' : 'ok' }; } return { days, sessions, weights: [], workouts: { push: { ex: ['Bench'] } }, now }; };
t('a real pattern is found', () => { const b = I.build(life(9, 0.45)); a.ok(b.out.some(x => /days you train/.test(x.text)), JSON.stringify(b)); });
t('random days rarely produce a pattern', () => { let f = 0; for (let s = 1; s <= 60; s++) if (I.build(life(s * 101, 0)).found) f++; a.ok(f <= 7, f + ' of 60'); });
const run = (ago, dist, secs, bpm) => ({ date: C.add(now, -ago), w: 'run', name: 'Run', sets: {}, run: { dist, unit: 'km', secs, bpm } });
const only = sessions => I.build({ days: {}, sessions, weights: [], workouts: { run: { ex: [] } }, now }).out;
t('running', () => {
  a.ok(only([run(20, 5, 1900), run(10, 5.2, 1900), run(1, 8, 3000)]).some(x => x.title === 'That was a big jump')); const n = only([run(20, 5, 1900), run(10, 5.2, 1900), run(1, 5, 1900)]).find(x => x.title === 'Your next run'); a.match(n.text, /5\.7 km/);
  const fit = Array.from({ length: 10 }, (_, i) => run(100 - i * 10, 5, 2000 - i * 40, 155 - i)); a.ok(only(fit).some(x => /fitter/.test(x.text)));
  a.match(only([run(1, 5, 2400)]).find(x => /Activity/.test(x.title)).text, /80 of 150/);
});
t('fasting clock', () => { const at = new Date(2026, 11, 30, 10, 9).getTime(), s = I.lastAt('18:30', at); a.equal(I.span(at - s), '15 h 39 min'); a.equal(I.span(at - I.lastAt('06:30', at)), '3 h 39 min'); a.equal(I.lastAt('25:00', at), null); });

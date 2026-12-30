const t = require('node:test'), a = require('node:assert'), C = require('../src/main/assets/calc.js');
const near = (x, y, e = 0.01) => a.ok(Math.abs(x - y) < e, `${x} is not ${y}`);
t('dates', () => {
  a.equal(C.today(new Date(2026, 11, 31, 2, 59).getTime()), '2026-12-30'); a.equal(C.today(new Date(2026, 11, 31, 3, 0).getTime()), '2026-12-31');
  a.equal(C.monday('2026-12-30'), '2026-12-28'); a.equal(C.monday('2027-01-03'), '2026-12-28'); a.equal(C.add('2026-12-31', 1), '2027-01-01'); a.equal(C.gap('2027-03-27', '2027-03-29'), 2);
});
t('body sums', () => {
  near(C.bmi(80, 180), 24.69); a.equal(C.bmiBand(24.69, false), 'Healthy weight'); a.equal(C.bmiBand(24.69, true), 'Overweight'); a.equal(C.bmiBand(27.5, true), 'Obese'); a.equal(C.bmiBand(18.4, true), 'Underweight');
  a.equal(C.waistBand(0.499), 'Healthy'); a.equal(C.waistBand(0.5), 'Increased risk'); a.equal(C.waistBand(0.6), 'High risk');
  near(C.energy(80, 180, 35, 'm', 1.2).rest, 1755); near(C.energy(60, 165, 30, 'f', 1.2).rest, 1320.25);
  near(C.oneMax(60, 10), 80); a.equal(C.oneMax(100, 1), 100); a.equal(C.oneMax(40, 15), null); a.equal(C.oneMax(null, 5), null);
  near(C.height("5'10"), 177.8); near(C.height('5 ft 10 in'), 177.8); a.equal(C.height('178 cm'), 178); a.equal(C.height('5.10'), null); a.equal(C.height('6'), null); near(C.height('6ft'), 182.9);
});
t('weight line', () => {
  const p = Array.from({ length: 9 }, (_, i) => ({ d: C.add('2026-12-01', i * 3), kg: 90 - i * 0.3 }));
  near(C.weeklyRate(p, '2026-12-28'), -0.7); a.equal(C.weeklyRate(p.slice(0, 3), '2026-12-28'), null); a.equal(C.weeklyRate(p, '2027-03-01'), null);
  const s = C.trend([{ d: '2026-12-01', kg: 90 }, { d: '2026-12-02', kg: 80 }]); near(s[1].t, 89);
});
t('patterns', () => {
  const days = {}, pts = []; let kg = 90, m = '2026-10-05';
  for (let w = 0; w < 9; w++) { const good = w % 2 ? 6 : 3; for (let i = 0; i < 7; i++) days[C.add(m, i)] = { s: i < good ? 'good' : 'off' }; kg += w ? (w % 2 ? -0.8 : 0.2) : 0; pts.push({ d: C.add(m, 2), kg }); m = C.add(m, 7); }
  const r = C.pattern(days, [], pts, m, 'good'); a.equal(r.weeks, 8); near(r.more, -0.8); near(r.less, 0.2); a.equal(C.pattern(days, [], pts.slice(0, 4), m, 'good').mid, undefined);
});
t('lifts', () => { const l = C.lifts([{ date: '2026-12-02', sets: { Bench: [{ kg: 60, reps: 10 }, { kg: 70, reps: 1 }] } }, { date: '2026-12-01', sets: { Bench: [{ kg: 50, reps: 6 }], Plank: [{ kg: null, reps: 3 }] } }]); near(l.Bench[0].max, 60); near(l.Bench[1].max, 80); a.equal(l.Plank, undefined); });

const t = require('node:test'), a = require('node:assert'), M = require('../src/main/assets/amounts.js'), E = require('../src/main/assets/everyday.js'), L = require('../src/main/assets/label.js'), W = require('../src/main/assets/watch.js');
const tom = { name: 'Sundried Tomatoes AntiPasti', size: '280 g', per: 'g', portion: 100, n: { kcal: 180, fat: 13, sat: 1.5, carb: 9.6, sugar: 8.9, fibre: 6.1, protein: 3.6, salt: 2.7 } };
t('pack sizes', () => { a.deepEqual(M.pack('6 x 25 g'), { g: 150, count: 6 }); a.equal(M.pack('1,5 l').g, 1500); a.equal(M.pack('400 g e').g, 400); a.equal(M.pack('75cl').g, 750); a.equal(M.pack('15'), null); a.equal(M.pack(undefined), null); });
t('the tomatoes: a quarter of the jar, not 100 g', () => {
  const u = M.units(tom), d = M.usual(u, tom); a.equal(d.u, 'p4'); a.ok(!u.some(x => x.id === 'serving')); const q = u.find(x => x.id === 'p4'); a.equal(q.g, 70);
  const n = M.scale(tom.n, 70); a.equal(Math.round(n.kcal), 126); a.equal(M.words('salt', n.salt), "A third of a day's limit"); a.equal(M.words('sugar', n.sugar), 'About 1½ teaspoons');
  const v = M.verdict(tom.n, n, k => L.band(k, tom.n[k], 'g')); a.match(v[0].text, /^Salty: a third/); a.match(v[1].text, /fibre/);
});
t('the eggs find typical figures', () => { const e = M.like('15 Mixed Weight Eggs', E); a.equal(e.id, 'e-egg'); a.equal(Math.round(M.scale(e.n, 50).kcal), 72); a.equal(M.like('Digestive biscuits', E), null); a.equal(M.like('Sundried Tomatoes AntiPasti', E).id, 'e-tomato'); });
t('describing amounts', () => {
  const u = M.units({ per: 'g', size: '500 g', pieces: [['egg', 'eggs', 50]] }), g = i => u.find(x => x.id === i);
  a.equal(M.describe(g('piece0'), 1), '1 egg'); a.equal(M.describe(g('piece0'), 2.5), '2½ eggs'); a.equal(M.describe(g('piece0'), 0.5), 'half an egg');
  a.equal(M.describe(g('p4'), 2), 'half the pack'); a.equal(M.describe(g('p4'), 3), 'three quarters of the pack'); a.equal(M.describe(g('p3'), 3), 'the whole pack'); a.equal(M.describe(g('p2'), 3), '1.5 packs'); a.equal(M.describe(g('exact'), 85, 'g'), '85 g');
  a.equal(M.describe({ one: 'half avocado', many: 'half avocados' }, 1), 'half an avocado'); a.equal(M.describe({ one: 'quarter cucumber', many: 'x' }, 1), 'a quarter of a cucumber');
  a.equal(M.step(g('piece0'), 1, -1), 0.5); a.equal(M.step(g('piece0'), 0.5, -1), 0.5); a.equal(M.step(g('p4'), 1, 1), 2);
});
t('plain words', () => { a.equal(M.words('salt', 0.05), 'Hardly any'); a.equal(M.words('sat', 45), "2.3 times a day's limit"); a.equal(M.words('protein', 24), "Half of a day's needs"); a.equal(M.words('sugar', 2), 'About half a teaspoon'); a.equal(M.words('sugar', 35), 'About 9 teaspoons'); a.equal(M.words('salt'), 'Not given'); });
t('every everyday food is sane', () => { a.ok(E.length > 50); a.equal(new Set(E.map(e => e.id)).size, E.length); E.forEach(e => { a.ok(e.pieces.length && e.n.kcal >= 0, e.name); const est = L.energyFrom(e.n); a.ok(Math.abs(est - e.n.kcal) <= Math.max(18, e.n.kcal * 0.18), `${e.name}: ${est} against ${e.n.kcal}`); }); });
t('totals', () => a.deepEqual(M.total([{ kcal: 100, salt: 1 }, { kcal: 50 }]), { kcal: 150, salt: 1 }));

const at = rows => rows.map((r, i) => r.split(' ').map((w, j) => ({ t: w, x: 40 + j * 120, y: i * 40, w: 90, h: 24, a: 0 }))).flat();
const read = r => W.parse(at(r), L.rows);
t('watch summary', () => {
  const r = read(['Outdoor Run 10:05', 'Workout Time', '0:32:15', 'Distance', '5.02KM', 'Active Calories Total Calories', '312KCAL 365KCAL', 'Elevation Gain', '24M', 'Avg. Pace', '6\'25"/KM', 'Avg. Heart Rate', '152BPM']);
  a.deepEqual([r.dist, r.unit, r.secs, r.bpm, r.kcal, r.pace, r.clash], [5.02, 'km', 1935, 152, 312, 385, false]);
});
t('watch in miles, odd quotes, and no time showing', () => { const r = read(['Distance', '3.10 MI', 'Avg. Pace', '9’30”/MI', 'Avg. Heart Rate', '148 BPM']); a.deepEqual([r.dist, r.unit, r.secs, r.worked, r.bpm], [3.1, 'mi', 1767, true, 148]); });
t('clock time is not taken as the workout', () => { const r = read(['10:05', 'Total Time', '28:40', 'Distance', '4.00KM', 'Avg. Pace', '7\'10"/KM']); a.equal(r.secs, 1720); });
t('times', () => { a.equal(W.secs('32:15'), 1935); a.equal(W.secs('1:02:10'), 3730); a.equal(W.secs('32'), 1920); a.equal(W.secs('32:75'), null); a.equal(W.secs('abc'), null); a.equal(W.clock(3730), '1:02:10'); a.equal(W.clock(385), '6:25'); });

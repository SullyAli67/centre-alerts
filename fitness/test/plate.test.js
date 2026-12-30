const t = require('node:test'), a = require('node:assert'), P = require('../src/main/assets/plate.js'), L = require('../src/main/assets/label.js');
const build = (...ids) => ids.reduce((p, i) => P.toggle(p, i), P.blank());
t('every food adds up', () => { a.ok(P.FOODS.length >= 25); P.FOODS.forEach(f => { a.ok(f.n.kcal > 0 && f.quarter > 0, f.name); const e = L.energyFrom(f.n); a.ok(Math.abs(e - f.n.kcal) <= Math.max(16, f.n.kcal * 0.18), `${f.name}: ${e} against ${f.n.kcal}`); }); });
t('shares stay on the plate', () => {
  let p = build('rice', 'chickencurry', 'salad'); a.deepEqual(p.items.map(i => i.parts), [3, 3, 2]); for (let i = 0; i < 20; i++) p = P.share(p, 'rice', 1); a.equal(P.used(p), 8); a.deepEqual(p.items.map(i => i.parts), [6, 1, 1]);
  for (let i = 0; i < 20; i++) p = P.share(p, 'rice', -1); a.equal(P.used(p), 3); p = P.share(p, 'salad', 1); a.equal(P.used(p), 4); p = P.toggle(p, 'rice'); a.ok(!p.items.some(i => i.id === 'rice'));
  a.equal(build('rice', 'dal', 'veg', 'salad', 'fish', 'chips', 'mash').items.length, 6);
});
t('a normal curry and rice is a believable number', () => { const w = P.work(build('rice', 'chickencurry')); a.ok(w.kcal > 550 && w.kcal < 750, String(w.kcal)); a.ok(w.low < w.kcal && w.high > w.kcal && w.low % 10 === 0); a.equal(w.n.salt, undefined); a.ok(w.n.protein > 25); });
t('size, height and oil move it the right way', () => { const p = build('rice', 'beefcurry'), k = o => P.work({ ...p, ...o }).kcal; a.ok(k({ plate: 'small' }) < k({}) && k({ pile: 'piled' }) > k({}) && k({ oil: 'little' }) < k({}) && k({ oil: 'lots' }) > k({})); a.equal(P.work({ ...build('chicken', 'salad'), oil: 'lots' }).kcal, P.work(build('chicken', 'salad')).kcal); });
t('sides count', () => { const p = build('dal'); p.sides.push({ name: 'Naan', what: '1 naan', n: { kcal: 378 } }); a.equal(Math.round(P.work(p).kcal - P.work(build('dal')).kcal), 378); a.equal(P.say(p), 'Dal, cooked with oil and naan'); });
t('ideas and drawing', () => { const p = build('rice', 'beefcurry'); a.equal(P.ideas(p).length, 2); a.ok(/little oil/.test(P.ideas(p)[1])); a.equal(P.wedges(p, 80, 100, 100).length, 2); a.ok(P.wedges(build('rice'), 80, 100, 100)[0].d.startsWith('M100 20A')); a.deepEqual(P.ideas(P.blank()), []); });

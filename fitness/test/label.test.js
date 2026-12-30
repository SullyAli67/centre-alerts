const t = require('node:test'), a = require('node:assert'), L = require('../src/main/assets/label.js');
/* Lays text out like a printed table: each row is [y, [x, 'words'], ...]. Tilt in degrees. */
function page(rows, tilt = 0) {
  const out = [], q = tilt * Math.PI / 180;
  rows.forEach(([y, ...cells]) => cells.forEach(([x, s]) => { let p = x; s.split(' ').forEach(w => { const W = w.length * 12, cx = p + W / 2; out.push({ t: w, x: cx * Math.cos(q) - y * Math.sin(q), y: cx * Math.sin(q) + y * Math.cos(q), w: W, h: 22, a: tilt }); p += W + 10; }); }));
  return out.sort(() => 0.5 - Math.random());
}
const want = (r, n) => Object.entries(n).forEach(([k, v]) => a.equal(r.n[k], v, `${k}: ${r.n[k]} not ${v}`));
const two = [[0, [0, 'Typical values'], [330, 'per 100g'], [560, 'per 1/2 pack (200g)'], [860, '%RI']], [40, [0, 'Energy'], [330, '1046kJ /'], [560, '2092kJ /'], [860, '25%']], [80, [330, '250kcal'], [560, '500kcal']], [120, [0, 'Fat'], [330, '12.0g'], [560, '24.0g'], [860, '34%']], [160, [0, 'of which saturates'], [330, '3.2g'], [560, '6.4g']], [200, [0, 'Carbohydrate'], [330, '25.0g'], [560, '50.0g']], [240, [0, 'of which sugars'], [330, '2.5g'], [560, '5.0g']], [280, [0, 'Fibre'], [330, '2.0g'], [560, '4.0g']], [320, [0, 'Protein'], [330, '9.0g'], [560, '18.0g']], [360, [0, 'Salt'], [330, '0.75g'], [560, '1.50g']]];
const right = { kcal: 250, fat: 12, sat: 3.2, carb: 25, sugar: 2.5, fibre: 2, protein: 9, salt: 0.75 };
t('two columns, straight and tilted', () => { [0, 6, -9].forEach(d => { const r = L.parse(page(two, d)); want(r, right); a.equal(r.per, 'g'); a.deepEqual(r.missing, []); a.deepEqual(L.check(r.n), []); }); });
t('portion column first', () => { const s = two.map(([y, ...c]) => [y, ...c.map(([x, w]) => [x === 330 ? 560 : x === 560 ? 300 : x, w])]); want(L.parse(page(s)), right); });
t('one line energy, a drink, less-than and commas', () => {
  const r = L.parse(page([[0, [0, 'Nutrition'], [300, 'Per 100 ml']], [40, [0, 'Energy'], [300, '180kJ/42kcal']], [80, [0, 'Fat'], [300, '0g']], [120, [0, 'of which saturates'], [300, '<0.1g']], [160, [0, 'Carbohydrate'], [300, '10,6g']], [200, [0, 'of which sugars'], [300, '10,6g']], [240, [0, 'Protein'], [300, 'O.1g']], [280, [0, 'Salt'], [300, 'Trace']]]));
  a.equal(r.per, 'ml'); want(r, { kcal: 42, fat: 0, sat: 0.1, carb: 10.6, sugar: 10.6, protein: 0.1, salt: 0 });
});
t('units in the row name', () => want(L.parse(page([[0, [300, 'Per 100g']], [40, [0, 'Energy (kJ)'], [300, '2252']], [80, [0, 'Energy (kcal)'], [300, '539']], [120, [0, 'Fat (g)'], [300, '30.9']], [160, [0, 'of which saturates (g)'], [300, '10.6']], [200, [0, 'Carbohydrate (g)'], [300, '57.5']], [240, [0, 'of which sugars (g)'], [300, '56.3']], [280, [0, 'Protein (g)'], [300, '6.3']], [320, [0, 'Salt (g)'], [300, '0.107']]])), { kcal: 539, fat: 30.9, sat: 10.6, carb: 57.5, sugar: 56.3, protein: 6.3, salt: 0.107 }));
t('g misread as 9 is put right', () => { const bad = two.map(([y, ...c]) => [y, ...c.map(([x, w]) => [x, w.replace(/^(\d+\.\d+)g$/, '$19')])]); const r = L.parse(page(bad)); want(r, right); a.ok(r.guessed.includes('fat')); });
t('ingredients above do not confuse it', () => want(L.parse(page([[-120, [0, 'Ingredients: Wheat Flour, Sugar 12%, Milk Fat, Salt, Vitamin B6']], ...two])), right));
t('checks', () => { a.ok(L.check({ ...right, fat: 72 }).length); a.ok(L.check({ ...right, sat: 32 }).length); a.ok(L.check({ ...right, kcal: 350 }).length); a.deepEqual(L.check({}), []); });
t('bands', () => { a.equal(L.band('fat', 3, 'g'), 'Low'); a.equal(L.band('sugar', 22.6, 'g'), 'High'); a.equal(L.band('sugar', 10.6, 'ml'), 'Medium'); a.equal(L.band('carb', 90, 'g'), ''); });
t('online answers and barcodes', () => {
  const p = L.online('3017620422003', { product_name: 'Nutella', brands: 'Ferrero, X', quantity: '400 g', serving_quantity: '15', nutriments: { 'energy-kj_100g': 2252, fat_100g: 30.9, 'saturated-fat_100g': 10.6, proteins_100g: '6.3' } });
  a.equal(p.n.kcal, 538); a.equal(p.brand, 'Ferrero'); a.equal(p.portion, 15); a.equal(p.per, 'g'); a.equal(p.n.sugar, undefined); a.equal(L.online('1', { quantity: '330ml' }).per, 'ml');
  a.ok(L.validCode('3017620422003')); a.ok(!L.validCode('3017620422004')); a.ok(L.validCode('96385074')); a.equal(L.sameCode('012345678905'), '0012345678905');
});
t('the reader is wrong about the tilt', () => {
  [[4, 0], [4, 1.5], [-6, -2], [8, 3], [-3, 0], [0, 4]].forEach(([real, said]) => { const w = page(two, real); w.forEach((x, i) => { x.a = said; x.y += (i % 5 - 2) * 0.8; }); const r = L.parse(w); want(r, right); });
});
t('a big label is still quick', () => { const many = Array.from({ length: 60 }, (_, i) => [400 + i * 30, [0, 'flour water sugar milk powder emulsifier']]); const s = Date.now(); want(L.parse(page([...two, ...many], 5)), right); a.ok(Date.now() - s < 1500); });

/* Checks what the virtual phone read from the sample pictures. */
const L = require('../src/main/assets/label.js'), r = JSON.parse(require('fs').readFileSync(process.argv[2])); let bad = 0;
const is = (what, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(`::${ok ? 'notice' : 'error'}::${what}: ${JSON.stringify(got)}${ok ? '' : ' should be ' + JSON.stringify(want)}`); };
const W = require('../src/main/assets/watch.js'), w = W.parse(r.watch, L.rows); is('watch', [w.dist, w.unit, w.secs, w.bpm, w.kcal], [5.02, 'km', 1935, 152, 312]); is('pictures kept and deleted', r.pictures, true);
const one = L.parse(r.label1), two = L.parse(r.label2);
is('label 1', L.KEYS.map(k => one.n[k]), [250, 12, 3.2, 25, 2.5, 2, 9, 0.75]);
is('label 2', [two.per, ...L.KEYS.map(k => two.n[k] === undefined ? null : two.n[k])], ['ml', 65, 3.6, 2.3, 4.8, 4.8, null, 3.4, 0.11]);
is('barcode', r.barcode, '3017620422003'); is('other addresses refused', r.refused, true);
if (r.lookup === 'found') { const p = L.online('3017620422003', r.product); console.log('::notice::online: ' + JSON.stringify(p)); is('online has calories', p.n.kcal > 500 && p.n.kcal < 580, true); } else console.log('::warning::online lookup was ' + r.lookup);
if (bad) { console.log('::notice::words watch ' + L.rows(r.watch).map(x => x.text).join(' | ')); console.log('::notice::words 1 ' + L.rows(r.label1).map(x => x.text).join(' | ')); console.log('::notice::words 2 ' + L.rows(r.label2).map(x => x.text).join(' | ')); }
process.exit(bad ? 1 : 0);

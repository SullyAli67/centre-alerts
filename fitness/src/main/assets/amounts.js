/* Amounts people recognise, instead of grams: part of the pack, pieces, spoons, and hand sizes.
   Also turns figures into teaspoons and shares of a day. */
(function (root) {
  const num = s => parseFloat(String(s).replace(',', '.'));
  const TO = { kg: 1000, g: 1, l: 1000, litre: 1000, litres: 1000, cl: 10, ml: 1 };
  /* "6 x 25 g" gives 150 in 6 pieces; "1.5 l" gives 1500. */
  function pack(size) {
    const s = String(size || '').toLowerCase(), many = s.match(/(\d+)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(kg|g|ml|cl|litres?|l)\b/), one = s.match(/(\d+(?:[.,]\d+)?)\s*(kg|g|ml|cl|litres?|l)\b/);
    if (many) return { g: +many[1] * num(many[2]) * TO[many[3]], count: +many[1] };
    return one ? { g: num(one[1]) * TO[one[2]], count: null } : null;
  }

  const ROUGH = {
    g: [['teaspoon', 'teaspoons', 5], ['tablespoon', 'tablespoons', 15], ['small handful', 'small handfuls', 30], ['deck-of-cards piece', 'deck-of-cards pieces', 90], ['fist-sized helping', 'fist-sized helpings', 200]],
    ml: [['splash', 'splashes', 30], ['small glass', 'small glasses', 150], ['glass', 'glasses', 200], ['mug', 'mugs', 260], ['can', 'cans', 330]]
  };
  /* Every way of measuring this food, best first. */
  function units(food, count) {
    const out = [], p = pack(food.size), add = (id, kind, one, many, g, f) => out.push({ id, kind, one, many, g, f });
    (food.pieces || []).forEach(([a, b, g], i) => add('piece' + i, 'piece', a, b, g));
    const n = count || (p && p.count);
    if (p && n > 1) add('each', 'piece', 'piece', 'pieces', p.g / n);
    if (food.portion > 0 && Math.abs(food.portion - 100) > 0.5 && !(p && food.portion > p.g)) add('serving', 'piece', 'serving on the label', 'servings on the label', food.portion);
    if (p && p.g > 0) { if (p.g >= 60) { if (p.g > 400) add('p8', 'pack', '', '', p.g / 8, 1 / 8); add('p4', 'pack', '', '', p.g / 4, 1 / 4); add('p3', 'pack', '', '', p.g / 3, 1 / 3); add('p2', 'pack', '', '', p.g / 2, 1 / 2); } add('p1', 'pack', '', '', p.g, 1); }
    if (!(food.pieces || []).length) ROUGH[food.per === 'ml' ? 'ml' : 'g'].forEach(([a, b, g], i) => { if (!p || g <= p.g) add('rough' + i, 'rough', a, b, g); });
    add('exact', 'exact', '', '', 1);
    return out;
  }
  function usual(list, food) {
    const has = id => list.find(u => u.id === id), p = pack(food.size);
    const u = has('piece0') || has('each') || has('serving') || (p && p.g <= 60 && has('p1')) || (p && p.g <= 1000 && has('p4')) || (food.per === 'ml' ? has('rough2') : has('rough2')) || list[0];
    return { u: u.id, q: u.id === 'exact' ? 100 : 1 };
  }

  const FRACTION = [[1 / 8, 'an eighth of the pack'], [1 / 4, 'a quarter of the pack'], [1 / 3, 'a third of the pack'], [3 / 8, 'three eighths of the pack'], [1 / 2, 'half the pack'], [5 / 8, 'five eighths of the pack'], [2 / 3, 'two thirds of the pack'], [3 / 4, 'three quarters of the pack'], [7 / 8, 'seven eighths of the pack'], [1, 'the whole pack']];
  const half = q => { const w = Math.floor(q), h = q - w >= 0.25 && q - w < 0.75; return h ? (w ? w + '½' : '½') : String(Math.round(q)); };
  function describe(u, q, per) {
    if (u.kind === 'exact') return `${Math.round(q)} ${per}`;
    if (u.kind === 'pack') { const t = u.f * q, f = FRACTION.find(([v]) => Math.abs(v - t) < 0.01); return f ? f[1] : `${Math.round(t * 100) / 100} packs`; }
    const portion = q === 1 && u.one.match(/^(half|quarter) (?!of )(.+)$/); if (portion) return `${portion[1] === 'half' ? 'half' : 'a quarter of'} ${/^[aeiou]/.test(portion[2]) ? 'an' : 'a'} ${portion[2]}`;
    return q < 1 ? `half ${/^[aeiou]/.test(u.one) ? 'an' : 'a'} ${u.one}` : `${half(q)} ${q > 1 ? u.many : u.one}`;
  }
  const chip = u => u.kind === 'exact' ? 'I know the weight' : u.kind === 'pack' ? { p8: '⅛ of pack', p4: '¼ of pack', p3: '⅓ of pack', p2: '½ of pack', p1: 'Whole pack' }[u.id] : u.one[0].toUpperCase() + u.one.slice(1);
  const step = (u, q, way) => { const s = u.kind === 'pack' ? 1 : 0.5; return Math.min(50, Math.max(s, q + way * s)); };

  /* UK reference intakes for an average adult; fibre is the UK recommendation. */
  const DAY = { kcal: 2000, fat: 70, sat: 20, sugar: 90, salt: 6, protein: 50, fibre: 30 };
  const PART = [[0.1, 'a tenth'], [0.2, 'a fifth'], [0.25, 'a quarter'], [1 / 3, 'a third'], [0.5, 'half'], [2 / 3, 'two thirds'], [0.75, 'three quarters'], [1, 'all']];
  function part(s) { return s < 0.03 ? '' : s < 0.075 ? 'under a tenth' : s > 1.12 ? '' : PART.reduce((a, b) => Math.abs(b[0] - s) < Math.abs(a[0] - s) ? b : a)[1]; }
  function words(k, v) {
    if (v === undefined) return 'Not given';
    if (k === 'sugar') { const t = Math.round(v / 4 * 2) / 2; return t === 0 ? 'Hardly any' : `About ${half(t)} teaspoon${t > 1 ? 's' : ''}`.replace('About ½ teaspoon', 'About half a teaspoon'); }
    const s = v / DAY[k], end = k === 'protein' || k === 'fibre' ? "of a day's needs" : "of a day's limit";
    if (s < 0.03) return 'Hardly any'; if (s > 1.12) return `${Math.round(s * 10) / 10} times a day's ${k === 'protein' || k === 'fibre' ? 'needs' : 'limit'}`;
    const p = part(s); return `${p[0].toUpperCase() + p.slice(1)} ${end}`;
  }
  const scale = (n, g) => Object.fromEntries(Object.entries(n).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, v * g / 100]));
  const total = list => list.reduce((t, n) => { Object.entries(n).forEach(([k, v]) => { if (typeof v === 'number') t[k] = (t[k] || 0) + v; }); return t; }, {});

  /* The one or two things worth knowing about this amount. band(k) is Low, Medium or High from the food label rules. */
  function verdict(n, amount, band) {
    const say = { salt: 'Salty', sat: 'High in saturated fat', sugar: 'Sugary', fat: 'Fatty' }, out = [];
    const worst = ['salt', 'sat', 'sugar', 'fat'].filter(k => amount[k] !== undefined && (band(k) === 'High' || amount[k] / DAY[k] >= 0.3) && amount[k] / DAY[k] >= 0.05).sort((a, b) => amount[b] / DAY[b] - amount[a] / DAY[a]);
    worst.slice(0, 2).forEach(k => out.push({ bad: true, text: `${say[k]}: ${words(k, amount[k]).replace(/^./, c => c.toLowerCase())} in this amount.` }));
    const good = []; if (n.fibre >= 6) good.push('fibre'); if (n.kcal > 0 && n.protein * 4 / n.kcal >= 0.2) good.push('protein');
    if (good.length) out.push({ bad: false, text: `High in ${good.join(' and ')}, which helps you feel full.` });
    if (!worst.length) { const lack = ['fat', 'sat', 'sugar', 'salt'].some(k => n[k] === undefined); out.unshift({ bad: false, text: lack ? 'Some figures are missing, so check the packet for salt and sugar.' : 'Nothing here is high for this amount.' }); }
    return out;
  }
  /* A typical food with the same name, for packets the database has no figures for. */
  const like = (name, everyday) => everyday.find(e => e.match && new RegExp(`\\b(${e.match})\\b`, 'i').test(name)) || null;

  root.Amounts = { pack, units, usual, describe, chip, step, words, part, scale, total, verdict, like, DAY };
  if (typeof module !== 'undefined') module.exports = root.Amounts;
})(typeof window !== 'undefined' ? window : globalThis);

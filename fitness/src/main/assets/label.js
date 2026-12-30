/* Turns the words read off a nutrition table into figures per 100 g, and checks figures against each other. */
(function (root) {
  const KEYS = ['kcal', 'fat', 'sat', 'carb', 'sugar', 'fibre', 'protein', 'salt'];
  const NAMES = { kcal: 'Calories', fat: 'Fat', sat: 'Saturates', carb: 'Carbohydrate', sugar: 'Sugars', fibre: 'Fibre', protein: 'Protein', salt: 'Salt' };
  const median = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)] || 0;
  const r = (n, p = 2) => Math.round(n * 10 ** p) / 10 ** p;

  /* The true tilt. The reader's own estimate can be a few degrees out, which on a wide table is enough to
     slide figures into the wrong row, so try angles around it and keep the one that lines most words up. */
  function level(words, h) {
    const start = median(words.map(w => w.a || 0)), some = words.length > 220 ? words.filter((w, i) => i % Math.ceil(words.length / 220) === 0) : words;
    let best = start, top = -1;
    for (let d = 0; d <= 6; d += 0.25) for (const a of d ? [start - d, start + d] : [start]) {
      const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180), y = some.map(w => w.y * c - w.x * s); let score = 0;
      for (let i = 0; i < y.length; i++) for (let j = 0; j < i; j++) { const g = (y[i] - y[j]) / (h * 0.25); if (g < 3 && g > -3) score += Math.exp(-g * g); }
      if (score > top * 1.001) { top = score; best = a; }
    }
    return best;
  }

  /* Words arrive with a centre (x, y), a size (w, h) and a tilt (a, degrees). Straighten, then group into rows. */
  function rows(words) {
    words = words.filter(w => w.t && w.t.trim());
    const h = median(words.map(w => w.h)) || 10, tilt = -level(words, h) * Math.PI / 180, c = Math.cos(tilt), s = Math.sin(tilt);
    const flat = words.map(w => ({ ...w, x: w.x * c - w.y * s, y: w.x * s + w.y * c })).sort((a, b) => a.y - b.y), out = [];
    flat.forEach(w => { const l = out[out.length - 1]; if (l && Math.abs(w.y - l.y) < h * 0.6) { l.w.push(w); l.y = l.w.reduce((n, v) => n + v.y, 0) / l.w.length; } else out.push({ y: w.y, w: [w] }); });
    return out.map(l => { l.w.sort((a, b) => a.x - b.x); return { words: l.w, text: l.w.map(w => w.t).join(' ') }; });
  }

  const NUM = /([<≤]?)\s*([0-9OoIl]*[0-9][0-9OoIl]*(?:[.,][0-9OoIl]+)?|[Oo][.,][0-9OoIl]+)\s*(kj|kcal|cals?|mg|ml|g|%)?/gi;
  function numbers(row) {
    const out = [];
    row.words.forEach((w, i) => {
      for (const m of w.t.matchAll(NUM)) {
        const before = w.t.slice(0, m.index); if (/[a-z]$/i.test(before) && !/(kj|kcal)$/i.test(before)) continue;   // the 6 in "B6"
        let unit = (m[3] || '').toLowerCase(); const next = row.words[i + 1], end = m.index + m[0].length === w.t.length;
        const alone = next && next.t.match(/^\(?(kj|kcal|mg|ml|g|%)\)?[\/,]?$/i); if (!unit && end && alone) unit = alone[1].toLowerCase();
        const text = m[2].replace(/[Oo]/g, '0').replace(/[Il]/g, '1').replace(',', '.');
        out.push({ v: +text, text, unit: unit.startsWith('cal') ? 'kcal' : unit, x: w.x - w.w / 2 + w.w * (m.index + m[0].length / 2) / w.t.length });
      }
      if (/^(trace|nil|traces)$/i.test(w.t)) out.push({ v: 0, text: '0', unit: 'g', x: w.x });
    });
    return out;
  }
  const kind = t => { t = t.toLowerCase(); return /mono|poly/.test(t) ? null : /satur/.test(t) ? 'sat' : /sugar/.test(t) ? 'sugar' : /carbo/.test(t) ? 'carb' : /fib(re|er)/.test(t) ? 'fibre' : /prote/.test(t) ? 'protein' : /\bsalt\b/.test(t) ? 'salt' : /\bfat\b/.test(t) ? 'fat' : null; };
  const labelEnd = row => { const w = row.words.filter(w => /[a-z]{3}/i.test(w.t) && !/^[<\d]/.test(w.t) && !/^kcal/i.test(w.t)); return w.length ? w[0].x : -Infinity; };

  function parse(words) {
    const all = rows(words), n = {};
    let per = 'g', col = null, head = -1;
    all.some((l, i) => l.words.some((w, j) => {
      const joined = w.t + ((l.words[j + 1] || {}).t || ''), m = joined.match(/1[0OoQ]{2}\s*(ml|g|9)/i); if (!m) return false;
      if (!/per|typical|values|nutrition/i.test(l.text + ' ' + (all[i - 1] || { text: '' }).text) && l.words.length > 6) return false;
      col = w.x; head = i; if (/ml/i.test(m[1])) per = 'ml'; return true;
    }));
    const pick = list => !list.length ? null : col === null ? list[0] : list.reduce((a, b) => Math.abs(b.x - col) < Math.abs(a.x - col) ? b : a);
    let e = all.findIndex((l, i) => i >= head && /energ/i.test(l.text)); if (e < 0) e = all.findIndex((l, i) => i >= head && /\d\s*(kj|kcal)/i.test(l.text));

    let kj = null, kcal = null;
    if (e >= 0) {
      const near = all.slice(e, e + 3).filter((l, i) => i === 0 || !kind(l.text)), kc = [], js = [], bare = [];
      near.forEach(l => { const t = l.text.toLowerCase(), only = /kcal/.test(t) && !/kj/.test(t) ? 'kcal' : /kj/.test(t) && !/kcal/.test(t) ? 'kj' : ''; numbers(l).forEach(x => { const u = x.unit || only; if (u === 'kcal') kc.push(x); else if (u === 'kj') js.push(x); else if (!u && x.v >= 1) bare.push(x); }); });
      kcal = pick(kc); kj = pick(js);
      if (!kcal && !kj && bare.length) { const a = pick(bare), b = bare.find(x => x !== a && Math.abs(a.v / x.v - 4.184) < 0.25); if (b) { kj = a; kcal = b; } }
    }
    if (kcal) n.kcal = kcal.v; else if (kj) n.kcal = Math.round(kj.v / 4.184);
    const energyClash = !!(kcal && kj && Math.abs(kj.v / 4.184 - kcal.v) > Math.max(3, kcal.v * 0.06));

    const cand = {};
    [true, false].forEach(after => all.forEach((l, i) => {
      if (after && e >= 0 && i < e) return;
      const k = kind(l.text); if (!k || cand[k]) return;
      const from = labelEnd(l), x = pick(numbers(l).filter(q => q.x > from && ['', 'g', 'mg'].includes(q.unit))); if (!x) return;
      const v = x.unit === 'mg' ? x.v / 1000 : x.v, opts = [v];
      // The letter g is often read as a 9: "3.2g" becomes "3.29".
      if (!x.unit && !/\(g\)/i.test(l.text) && /\d9$/.test(x.text)) opts.push(+x.text.slice(0, -1));
      cand[k] = opts;
    }));
    KEYS.slice(1).forEach(k => { if (cand[k]) n[k] = cand[k][0]; });
    const guessed = [], open = Object.keys(cand).filter(k => cand[k].length > 1);
    if (open.length) {
      const cost = t => (check(t).length ? 1000 : 0) + (t.kcal ? Math.abs(energyFrom(t) - t.kcal) / Math.max(20, t.kcal) : 0);
      let best = null;
      for (let bits = 0; bits < 1 << open.length; bits++) { const t = { ...n }; open.forEach((k, i) => t[k] = cand[k][bits >> i & 1]); const c = cost(t); if (!best || c < best.c - 1e-9) best = { c, t }; }
      open.forEach(k => { if (best.t[k] !== n[k]) guessed.push(k); });
      Object.assign(n, best.t);
      // Two decimals ending in 9 is almost always a misread g on a British label.
      open.forEach(k => { if (!guessed.includes(k) && /\.\d+9$/.test(String(cand[k][0]))) { const t = { ...n, [k]: cand[k][1] }; if (cost(t) < best.c + 0.06) { n[k] = cand[k][1]; guessed.push(k); } } });
    }
    return { per, n, guessed, energyClash, missing: ['kcal', 'fat', 'sat', 'carb', 'sugar', 'protein', 'salt'].filter(k => n[k] === undefined) };
  }

  const energyFrom = n => 9 * (n.fat || 0) + 4 * (n.carb || 0) + 4 * (n.protein || 0) + 2 * (n.fibre || 0);

  /* What doesn't add up, in plain words. Empty means the figures agree with each other. */
  function check(n) {
    const out = [], has = k => typeof n[k] === 'number';
    if (has('sat') && has('fat') && n.sat > n.fat + 0.1) out.push('Saturates are higher than total fat.');
    if (has('sugar') && has('carb') && n.sugar > n.carb + 0.1) out.push('Sugars are higher than total carbohydrate.');
    if ((n.fat || 0) + (n.carb || 0) + (n.protein || 0) + (n.fibre || 0) + (n.salt || 0) > 103) out.push('The parts add up to more than 100.');
    if (n.kcal > 905) out.push('Nothing has more than 900 calories in 100 g.');
    if (has('kcal') && has('fat') && has('carb') && has('protein')) { const est = energyFrom(n); if (Math.abs(est - n.kcal) > Math.max(15, n.kcal * 0.15)) out.push(`Fat, carbohydrate and protein come to about ${Math.round(est)} calories, not ${r(n.kcal, 0)}.`); }
    return out;
  }

  /* UK front-of-pack bands for 100 g of food or 100 ml of drink. */
  const LIMITS = { g: { fat: [3, 17.5], sat: [1.5, 5], sugar: [5, 22.5], salt: [0.3, 1.5] }, ml: { fat: [1.5, 8.75], sat: [0.75, 2.5], sugar: [2.5, 11.25], salt: [0.3, 0.75] } };
  const band = (k, v, per) => { const l = (LIMITS[per] || LIMITS.g)[k]; return !l || v === undefined ? '' : v <= l[0] ? 'Low' : v <= l[1] ? 'Medium' : 'High'; };

  /* An Open Food Facts answer, in the app's own shape. */
  function online(code, p) {
    const m = p.nutriments || {}, f = k => { const v = parseFloat(m[k]); return isFinite(v) && v >= 0 ? v : undefined; }, n = {};
    const set = (k, v, d = 2) => { if (v !== undefined) n[k] = r(v, d); };
    const kj = f('energy-kj_100g') !== undefined ? f('energy-kj_100g') : f('energy_100g');
    set('kcal', f('energy-kcal_100g') !== undefined ? f('energy-kcal_100g') : kj === undefined ? undefined : kj / 4.184, 0);
    [['fat', 'fat'], ['sat', 'saturated-fat'], ['carb', 'carbohydrates'], ['sugar', 'sugars'], ['fibre', 'fiber'], ['protein', 'proteins'], ['salt', 'salt']].forEach(([a, b]) => set(a, f(b + '_100g')));
    const portion = parseFloat(p.serving_quantity), drink = /\d\s*(ml|cl|l|litres?)\b/i.test(p.quantity || '') || p.nutrition_data_per === '100ml';
    return { name: String(p.product_name_en || p.product_name || '').trim() || 'Unnamed product', brand: String(p.brands || '').split(',')[0].trim(), size: String(p.quantity || ''), per: drink ? 'ml' : 'g', n, portion: portion > 0 && portion < 2000 ? r(portion, 1) : null, src: 'online' };
  }

  /* Standard check digit, so a mistyped barcode is caught before looking it up. */
  function validCode(c) { if (!/^(\d{8}|\d{12,14})$/.test(c)) return false; const d = c.split('').map(Number), last = d.pop(); return (10 - d.reverse().reduce((s, v, i) => s + v * (i % 2 ? 1 : 3), 0) % 10) % 10 === last; }
  const sameCode = c => c.length === 12 ? '0' + c : c;

  root.Label = { KEYS, NAMES, rows, parse, check, energyFrom, band, online, validCode, sameCode };
  if (typeof module !== 'undefined') module.exports = root.Label;
})(typeof window !== 'undefined' ? window : globalThis);

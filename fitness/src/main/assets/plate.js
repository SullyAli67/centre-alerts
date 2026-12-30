/* Build a plate: foods take shares of a drawn plate, and the sums give an honest range.
   Figures for 100 g: McCance and Widdowson (UK) for home-made curries, dal, biryani and rice; Food Composition Table for
   Bangladesh for polao and khichuri; US Department of Agriculture for the rest. "quarter" is a rough weight for a quarter
   of a normally filled 26 cm dinner plate. */
(function (root) {
  const FOODS = [
    {"id": "rice", "name": "Plain rice", "group": "Starchy", "quarter": 110, "colour": "#efe6cf", "oil": false, "n": {"kcal": 117, "fat": 0.7, "carb": 27, "protein": 2.8, "fibre": 0.6}},
    {"id": "polao", "name": "Polao", "group": "Starchy", "quarter": 110, "colour": "#e6cf8e", "oil": true, "n": {"kcal": 128, "fat": 2.3, "carb": 24.1, "fibre": 1.1, "protein": 2.2}},
    {"id": "khichuri", "name": "Khichuri", "group": "Starchy", "quarter": 130, "colour": "#dcb04c", "oil": true, "n": {"kcal": 163, "fat": 7.4, "carb": 17.7, "fibre": 2.5, "protein": 5.1}},
    {"id": "biryani", "name": "Biryani", "group": "Starchy", "quarter": 115, "colour": "#d49a3a", "oil": true, "n": {"kcal": 195, "fat": 9.2, "carb": 21, "protein": 7.1}},
    {"id": "pasta", "name": "Pasta", "group": "Starchy", "quarter": 115, "colour": "#ecd28c", "oil": false, "n": {"kcal": 158, "fat": 0.9, "sat": 0.2, "carb": 29.1, "sugar": 0.6, "fibre": 1.8, "protein": 5.8, "salt": 0.0}},
    {"id": "noodles", "name": "Noodles", "group": "Starchy", "quarter": 110, "colour": "#e3bd62", "oil": true, "n": {"kcal": 138, "fat": 2.1, "sat": 0.4, "carb": 24.0, "sugar": 0.4, "fibre": 1.2, "protein": 4.5, "salt": 0.01}},
    {"id": "chips", "name": "Chips", "group": "Starchy", "quarter": 75, "colour": "#e8b84a", "oil": false, "n": {"kcal": 312, "fat": 14.7, "sat": 2.3, "carb": 37.6, "sugar": 0.3, "fibre": 3.8, "protein": 3.4, "salt": 0.53}},
    {"id": "mash", "name": "Mashed potato", "group": "Starchy", "quarter": 130, "colour": "#f0dfae", "oil": false, "n": {"kcal": 113, "fat": 4.2, "sat": 2.6, "carb": 15.3, "sugar": 1.4, "fibre": 1.5, "protein": 1.9, "salt": 0.79}},
    {"id": "potatoes", "name": "Boiled potatoes", "group": "Starchy", "quarter": 120, "colour": "#e9d59b", "oil": false, "n": {"kcal": 86, "fat": 0.1, "sat": 0.0, "carb": 18.2, "sugar": 0.9, "fibre": 1.8, "protein": 1.7, "salt": 0.01}},
    {"id": "chickencurry", "name": "Chicken curry", "group": "Main", "quarter": 130, "colour": "#c9702a", "oil": true, "n": {"kcal": 149, "fat": 8.9, "carb": 5, "protein": 12, "fibre": 1.5}},
    {"id": "beefcurry", "name": "Beef curry", "group": "Main", "quarter": 130, "colour": "#8a4424", "oil": true, "n": {"kcal": 175, "fat": 11, "carb": 1.3, "protein": 18.5, "fibre": 1}},
    {"id": "lambcurry", "name": "Lamb curry", "group": "Main", "quarter": 130, "colour": "#9c4d28", "oil": true, "n": {"kcal": 172, "fat": 11, "carb": 3.3, "protein": 17, "fibre": 1.3}},
    {"id": "fishcurry", "name": "Fish curry", "group": "Main", "quarter": 125, "colour": "#d58a35", "oil": true, "n": {"kcal": 125, "fat": 8, "carb": 1.1, "protein": 12, "fibre": 0.8}},
    {"id": "dal", "name": "Dal, cooked with oil", "group": "Main", "quarter": 140, "colour": "#dba52e", "oil": true, "n": {"kcal": 113, "fat": 6.3, "carb": 9.7, "protein": 4.3}},
    {"id": "chana", "name": "Chickpea curry", "group": "Main", "quarter": 130, "colour": "#bd8238", "oil": true, "n": {"kcal": 112, "fat": 4.9, "carb": 11.4, "protein": 5.6}},
    {"id": "chicken", "name": "Grilled chicken", "group": "Main", "quarter": 110, "colour": "#cf9a5e", "oil": false, "n": {"kcal": 165, "fat": 3.6, "sat": 1.0, "carb": 0, "sugar": 0.0, "fibre": 0.0, "protein": 31.0, "salt": 0.18}},
    {"id": "fish", "name": "White fish", "group": "Main", "quarter": 115, "colour": "#e9e2d6", "oil": false, "n": {"kcal": 105, "fat": 0.9, "sat": 0.2, "carb": 0, "sugar": 0.0, "fibre": 0.0, "protein": 22.8, "salt": 0.2}},
    {"id": "salmon", "name": "Salmon", "group": "Main", "quarter": 110, "colour": "#e98d6b", "oil": false, "n": {"kcal": 206, "fat": 12.3, "sat": 2.4, "carb": 0, "sugar": 0.0, "fibre": 0.0, "protein": 22.1, "salt": 0.15}},
    {"id": "meat", "name": "Lean lamb or beef", "group": "Main", "quarter": 110, "colour": "#7d4a34", "oil": false, "n": {"kcal": 191, "fat": 7.7, "sat": 2.8, "carb": 0, "sugar": 0.0, "fibre": 0.0, "protein": 28.3, "salt": 0.17}},
    {"id": "eggs", "name": "Eggs", "group": "Main", "quarter": 90, "colour": "#f2c94a", "oil": false, "n": {"kcal": 155, "fat": 10.6, "sat": 3.3, "carb": 1.1, "sugar": 1.1, "fibre": 0.0, "protein": 12.6, "salt": 0.31}},
    {"id": "beans", "name": "Baked beans", "group": "Main", "quarter": 140, "colour": "#cc6a35", "oil": false, "n": {"kcal": 94, "fat": 0.4, "sat": 0.1, "carb": 17.0, "sugar": 8.0, "fibre": 4.1, "protein": 4.8, "salt": 0.86}},
    {"id": "vegcurry", "name": "Vegetable curry", "group": "Vegetables", "quarter": 125, "colour": "#8fa03a", "oil": true, "n": {"kcal": 81, "fat": 4.6, "carb": 7.8, "protein": 2.2}},
    {"id": "veg", "name": "Cooked vegetables", "group": "Vegetables", "quarter": 95, "colour": "#5f9a45", "oil": false, "n": {"kcal": 65, "fat": 0.1, "sat": 0.0, "carb": 8.7, "sugar": 3.1, "fibre": 4.4, "protein": 2.9, "salt": 0.09}},
    {"id": "salad", "name": "Salad, no dressing", "group": "Vegetables", "quarter": 30, "colour": "#7cb85a", "oil": false, "n": {"kcal": 15, "fat": 0.1, "sat": 0.0, "carb": 1.6, "sugar": 0.8, "fibre": 1.3, "protein": 1.4, "salt": 0.07}},
    {"id": "coleslaw", "name": "Coleslaw", "group": "Vegetables", "quarter": 100, "colour": "#dbe3c4", "oil": false, "n": {"kcal": 153, "fat": 9.9, "sat": 1.6, "carb": 13.0, "sugar": 12.2, "fibre": 1.9, "protein": 0.9, "salt": 0.51}}
  ];
  const PLATES = { dinner: ['Dinner plate', 1], small: ['Small plate', 0.6], bowl: ['Bowl', 0.9] }, PILES = { flat: ['Thin layer', 0.7], normal: ['Normal', 1], piled: ['Piled up', 1.4] };
  /* Fat added or removed in every 100 g. The British tables show the same curry varying by about this much. */
  const OILS = { little: ['A little', -4], usual: ['Normal', 0], lots: ['A lot', 6] }, PARTS = 8;
  const food = id => FOODS.find(f => f.id === id), used = p => p.items.reduce((t, i) => t + i.parts, 0);
  const blank = () => ({ plate: 'dinner', pile: 'normal', oil: 'usual', items: [], sides: [] });
  const copy = p => JSON.parse(JSON.stringify(p));
  function even(p) { const n = p.items.length; p.items.forEach((x, i) => { x.parts = Math.floor(PARTS / n) + (i < PARTS % n ? 1 : 0); }); return p; }
  function toggle(p, id) { p = copy(p); const at = p.items.findIndex(i => i.id === id); if (at >= 0) { p.items.splice(at, 1); return p; } if (p.items.length >= 6) return p; p.items.push({ id, parts: 0 }); return even(p); }
  /* A bigger share comes out of empty space first, then the largest other food. */
  function share(p, id, way) {
    p = copy(p); const me = p.items.find(i => i.id === id); if (!me) return p;
    if (way < 0) { if (me.parts > 1) me.parts--; return p; }
    if (used(p) < PARTS) { me.parts++; return p; }
    const from = p.items.filter(i => i !== me && i.parts > 1).sort((a, b) => b.parts - a.parts)[0]; if (from) { from.parts--; me.parts++; } return p;
  }
  function figures(f, oil) {
    const n = { ...f.n }; if (!f.oil || !OILS[oil][1]) return n;
    const change = OILS[oil][1] < 0 ? -Math.min(-OILS[oil][1], n.fat * 0.6) : OILS[oil][1]; n.fat += change; n.kcal += change * 9; return n;
  }
  const grams = (p, i) => food(i.id).quarter * i.parts / 2 * PLATES[p.plate][1] * PILES[p.pile][1];
  /* sides: [{name, what, n}] already worked out for their amounts, such as one naan. */
  function work(p) {
    const lines = p.items.map(i => { const f = food(i.id), g = grams(p, i), n = figures(f, p.oil); return { id: i.id, name: f.name, parts: i.parts, g, n: Object.fromEntries(Object.entries(n).map(([k, v]) => [k, v * g / 100])) }; });
    const main = lines.reduce((t, l) => t + l.n.kcal, 0), side = p.sides.reduce((t, s) => t + s.n.kcal, 0), r10 = v => Math.round(v / 10) * 10, all = [...lines.map(l => l.n), ...p.sides.map(s => s.n)], n = {};
    /* Only totals that every part has a figure for. */
    ['kcal', 'fat', 'sat', 'carb', 'sugar', 'fibre', 'protein', 'salt'].forEach(k => { if (all.length && all.every(x => typeof x[k] === 'number')) n[k] = all.reduce((t, x) => t + x[k], 0); });
    return { lines, kcal: main + side, low: r10(main * 0.78 + side * 0.9), high: r10(main * 1.28 + side * 1.1), n };
  }
  /* What would make the most difference, from the same sums. */
  function ideas(p) {
    const w = work(p), out = []; if (!p.items.length) return out;
    const can = w.lines.filter(l => l.parts > 1 && food(l.id).group !== 'Vegetables'), starchy = can.filter(l => food(l.id).group === 'Starchy');
    const top = (starchy.length ? starchy : can).sort((a, b) => b.n.kcal / b.parts - a.n.kcal / a.parts || b.n.kcal - a.n.kcal)[0];
    if (top) { const veg = food('veg').quarter / 2 * PLATES[p.plate][1] * PILES[p.pile][1] * food('veg').n.kcal / 100, save = Math.round((top.n.kcal / top.parts - veg) / 10) * 10; if (save >= 20) out.push(`Swapping an eighth of the plate from ${top.name.toLowerCase()} to vegetables saves about ${save} calories.`); }
    if (p.oil !== 'little' && p.items.some(i => food(i.id).oil)) { const save = Math.round((w.kcal - work({ ...p, oil: 'little' }).kcal) / 10) * 10; if (save >= 30) out.push(`Cooked with little oil, the same plate would be about ${save} calories lighter.`); }
    return out;
  }
  const FRAC = ['', 'an eighth', 'a quarter', 'three eighths', 'half', 'five eighths', 'three quarters', 'seven eighths', 'all'];
  const say = p => { const names = [...p.items.map(i => food(i.id).name), ...p.sides.map(s => s.name)]; return names.length < 2 ? names[0] || '' : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1].toLowerCase(); };
  /* Wedges for drawing, clockwise from the top. */
  function wedges(p, r, cx, cy) { let a = -Math.PI / 2; return p.items.map(i => { const s = a, e = a + i.parts / PARTS * 2 * Math.PI; a = e; const at = t => `${(cx + r * Math.cos(t)).toFixed(2)} ${(cy + r * Math.sin(t)).toFixed(2)}`; return { id: i.id, colour: food(i.id).colour, d: i.parts === PARTS ? `M${cx} ${cy - r}A${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r}Z` : `M${cx} ${cy}L${at(s)}A${r} ${r} 0 ${e - s > Math.PI ? 1 : 0} 1 ${at(e)}Z` }; }); }
  root.Plate = { FOODS, PLATES, PILES, OILS, PARTS, FRAC, food, used, blank, toggle, share, work, ideas, say, wedges };
  if (typeof module !== 'undefined') module.exports = root.Plate;
})(typeof window !== 'undefined' ? window : globalThis);

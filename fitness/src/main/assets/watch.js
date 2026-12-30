/* Reads a workout summary photographed off a watch, and handles times and paces. */
(function (root) {
  const pad = n => String(n).padStart(2, '0');
  const clock = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`; };
  /* "32:15", "1:02:10", or just "32" for minutes. */
  function secs(text) { const p = String(text).trim().replace(/[.,]\d+$/, m => /:/.test(text) ? '' : m).split(':'); if (!p.length || p.length > 3 || p.some(x => !/^\d+([.,]\d+)?$/.test(x))) return null; const n = p.map(x => parseFloat(x.replace(',', '.'))); if (n.slice(1).some(x => x >= 60)) return null; return Math.round(n.length === 1 ? n[0] * 60 : n.reduce((a, b) => a * 60 + b, 0)) || null; }
  const pace = (dist, s) => dist > 0 && s > 0 ? s / dist : null;

  function parse(words, rows) {
    const lines = rows(words).map(l => l.text.toUpperCase().replace(/[’‘′`´]/g, "'").replace(/[”“″]/g, '"').replace(/''/g, '"')), all = lines.join('\n'), out = {}, F = s => parseFloat(s.replace(',', '.').replace(/O/g, '0'));
    const p = all.match(/(\d{1,2})\s*[':]\s*(\d{2})\s*["']*\s*\/\s*(KM|K|MI|M)/); if (p) { out.pace = +p[1] * 60 + +p[2]; out.unit = p[3][0] === 'K' ? 'km' : 'mi'; }
    const d = all.match(/(\d{1,3}[.,][\dO]{1,2})\s*(KM|K\b|MI\b|MILES?)/); if (d) { out.dist = F(d[1]); out.unit = d[2][0] === 'K' ? 'km' : 'mi'; }
    /* A number under or beside its heading, on this line or the next two. */
    const after = (head, re) => { for (let i = 0; i < lines.length; i++) if (head.test(lines[i])) for (let j = i; j < Math.min(lines.length, i + 3); j++) { const m = lines[j].match(re); if (m) return m; } return null; };
    const beat = after(/AVG|AVERAGE/, /(\d{2,3})\s*BPM/) || all.match(/(\d{2,3})\s*BPM/); if (beat) out.bpm = +beat[1];
    const burn = after(/ACTIVE/, /(\d{1,4})\s*K?CAL/) || all.match(/(\d{1,4})\s*K?CAL/); if (burn) out.kcal = +burn[1];
    const times = []; lines.forEach((l, i) => { for (const m of l.matchAll(/(?<![\d:])(\d{1,2}):(\d{2})(?::(\d{2}))?(?:[.,]\d{1,2})?(?![\d:])/g)) { if (/^\s*["']*\s*\/\s*(KM|MI)/.test(l.slice(m.index + m[0].length))) continue; times.push({ s: m[3] === undefined ? +m[1] * 60 + +m[2] : +m[1] * 3600 + +m[2] * 60 + +m[3], long: m[3] !== undefined, near: /TIME|DURATION/.test(l + ' ' + (lines[i - 1] || '')) }); } });
    if (times.length) { const want = out.dist && out.pace ? out.dist * out.pace : null; const rank = t => (want ? Math.min(3, Math.abs(t.s - want) / want * 10) : 0) - (t.near ? 1 : 0) - (t.long ? 0.6 : 0); out.secs = times.reduce((a, b) => rank(b) < rank(a) ? b : a).s; }
    if (!out.secs && out.dist && out.pace) { out.secs = Math.round(out.dist * out.pace); out.worked = true; }
    out.clash = !!(out.dist && out.pace && out.secs && Math.abs(out.secs / out.dist - out.pace) > Math.max(8, out.pace * 0.05));
    return out;
  }
  root.Watch = { clock, secs, pace, parse };
  if (typeof module !== 'undefined') module.exports = root.Watch;
})(typeof window !== 'undefined' ? window : globalThis);

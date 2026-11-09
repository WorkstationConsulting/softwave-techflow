// Lists which top-level statements (and how much markup/CSS) changed between two source index.html files. Used to scope a production patch.
// node scope_diff.js <base.html> <current.html>
const fs = require('fs'); const { locateMainScript, topLevelStatements } = require('./build_generic');
const [a, b] = [process.argv[2], process.argv[3]].map(f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n'));
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const sa = locateMainScript(a), sb = locateMainScript(b);
const A = topLevelStatements(sa.inner), B = topLevelStatements(sb.inner);
const ma = new Map(), mb = new Map(); A.forEach((s, i) => { const n = nm(s.text) || ('#' + i); if (!ma.has(n)) ma.set(n, s.text); }); B.forEach((s, i) => { const n = nm(s.text) || ('#' + i); if (!mb.has(n)) mb.set(n, s.text); });
const lineDiff = (x, y) => { const xs = new Set(x.split('\n')), ys = new Set(y.split('\n')); return [y.split('\n').filter(l => !xs.has(l)).length, x.split('\n').filter(l => !ys.has(l)).length]; };
const out = [];
for (const [n, t] of mb) { if (!ma.has(n)) out.push(['ADDED   ', n, t.split('\n').length + ' lines']); else if (ma.get(n) !== t) { const [p, m] = lineDiff(ma.get(n), t); out.push(['CHANGED ', n, '+' + p + ' -' + m]); } }
for (const n of ma.keys()) if (!mb.has(n)) out.push(['REMOVED ', n, '']);
out.forEach(r => console.log(r.join(' ')));
const rest = (h, s) => h.slice(0, s.start) + h.slice(s.end); const [p, m] = lineDiff(rest(a, sa), rest(b, sb)); console.log('MARKUP/CSS outside the script: +' + p + ' -' + m + ' lines');

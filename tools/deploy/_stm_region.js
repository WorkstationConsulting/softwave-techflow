// For the named statements: the region where live and the current minified source differ (trimmed common start and end).  node _stm_region.js name1,name2
const fs = require('fs'), path = require('path'), terser = require('terser'); const { locateMainScript, topLevelStatements } = require('./build_generic');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
(async () => {
  const src = fs.readFileSync(path.join(__dirname, '../../apps/techflow/src/index.html'), 'utf8').replace(/\r\n/g, '\n'); const live = fs.readFileSync(path.join(__dirname, 'live_now.html'), 'utf8');
  const min = (await terser.minify(locateMainScript(src).inner, { compress: false, mangle: false, format: { comments: false } })).code;
  const C = new Map(), L = new Map(); topLevelStatements(min).forEach(s => { const n = nm(s.text); if (n && !C.has(n)) C.set(n, s.text); }); topLevelStatements(locateMainScript(live).inner).forEach(s => { const n = nm(s.text); if (n && !L.has(n)) L.set(n, s.text); });
  for (const n of process.argv[2].split(',')) {
    const o = L.get(n), t = C.get(n); if (!o || !t) { console.log('=== ' + n + ': missing (live ' + !!o + ', new ' + !!t + ')'); continue; }
    if (o === t) { console.log('=== ' + n + ': identical'); continue; }
    // list every differing hunk using a simple chunked comparison
    let i = 0, j = 0; const hunks = []; const a = o, b = t;
    // greedy: find common prefix/suffix, then recurse on the middle by anchors of 40 chars
    const diff = (a, b, depth) => { let p = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++; let q = 0; while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++; hunks.push({ live: a.slice(Math.max(0, p - 30), a.length - q + 30), neu: b.slice(Math.max(0, p - 30), b.length - q + 30), l: a.length - p - q, n: b.length - p - q }); };
    diff(a, b, 0);
    const h = hunks[0]; console.log('=== ' + n + ' | live ' + o.length + ' new ' + t.length + ' | changed region live ' + h.l + ' / new ' + h.n); console.log('  LIVE: ' + h.live.slice(0, 900)); console.log('  NEW : ' + h.neu.slice(0, 900));
  }
})();

// Does each in-scope statement on live equal the minified statement from the last-shipped source? (If yes, swapping the whole statement is safe.)
// node scope_check_live.js <live.html> <base_source.html> name1,name2,...
const fs = require('fs'); const terser = require('terser'); const { locateMainScript, topLevelStatements } = require('./build_generic');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
(async () => {
  const live = fs.readFileSync(process.argv[2], 'utf8'), base = fs.readFileSync(process.argv[3], 'utf8').replace(/\r\n/g, '\n');
  const names = process.argv[4].split(',');
  const L = topLevelStatements(locateMainScript(live).inner); const li = new Map(); L.forEach(s => { const n = nm(s.text); if (n && !li.has(n)) li.set(n, s.text); });
  const bm = (await terser.minify(locateMainScript(base).inner, { compress: false, mangle: false, format: { comments: false } })).code;
  const B = topLevelStatements(bm); const bi = new Map(); B.forEach(s => { const n = nm(s.text); if (n && !bi.has(n)) bi.set(n, s.text); });
  for (const n of names) {
    const a = li.get(n), b = bi.get(n);
    if (a === undefined) { console.log('NOT ON LIVE   ', n); continue; }
    if (b === undefined) { console.log('NOT IN BASE   ', n); continue; }
    if (a === b) { console.log('IDENTICAL     ', n); continue; }
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    console.log('DIFFERS       ', n, 'live len', a.length, 'base len', b.length, 'first difference at', i, '\n   live: ' + JSON.stringify(a.slice(Math.max(0, i - 40), i + 100)) + '\n   base: ' + JSON.stringify(b.slice(Math.max(0, i - 40), i + 100)));
  }
})();

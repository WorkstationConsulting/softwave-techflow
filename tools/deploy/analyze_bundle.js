// Which top-level statements changed between the source that was last shipped (0a7ab32) and HEAD, and does the live statement equal the minified OLD statement (so it can be swapped whole)?
const fs = require('fs'), path = require('path'), cp = require('child_process'), terser = require('terser');
const { locateMainScript, topLevelStatements } = require('./build_generic'); const D = __dirname, ROOT = path.resolve(D, '../..');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const mini = async (code) => { const r = await terser.minify(code, { compress: false, mangle: false, format: { comments: false } }); if (r.error) throw r.error; return r.code; };
const stmts = (inner) => { const m = new Map(); topLevelStatements(inner).forEach(s => { const n = nm(s.text); if (n && !m.has(n)) m.set(n, s.text); }); return m; };
(async () => {
  const base = process.argv[2] || '0a7ab32';
  const oldSrc = cp.execSync('git show ' + base + ':apps/techflow/src/index.html', { cwd: ROOT, maxBuffer: 1 << 28 }).toString('utf8').replace(/\r\n/g, '\n');
  const newSrc = fs.readFileSync(path.join(ROOT, 'apps/techflow/src/index.html'), 'utf8').replace(/\r\n/g, '\n');
  const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
  const O = stmts(await mini(locateMainScript(oldSrc).inner)), N = stmts(await mini(locateMainScript(newSrc).inner)), L = stmts(locateMainScript(live).inner);
  const changed = [], added = [], removed = [];
  for (const [n, t] of N) { if (!O.has(n)) added.push(n); else if (O.get(n) !== t) changed.push(n); }
  for (const n of O.keys()) if (!N.has(n)) removed.push(n);
  console.log('changed', changed.length, '| added', added.length, '| removed', removed.length);
  for (const n of changed) console.log('  CHANGED', n, '| live==oldMinified:', L.has(n) && L.get(n) === O.get(n), '| inLive:', L.has(n));
  for (const n of added) console.log('  ADDED  ', n, '| already on live:', L.has(n));
  for (const n of removed) console.log('  REMOVED', n);
  // non-script differences
  const strip = (s, h) => { const m = locateMainScript(s); return s.slice(0, m.start) + s.slice(m.end); };
  console.log('markup/css (outside main script) identical old vs new:', strip(oldSrc) === strip(newSrc));
})();

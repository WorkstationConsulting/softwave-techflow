const fs = require('fs'), path = require('path'), cp = require('child_process');
const { build, locateMainScript, topLevelStatements } = require('./build_generic');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+)|class\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2] || m[3]) : null; };
const [A, B] = process.argv.slice(2); const ROOT = path.resolve(__dirname, '../..');
const src = (c) => c === 'WORK' ? fs.readFileSync(path.join(ROOT, 'apps/techflow/src/index.html'), 'utf8') : cp.execSync('git show ' + c + ':apps/techflow/src/index.html', { cwd: ROOT, maxBuffer: 1e9 }).toString('utf8');
(async () => {
  const ba = await build(src(A)), bb = await build(src(B));
  const st = (b) => { const l = locateMainScript(b); const sc = b.slice(l.start, l.end); const m = new Map(); topLevelStatements(sc).forEach(s => { const n = nm(s.text); if (n && !m.has(n)) m.set(n, s.text); }); return { m, pre: b.slice(0, l.start), post: b.slice(l.end) }; };
  const a = st(ba), b = st(bb);
  for (const [n, t] of b.m) if (!a.m.has(n)) console.log('ADDED  ', n); else if (a.m.get(n) !== t) console.log('CHANGED', n, t.length - a.m.get(n).length);
  for (const [n] of a.m) if (!b.m.has(n)) console.log('REMOVED', n);
  console.log('pre same', a.pre === b.pre, 'post same', a.post === b.post);
})();

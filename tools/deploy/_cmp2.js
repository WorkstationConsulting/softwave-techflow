const fs = require('fs'), path = require('path');
const { build, locateMainScript, topLevelStatements } = require('./build_generic'); const { align } = require('./hunk_patch');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+)|class\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2] || m[3]) : null; };
(async () => {
  const p = fs.readFileSync('patched.html', 'utf8'); const N = await build(fs.readFileSync(path.resolve(__dirname, '../../apps/techflow/src/index.html'), 'utf8'));
  const st = (b) => { const l = locateMainScript(b); const m = new Map(); topLevelStatements(b.slice(l.start, l.end)).forEach(s => { const n = nm(s.text); if (n && !m.has(n)) m.set(n, s.text); }); return m; };
  const a = st(p), b = st(N);
  for (const n of process.argv.slice(2)) { console.log('==', n); align(a.get(n), b.get(n)).forEach(s => { if (!s.same) console.log('  PATCHED:', s.hunk.del.join('').slice(0, 160).replace(/\s+/g, ' '), '\n  NEW    :', s.hunk.add.join('').slice(0, 160).replace(/\s+/g, ' ')); }); }
})();

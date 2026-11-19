const fs = require('fs'), path = require('path'), cp = require('child_process');
const { build, locateMainScript, topLevelStatements } = require('./build_generic');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+)|class\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2] || m[3]) : null; };
(async () => {
  const live = fs.readFileSync('live_now.html', 'utf8'); const base = process.argv[2];
  const old = await build(cp.execSync('git show ' + base + ':apps/techflow/src/index.html', { cwd: path.resolve(__dirname, '../..'), maxBuffer: 1e9 }).toString('utf8'));
  const st = (b) => { const l = locateMainScript(b); const m = new Map(); topLevelStatements(b.slice(l.start, l.end)).forEach(s => { const n = nm(s.text); if (n && !m.has(n)) m.set(n, s.text); }); return m; };
  const a = st(live), b = st(old); const names = process.argv.slice(3);
  for (const n of names) { const x = a.get(n), y = b.get(n); if (x === y) { console.log(n, 'SAME'); continue; } let i = 0; while (x[i] === y[i]) i++; console.log(n, 'DIFF at', i, '\n LIVE:', JSON.stringify(x.slice(i - 80, i + 160)), '\n OLD :', JSON.stringify(y.slice(i - 80, i + 160))); }
})();

const fs = require('fs'), path = require('path');
const { build, locateMainScript, topLevelStatements } = require('./build_generic');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+)|class\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2] || m[3]) : null; };
(async () => {
  const live = fs.readFileSync(path.join(__dirname, 'live_now.html'), 'utf8');
  const NEW = await build(fs.readFileSync(path.resolve(__dirname, '../../apps/techflow/src/index.html'), 'utf8'));
  const st = (b) => { const l = locateMainScript(b); const sc = b.slice(l.start, l.end); const m = new Map(); topLevelStatements(sc).forEach(s => { const n = nm(s.text); if (n && !m.has(n)) m.set(n, s.text); }); return m; };
  const a = st(live).get(process.argv[2]), b = st(NEW).get(process.argv[2]);
  const pick = (t, k, w) => { const i = t.indexOf(k); return i < 0 ? 'NOT FOUND' : t.slice(Math.max(0, i - w), i + k.length + w); };
  for (const k of process.argv.slice(3)) { console.log('--- LIVE', k, '\n' + pick(a, k, 160)); console.log('--- NEW\n' + pick(b, k, 160)); }
})();

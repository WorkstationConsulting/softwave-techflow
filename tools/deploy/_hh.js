const fs = require('fs'), path = require('path');
const { build, locateMainScript, topLevelStatements } = require('./build_generic'); const { align } = require('./hunk_patch');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+)|class\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2] || m[3]) : null; };
(async () => {
  const live = fs.readFileSync(path.join(__dirname, 'live_now.html'), 'utf8');
  const NEW = await build(fs.readFileSync(path.resolve(__dirname, '../../apps/techflow/src/index.html'), 'utf8'));
  const st = (b) => { const l = locateMainScript(b); const sc = b.slice(l.start, l.end); const m = new Map(); topLevelStatements(sc).forEach(s => { const n = nm(s.text); if (n && !m.has(n)) m.set(n, s.text); }); return m; };
  const a = st(live), b = st(NEW);
  for (const n of process.argv.slice(2)) {
    console.log('=====', n); const segs = align(a.get(n), b.get(n));
    segs.forEach(s => { if (!s.same) console.log('  - ' + s.hunk.del.join('').slice(0, 300).replace(/\s+/g, ' ') + '\n  + ' + s.hunk.add.join('').slice(0, 500).replace(/\s+/g, ' ')); });
  }
})();

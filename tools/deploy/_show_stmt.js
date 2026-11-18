// node _show_stmt.js <name>  : prints the old-build, new-build and live text of one top-level statement (trimmed to the region that differs)
const fs = require('fs'), path = require('path'), cp = require('child_process');
const { build, locateMainScript, topLevelStatements } = require('./build_generic');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+)|class\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2] || m[3]) : null; };
const ROOT = path.resolve(__dirname, '../..'), name = process.argv[2];
const pick = (b) => { const l = locateMainScript(b); const s = topLevelStatements(b.slice(l.start, l.end)).find(x => nm(x.text) === name); return s ? s.text : null; };
(async () => {
  const oldB = await build(cp.execSync('git show 750b767:apps/techflow/src/index.html', { cwd: ROOT, maxBuffer: 1e9 }).toString('utf8'));
  const newB = await build(fs.readFileSync(ROOT + '/apps/techflow/src/index.html', 'utf8'));
  const live = fs.readFileSync(__dirname + '/live_now.html', 'utf8');
  const t = { OLD: pick(oldB), NEW: pick(newB), LIVE: pick(live) };
  const base = t.OLD || t.LIVE || '';
  for (const [k, v] of Object.entries(t)) { if (v == null) { console.log('== ' + k + ': (absent)'); continue; }
    let i = 0; while (i < v.length && i < base.length && v[i] === base[i]) i++; let j = 0; while (j < v.length - i && j < base.length - i && v[v.length - 1 - j] === base[base.length - 1 - j]) j++;
    console.log('== ' + k + ' (' + v.length + ' chars, differs from OLD in the middle ' + (v.length - i - j) + '): ' + (k === 'OLD' ? '' : v.slice(Math.max(0, i - 60), v.length - j + 60).slice(0, Number(process.argv[3] || 900)))); }
})();

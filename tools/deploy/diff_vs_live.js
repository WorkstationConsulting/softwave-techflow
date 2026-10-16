// For a candidate base commit: which top-level statements differ from the live script, paired by declared name.
const fs = require('fs'), cp = require('child_process');
const { build, locateMainScript, topLevelStatements } = require('./build_generic');
const ROOT = __dirname + '/../..';
const commit = process.argv[2] || '9a0f762';
const live = fs.readFileSync(__dirname + '/live_now.html', 'utf8');
function nameOf(t) { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+)|class\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2] || m[3]) : null; }
(async () => {
  const src = cp.execSync(`git show ${commit}:apps/techflow/src/index.html`, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e9 });
  const built = await build(src); const bl = locateMainScript(built), ll = locateMainScript(live);
  const bs = topLevelStatements(built.slice(bl.start, bl.end)), ls = topLevelStatements(live.slice(ll.start, ll.end));
  const bset = new Map(); bs.forEach(s => bset.set(s.text, (bset.get(s.text) || 0) + 1));
  const lset = new Map(); ls.forEach(s => lset.set(s.text, (lset.get(s.text) || 0) + 1));
  const onlyLive = ls.filter(s => { const n = bset.get(s.text); if (n) { bset.set(s.text, n - 1); return false; } return true; });
  const bset2 = new Map(); bs.forEach(s => bset2.set(s.text, (bset2.get(s.text) || 0) + 1));
  const onlyCand = bs.filter(s => { const n = lset.get(s.text); if (n) { lset.set(s.text, n - 1); return false; } return true; });
  const ln = new Map(onlyLive.map(s => [nameOf(s.text) || '(anon ' + s.text.slice(0, 40) + ')', s]));
  const cn = new Map(onlyCand.map(s => [nameOf(s.text) || '(anon ' + s.text.slice(0, 40) + ')', s]));
  const changed = [...ln.keys()].filter(k => cn.has(k)), liveOnly = [...ln.keys()].filter(k => !cn.has(k)), candOnly = [...cn.keys()].filter(k => !ln.has(k));
  console.log('commit', commit, '| differ by name:', changed.length, '| only on live:', liveOnly.length, '| only in source:', candOnly.length);
  console.log('\nCHANGED (same name, different text):\n ', changed.join(', '));
  console.log('\nONLY ON LIVE (hand-added or older code):\n ', liveOnly.join(', '));
  console.log('\nONLY IN SOURCE (not shipped yet):\n ', candOnly.join(', '));
})();

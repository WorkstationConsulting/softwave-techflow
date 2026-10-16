// For every top-level statement on the LIVE site that the NEW build would replace or remove: is it a real, committed version of that code
// (so nothing unique, hand-made on the live site, can be lost)?  Searches every commit that touched index.html since mid-August.
const fs = require('fs'), cp = require('child_process');
const { build, locateMainScript, topLevelStatements } = require('./build_generic');
const ROOT = __dirname + '/../..';
const live = fs.readFileSync(__dirname + '/live_now.html', 'utf8');
function nameOf(t) { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+)|class\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2] || m[3]) : null; }
(async () => {
  const newSrc = fs.readFileSync(ROOT + '/apps/techflow/src/index.html', 'utf8');
  const nb = await build(newSrc); const nl = locateMainScript(nb), ll = locateMainScript(live);
  const newStm = topLevelStatements(nb.slice(nl.start, nl.end)), liveStm = topLevelStatements(live.slice(ll.start, ll.end));
  const newSet = new Map(); newStm.forEach(s => newSet.set(s.text, (newSet.get(s.text) || 0) + 1));
  const replaced = liveStm.filter(s => { const n = newSet.get(s.text); if (n) { newSet.set(s.text, n - 1); return false; } return true; });
  console.log('live statements', liveStm.length, '| that the new build replaces or removes:', replaced.length);
  const want = new Map(replaced.map(s => [s.text, []]));
  const commits = cp.execSync('git log --all --since=2026-08-10 --format=%h -- apps/techflow/src/index.html', { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 }).trim().split('\n');
  console.log('searching', commits.length, 'commits');
  let done = 0;
  for (const c of commits) {
    let src; try { src = cp.execSync(`git show ${c}:apps/techflow/src/index.html`, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e9 }); } catch (e) { continue; }
    let built; try { built = await build(src); } catch (e) { continue; }
    const loc = locateMainScript(built); const script = built.slice(loc.start, loc.end);
    for (const [text, arr] of want) if (arr.length < 3 && script.includes(text)) arr.push(c);
    if (++done % 40 === 0) console.log('  ...', done, 'commits scanned');
  }
  const orphans = [...want].filter(([t, a]) => !a.length);
  console.log('\nlive statements replaced/removed by the new build:', replaced.length, '| found in commit history:', replaced.length - orphans.length, '| NOT found anywhere (hand-made on live?):', orphans.length);
  orphans.forEach(([t]) => console.log('  ORPHAN', nameOf(t) || t.slice(0, 80), '(' + t.length + ' chars)'));
  const removed = replaced.filter(s => nameOf(s.text) && !newStm.some(n => nameOf(n.text) === nameOf(s.text)));
  console.log('\nfunctions that exist on live but have no counterpart in the new build (would be removed):', removed.length);
  removed.forEach(s => console.log('  REMOVED', nameOf(s.text)));
  fs.writeFileSync(__dirname + '/provenance.json', JSON.stringify({ replaced: replaced.length, orphans: orphans.map(([t]) => nameOf(t) || t.slice(0, 80)), removed: removed.map(s => nameOf(s.text)) }, null, 1));
})();

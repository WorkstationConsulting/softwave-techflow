// For each of the live functions that match no committed version: find the closest committed version, take what LIVE changed relative to it
// (its hand-made delta), and check the NEW build still contains every piece of that delta.
const fs = require('fs'), cp = require('child_process');
const Diff = require('diff');
const { build, locateMainScript, topLevelStatements } = require('./build_generic');
const ROOT = __dirname + '/../..';
const live = fs.readFileSync(__dirname + '/live_now.html', 'utf8');
function nameOf(t) { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+)|class\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2] || m[3]) : null; }
(async () => {
  const orphanNames = JSON.parse(fs.readFileSync(__dirname + '/provenance.json', 'utf8')).orphans;
  const newSrc = fs.readFileSync(ROOT + '/apps/techflow/src/index.html', 'utf8');
  const nb = await build(newSrc); const nl = locateMainScript(nb), ll = locateMainScript(live);
  const newBy = new Map(topLevelStatements(nb.slice(nl.start, nl.end)).map(s => [nameOf(s.text), s.text]));
  const liveBy = new Map(topLevelStatements(live.slice(ll.start, ll.end)).map(s => [nameOf(s.text), s.text]));
  // collect every committed version of the orphan functions
  const versions = new Map(orphanNames.map(n => [n, new Set()]));
  const commits = cp.execSync('git log --all --since=2026-08-10 --format=%h -- apps/techflow/src/index.html', { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 }).trim().split('\n');
  for (const c of commits) {
    let src; try { src = cp.execSync(`git show ${c}:apps/techflow/src/index.html`, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e9 }); } catch (e) { continue; }
    let built; try { built = await build(src); } catch (e) { continue; }
    const loc = locateMainScript(built);
    for (const s of topLevelStatements(built.slice(loc.start, loc.end))) { const n = nameOf(s.text); if (versions.has(n)) versions.get(n).add(s.text); }
  }
  const report = [];
  for (const name of orphanNames) {
    const lt = liveBy.get(name), nt = newBy.get(name);
    let best = null;
    for (const v of versions.get(name)) {
      const d = Diff.diffWords(v, lt); const size = d.reduce((a, p) => a + (p.added || p.removed ? p.value.length : 0), 0);
      if (!best || size < best.size) best = { text: v, size, d };
    }
    if (!best) { report.push({ name, note: 'no committed ancestor found' }); continue; }
    // LIVE's own delta = the parts present in LIVE but not in its closest ancestor (insertions); and parts the ancestor had that LIVE dropped (removals)
    const inserts = best.d.filter(p => p.added).map(p => p.value).filter(v => v.trim().length >= 3);
    const removes = best.d.filter(p => p.removed).map(p => p.value).filter(v => v.trim().length >= 3);
    const missingInNew = inserts.filter(v => !nt.includes(v));
    report.push({ name, ancestorDiffChars: best.size, liveInsertions: inserts.length, liveInsertionsMissingFromNew: missingInNew.length, sample: missingInNew.slice(0, 3).map(v => v.slice(0, 160)), liveRemovals: removes.length });
  }
  report.forEach(r => console.log(JSON.stringify(r)));
  fs.writeFileSync(__dirname + '/provenance2.json', JSON.stringify(report, null, 1));
})();

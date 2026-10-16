// Each live page line that the new build drops: is it a real committed older line (so it is not a one-off hand edit)?
const fs = require('fs'), cp = require('child_process'), path = require('path');
const { build, locateMainScript } = require('./build_generic');
const ROOT = path.resolve(__dirname, '../..');
(async () => {
  const live = fs.readFileSync(__dirname + '/live_now.html', 'utf8');
  const newB = await build(fs.readFileSync(ROOT + '/apps/techflow/src/index.html', 'utf8'));
  const L = locateMainScript(live), N = locateMainScript(newB);
  const lp = live.slice(0, L.start) + '\u0000' + live.slice(L.end), np = newB.slice(0, N.start) + '\u0000' + newB.slice(N.end);
  const sB = new Set(np.split('\r\n').map(x => x.trim()));
  const lost = [...new Set(lp.split('\r\n').map(x => x.trim()).filter(x => x && !sB.has(x)))];
  const found = new Map(lost.map(x => [x, 0]));
  const commits = cp.execSync('git log --all --since=2026-07-01 --format=%h -- apps/techflow/src/index.html', { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 }).trim().split('\n');
  let n = 0;
  for (const c of commits) {
    let src; try { src = cp.execSync(`git show ${c}:apps/techflow/src/index.html`, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e9 }); } catch (e) { continue; }
    const lines = new Set(src.split(/\r?\n/).map(x => x.trim()));
    // the live build has comments stripped from CSS and long single lines are unchanged; match on the trimmed line
    for (const x of lost) if (lines.has(x)) found.set(x, found.get(x) + 1);
    n++;
  }
  const orphans = [...found].filter(([x, k]) => k === 0).map(([x]) => x);
  console.log('lines dropped:', lost.length, '| committed in history:', lost.length - orphans.length, '| not found in any commit (possible hand edits):', orphans.length, '| commits searched:', n);
  orphans.forEach(x => console.log('  ORPHAN', x.slice(0, 200)));
})();

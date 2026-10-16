// Which commit's build does the live file match best? Compare top-level statements of the live main script with each candidate's.
const fs = require('fs'), cp = require('child_process');
const { build, locateMainScript, topLevelStatements } = require('./build_generic');
const live = fs.readFileSync(__dirname + '/live_now.html', 'utf8');
const liveLoc = locateMainScript(live);
const liveStm = topLevelStatements(live.slice(liveLoc.start, liveLoc.end));
const liveSet = new Map(); liveStm.forEach(s => liveSet.set(s.text, (liveSet.get(s.text) || 0) + 1));
console.log('live statements', liveStm.length);
const commits = cp.execSync('git log --all --format=%h -- apps/techflow/src/index.html', { cwd: __dirname + '/../..', encoding: 'utf8', maxBuffer: 1e8 }).trim().split('\n').slice(0, Number(process.argv[2] || 60));
(async () => {
  const rows = [];
  for (const c of commits) {
    let src; try { src = cp.execSync(`git show ${c}:apps/techflow/src/index.html`, { cwd: __dirname + '/../..', encoding: 'utf8', maxBuffer: 1e9 }); } catch (e) { continue; }
    try {
      const built = await build(src); const loc = locateMainScript(built);
      const stm = topLevelStatements(built.slice(loc.start, loc.end));
      let same = 0; const pool = new Map(liveSet); stm.forEach(s => { const n = pool.get(s.text); if (n) { same++; pool.set(s.text, n - 1); } });
      const date = cp.execSync(`git log -1 --format=%ad --date=short ${c}`, { cwd: __dirname + '/../..', encoding: 'utf8' }).trim();
      rows.push({ c, date, stm: stm.length, same, onlyLive: liveStm.length - same, onlyCand: stm.length - same, len: built.length });
    } catch (e) { rows.push({ c, err: e.message.slice(0, 60) }); }
  }
  rows.filter(r => !r.err).sort((a, b) => (a.onlyLive + a.onlyCand) - (b.onlyLive + b.onlyCand)).slice(0, 12).forEach(r => console.log(JSON.stringify(r)));
  rows.filter(r => r.err).slice(0, 3).forEach(r => console.log('ERR', JSON.stringify(r)));
})();

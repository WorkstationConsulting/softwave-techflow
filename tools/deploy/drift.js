// What does the live page (outside the main script) differ from the base commit by? These are the "drift" lines the merge keeps.
const fs = require('fs'), cp = require('child_process'), path = require('path'); const Diff = require('diff');
const { build, locateMainScript } = require('./build_generic');
const ROOT = path.resolve(__dirname, '../..');
(async () => {
  const live = fs.readFileSync(__dirname + '/live_now.html', 'utf8');
  const baseSrc = cp.execSync('git show ' + (process.argv[2] || '9a0f762') + ':apps/techflow/src/index.html', { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e9 });
  const baseB = await build(baseSrc); const L = locateMainScript(live), B = locateMainScript(baseB);
  const lpage = live.slice(0, L.start) + '\u0000' + live.slice(L.end), bpage = baseB.slice(0, B.start) + '\u0000' + baseB.slice(B.end);
  const d = Diff.diffLines(bpage, lpage);
  let fontOnly = 0; const other = [];
  for (let i = 0; i < d.length; i++) {
    if (d[i].removed && d[i + 1] && d[i + 1].added) {
      const a = d[i].value.split('\n').map(x => x.replace(/\r/g, '')), b = d[i + 1].value.split('\n').map(x => x.replace(/\r/g, ''));
      const norm = (t) => t.replace(/font-size:\s*[\d.]+px/g, 'font-size:#');
      for (let j = 0; j < Math.max(a.length, b.length); j++) {
        const x = a[j] || '', y = b[j] || '';
        if (x === y) continue;
        if (x && y && norm(x) === norm(y)) fontOnly++; else other.push({ source: x.trim().slice(0, 170), live: y.trim().slice(0, 170) });
      }
      i++;
    } else if (d[i].added) d[i].value.split('\n').filter(x => x.trim()).forEach(x => other.push({ source: '(nothing)', live: x.replace(/\r/g, '').trim().slice(0, 170) }));
    else if (d[i].removed) d[i].value.split('\n').filter(x => x.trim()).forEach(x => other.push({ source: x.replace(/\r/g, '').trim().slice(0, 170), live: '(nothing)' }));
  }
  console.log('lines where live differs from the base ONLY by a font-size number:', fontOnly);
  const liveOnly = other.filter(o => o.source === '(nothing)'), srcOnly = other.filter(o => o.live === '(nothing)'), changed = other.filter(o => o.source !== '(nothing)' && o.live !== '(nothing)');
  console.log('changed some other way:', changed.length, '| lines only on live:', liveOnly.length, '| lines only in the base commit:', srcOnly.length, '\n');
  console.log('=== CHANGED (source -> live) ===');
  changed.forEach(o => console.log(' SRC :', o.source, '\n LIVE:', o.live, '\n'));
  console.log('=== ONLY ON LIVE ===');
  liveOnly.forEach(o => console.log(' LIVE:', o.live));
})();

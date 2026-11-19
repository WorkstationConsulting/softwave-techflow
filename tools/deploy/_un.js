const fs = require('fs'), path = require('path');
const { build, locateMainScript, topLevelStatements } = require('./build_generic');
(async () => {
  const live = fs.readFileSync(path.join(__dirname, 'live_now.html'), 'utf8');
  const NEW = await build(fs.readFileSync(path.resolve(__dirname, '../../apps/techflow/src/index.html'), 'utf8'));
  const un = (b) => { const l = locateMainScript(b); return topLevelStatements(b.slice(l.start, l.end)).filter(s => !/^(?:async\s+)?(?:function|const|let|var|class)\s/.test(s.text)).map(s => s.text); };
  const a = un(live), b = un(NEW); const set = new Set(a);
  b.filter(t => !set.has(t)).forEach(t => console.log('NEW-ONLY unnamed:', t.slice(0, 260).replace(/\s+/g, ' ')));
  const lp = live.slice(0, locateMainScript(live).start), np = NEW.slice(0, locateMainScript(NEW).start);
  const cssHits = np.split('\r\n').filter(l => /hs-compact|hs-col|history.*compact|\.hs-/.test(l) && !lp.includes(l)); console.log('css/markup lines only in NEW mentioning hs:', cssHits.length); cssHits.slice(0, 40).forEach(l => console.log('  ', l.slice(0, 200)));
})();

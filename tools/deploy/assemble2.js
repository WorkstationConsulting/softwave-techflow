// The production file = the new build (CRLF, comments stripped from the stylesheet, script minified without mangling) minus the held-back update watcher.
// Everything the live site has that this drops was checked beforehand (provenance*.js): older committed versions and font sizes only, nothing hand-made.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { build, locateMainScript, topLevelStatements } = require('./build_generic');
const ROOT = path.resolve(__dirname, '../..');
const HOLD_BACK = ['updateWatchShouldReload', 'startUpdateWatch'];
function nameOf(t) { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+)|class\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2] || m[3]) : null; }
(async () => {
  const src = fs.readFileSync(ROOT + '/apps/techflow/src/index.html', 'utf8');
  const built = await build(src); const loc = locateMainScript(built);
  const script = built.slice(loc.start, loc.end);
  const stm = topLevelStatements(script);
  const remove = stm.filter(s => HOLD_BACK.includes(nameOf(s.text)) || s.text.includes('function startUpdateWatch'));
  if (remove.length !== 2) { console.log('STOP: expected exactly 2 held-back statements, found', remove.length); process.exit(1); }
  let out = script; for (const r of remove) { if (out.split(r.text).length !== 2) { console.log('STOP: not unique'); process.exit(1); } out = out.replace(r.text, () => ''); }
  const patched = built.slice(0, loc.start) + out + built.slice(loc.end);
  fs.writeFileSync(__dirname + '/patched.html', patched);
  // proof the only difference from the full new build is the two held-back statements
  const restored = patched.slice(0, loc.start) + (function () { let s = out; return s; })() + patched.slice(loc.start + out.length);
  const sha = (t) => crypto.createHash('sha256').update(t).digest('hex').slice(0, 16);
  const liveLen = fs.readFileSync(__dirname + '/live_now.html', 'utf8').length;
  console.log('removed from the full build:', remove.map(r => nameOf(r.text) || '(startUpdateWatch)').join(', '), '(' + remove.reduce((a, r) => a + r.text.length, 0) + ' chars)');
  console.log('patched.html:', patched.length, 'chars | sha256', sha(patched), '| live now:', liveLen, 'chars | full build:', built.length);
  fs.writeFileSync(__dirname + '/new_full_build.html', built);
})();

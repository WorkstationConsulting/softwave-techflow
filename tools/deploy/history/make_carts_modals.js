// Production = the live bytes plus ONLY the cartridges in/out lines in the four detail views. Whole statements are swapped for the new build's version, after stm_diff.js showed each differs from live by nothing else.
// Reads live_base.html and full_build_assembled.html, writes patched.html. Every swap must match exactly once.
const fs = require('fs'), crypto = require('crypto');
const { locateMainScript, topLevelStatements } = require('./build_generic');
const live = fs.readFileSync(__dirname + '/live_base.html', 'utf8'), full = fs.readFileSync(__dirname + '/full_build_assembled.html', 'utf8');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const stm = (h) => { const l = locateMainScript(h); return new Map(topLevelStatements(h.slice(l.start, l.end)).map(s => [nm(s.text), s.text])); };
const L = stm(live), F = stm(full); let out = live;
for (const n of ['buildWorkDoneHtml', 'renderTimelineEvent', 'buildJobIntakeHtml', 'buildFinalQcDetailHtml']) {
  const o = L.get(n), w = F.get(n); if (!o || !w) { console.log('STOP: missing ' + n); process.exit(1); }
  if (out.split(o).length !== 2) { console.log('STOP: ' + n + ' not found exactly once in live'); process.exit(1); }
  out = out.replace(o, () => w);
}
fs.writeFileSync(__dirname + '/patched.html', out);
console.log('live sha   :', crypto.createHash('sha256').update(live).digest('hex'));
console.log('patched sha:', crypto.createHash('sha256').update(out).digest('hex'), '| size change:', out.length - live.length, 'chars');

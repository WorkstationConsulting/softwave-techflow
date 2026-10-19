// Reusable production patch maker: live bytes + the NEW build's version of named top-level statements, nothing else.
//   node make_statement_swap.js --swap name1,name2 [--insert newName1,newName2 --before existingName]
// Reads live_base.html (what is live right now) and full_build_assembled.html (node assemble2.js output, copied). Writes patched.html.
// Use it only after node stm_diff.js showed that each swapped statement differs from live by nothing except the intended change. Every swap must match exactly once.
const fs = require('fs'), crypto = require('crypto');
const { locateMainScript, topLevelStatements } = require('./build_generic');
const arg = (k) => { const i = process.argv.indexOf('--' + k); return i > 0 ? (process.argv[i + 1] || '').split(',').filter(Boolean) : []; };
const SWAP = arg('swap'), INSERT = arg('insert'), BEFORE = arg('before')[0];
if (!SWAP.length && !INSERT.length) { console.log('nothing to do: give --swap and/or --insert'); process.exit(1); }
const live = fs.readFileSync(__dirname + '/live_base.html', 'utf8'), full = fs.readFileSync(__dirname + '/full_build_assembled.html', 'utf8');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const stm = (h) => { const l = locateMainScript(h); return new Map(topLevelStatements(h.slice(l.start, l.end)).map(s => [nm(s.text), s.text])); };
const L = stm(live), F = stm(full); let out = live;
const once = (o, w, label) => { if (out.split(o).length !== 2) { console.log('STOP: ' + label + ' not found exactly once'); process.exit(1); } out = out.replace(o, () => w); };
for (const n of SWAP) { const o = L.get(n), w = F.get(n); if (!o || !w) { console.log('STOP: missing ' + n); process.exit(1); } once(o, w, 'swap ' + n); }
if (INSERT.length) {
  if (!BEFORE || !L.get(BEFORE)) { console.log('STOP: --before must name a statement that exists in live'); process.exit(1); }
  const added = INSERT.map(n => { const w = F.get(n); if (!w) { console.log('STOP: new statement missing in the full build: ' + n); process.exit(1); } if (L.has(n)) { console.log('STOP: ' + n + ' already exists in live'); process.exit(1); } return w; }).join('');
  const anchor = out.includes(F.get(BEFORE)) ? F.get(BEFORE) : L.get(BEFORE);   // after a swap the anchor is the new text
  once(anchor, added + anchor, 'insert before ' + BEFORE);
}
fs.writeFileSync(__dirname + '/patched.html', out);
console.log('live sha   :', crypto.createHash('sha256').update(live).digest('hex'));
console.log('patched sha:', crypto.createHash('sha256').update(out).digest('hex'), '| size change:', out.length - live.length, 'chars');

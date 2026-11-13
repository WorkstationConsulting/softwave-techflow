// Production patch 2026-11-12f: the check-in desk can log a repaired unit that has no record at all as Returned from MTS (Isaac 2026-11-12, no restriction). ONE function swapped, nothing else.
// Safety: checkInReturnedFromMts on live must equal the minified source of the last shipped commit (2ea2af8) before it is swapped; the new text comes from the current source. Output: patched.html
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto'), terser = require('terser');
const { locateMainScript, topLevelStatements } = require('./build_generic'); const D = __dirname, ROOT = path.resolve(D, '../..');
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const mini = async (code) => { const r = await terser.minify(code, { compress: false, mangle: false, format: { comments: false } }); if (r.error) throw r.error; return r.code; };
const stmts = (inner) => { const m = new Map(); topLevelStatements(inner).forEach(s => { const n = nm(s.text); if (n && !m.has(n)) m.set(n, s.text); }); return m; };
(async () => {
  const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
  const oldSrc = cp.execSync('git show 2ea2af8:apps/techflow/src/index.html', { cwd: ROOT, maxBuffer: 1 << 28 }).toString('utf8').replace(/\r\n/g, '\n');
  const newSrc = fs.readFileSync(path.join(ROOT, 'apps/techflow/src/index.html'), 'utf8').replace(/\r\n/g, '\n');
  const O = stmts(await mini(locateMainScript(oldSrc).inner)), Nw = stmts(await mini(locateMainScript(newSrc).inner));
  const lm = locateMainScript(live); const LS = topLevelStatements(lm.inner); const Lm = new Map(); LS.forEach((s, i) => { const n = nm(s.text); if (n && !Lm.has(n)) Lm.set(n, { i, text: s.text }); });
  const SWAP = 'checkInReturnedFromMts';
  if (!Lm.has(SWAP) || Lm.get(SWAP).text !== O.get(SWAP)) stop(SWAP + ' on live is not the old source, cannot swap whole');
  if (O.get(SWAP) === Nw.get(SWAP)) stop(SWAP + ' did not change');
  for (const dep of ['isIntakeDesk', 'plainText', 'historyIsLive', 'renderMtsCheckInPanel']) if (!Lm.has(dep)) stop('dependency missing on live: ' + dep);
  let out = '', pos = 0; const at = Lm.get(SWAP).i;
  LS.forEach((s, i) => { out += lm.inner.slice(pos, s.start); pos = s.end; out += (i === at) ? Nw.get(SWAP) : s.text; });
  out += lm.inner.slice(pos);
  const html = live.slice(0, lm.start) + out + live.slice(lm.end); fs.writeFileSync(path.join(D, 'patched.html'), html);
  console.log('swapped', SWAP); console.log('patched', crypto.createHash('sha256').update(html).digest('hex'), 'bytes added', Buffer.byteLength(html) - Buffer.byteLength(live));
})();

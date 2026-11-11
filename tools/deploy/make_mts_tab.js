// Production patch 2026-11-11c: "Back from MTS (repaired)" panel on the Check-In tab, shown to admins as well as Taylor (Isaac 2026-11-11).
// New statements (mtsAtRows, renderMtsCheckInPanel) and the changed checkInReturnedFromMts come from the new source (minified like production); startSession and setSub get one exact edit each; the panel markup goes at the top of the Check-In tab.
// Safety: checkInReturnedFromMts on live must equal the minified OLD source (git HEAD~1) before it is swapped; every edit matches exactly once. Output: patched.html
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto'), terser = require('terser');
const { locateMainScript, topLevelStatements } = require('./build_generic'); const D = __dirname, ROOT = path.resolve(D, '../..');
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const mini = async (code) => { const r = await terser.minify(code, { compress: false, mangle: false, format: { comments: false } }); if (r.error) throw r.error; return r.code; };
const stmts = (inner) => { const m = new Map(); topLevelStatements(inner).forEach(s => { const n = nm(s.text); if (n && !m.has(n)) m.set(n, s.text); }); return m; };
(async () => {
  const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
  const oldSrc = cp.execSync('git show HEAD~1:apps/techflow/src/index.html', { cwd: ROOT, maxBuffer: 1 << 28 }).toString('utf8').replace(/\r\n/g, '\n');
  const newSrc = fs.readFileSync(path.join(ROOT, 'apps/techflow/src/index.html'), 'utf8').replace(/\r\n/g, '\n');
  const O = stmts(await mini(locateMainScript(oldSrc).inner)), Nw = stmts(await mini(locateMainScript(newSrc).inner));
  const lm = locateMainScript(live); const LS = topLevelStatements(lm.inner); const Lm = new Map(); LS.forEach((s, i) => { const n = nm(s.text); if (n && !Lm.has(n)) Lm.set(n, { i, text: s.text }); });
  const SWAP = 'checkInReturnedFromMts', NEWS = ['mtsAtRows', 'renderMtsCheckInPanel'];
  if (!Lm.has(SWAP) || Lm.get(SWAP).text !== O.get(SWAP)) stop(SWAP + ' on live is not the old source, cannot swap whole'); if (O.get(SWAP) === Nw.get(SWAP)) stop(SWAP + ' did not change');
  NEWS.forEach(n => { if (!Nw.has(n)) stop(n + ' missing from the new source'); if (Lm.has(n)) stop(n + ' already on live'); });
  let out = '', pos = 0; const at = Lm.get(SWAP).i;
  LS.forEach((s, i) => { out += lm.inner.slice(pos, s.start); pos = s.end; if (i === at) out += NEWS.map(n => Nw.get(n)).join('') + Nw.get(SWAP); else out += s.text; });
  out += lm.inner.slice(pos);
  const once = (s, a, b, label) => { const c = s.split(a).length - 1; if (c !== 1) stop(label + ' matched ' + c); return s.replace(a, () => b); };
  out = once(out, 'stabCheckInEl.style.display=isIntakeDesk(u)?"":"none"', 'stabCheckInEl.style.display=isIntakeDesk(u)||u.role==="admin"?"":"none"', 'Check-In tab visibility');
  out = once(out, 'if(subId==="sub-checkin"){try{renderRtsInline()}catch(e){}}', 'if(subId==="sub-checkin"){try{renderRtsInline()}catch(e){}try{renderMtsCheckInPanel()}catch(e){}}', 'setSub hook');
  let html = live.slice(0, lm.start) + out + live.slice(lm.end);
  // the panel markup: the lines from the Check-In sub-view opening up to the existing "Check-In" panel
  const slice = (src) => { const a = src.indexOf('<div class="subview" id="sub-checkin">'); const m = '<div class="panel pp">'; const e = src.indexOf(m, a) + m.length; return src.slice(a, e).replace(/\n/g, '\r\n'); };
  const oldBlock = slice(oldSrc), newBlock = slice(newSrc); html = once(html, oldBlock, newBlock, 'Check-In panel markup');
  fs.writeFileSync(path.join(D, 'patched.html'), html);
  console.log('swapped', SWAP, '| inserted', NEWS.join(', ')); console.log('patched', crypto.createHash('sha256').update(html).digest('hex'), 'bytes added', Buffer.byteLength(html) - Buffer.byteLength(live));
})();

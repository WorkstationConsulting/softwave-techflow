// Production patch 2026-11-12d: admins see the Return to Stock tab view only (every box and button switched off, Save link refused); only the check-in desk can bill or save a link. Two functions swapped and one exact edit, nothing else.
// Safety: checkInReturnedFromMts on live must equal the minified source of the last shipped commit (fc092fb) before it is swapped; the new text comes from the current source. Output: patched.html
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto'), terser = require('terser');
const { locateMainScript, topLevelStatements } = require('./build_generic'); const D = __dirname, ROOT = path.resolve(D, '../..');
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const mini = async (code) => { const r = await terser.minify(code, { compress: false, mangle: false, format: { comments: false } }); if (r.error) throw r.error; return r.code; };
const stmts = (inner) => { const m = new Map(); topLevelStatements(inner).forEach(s => { const n = nm(s.text); if (n && !m.has(n)) m.set(n, s.text); }); return m; };
(async () => {
  const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
  const oldSrc = cp.execSync('git show fc092fb:apps/techflow/src/index.html', { cwd: ROOT, maxBuffer: 1 << 28 }).toString('utf8').replace(/\r\n/g, '\n');
  const newSrc = fs.readFileSync(path.join(ROOT, 'apps/techflow/src/index.html'), 'utf8').replace(/\r\n/g, '\n');
  const O = stmts(await mini(locateMainScript(oldSrc).inner)), Nw = stmts(await mini(locateMainScript(newSrc).inner));
  const lm = locateMainScript(live); const LS = topLevelStatements(lm.inner); const Lm = new Map(); LS.forEach((s, i) => { const n = nm(s.text); if (n && !Lm.has(n)) Lm.set(n, { i, text: s.text }); });
  const SWAPS = ['startSession', 'rtsSaveLink', 'canDoReturnToStock', 'RTS_TECH_BLOCK_MSG'];
  SWAPS.forEach(n => { if (!Lm.has(n) || Lm.get(n).text !== O.get(n)) stop(n + ' on live is not the last shipped source, cannot swap whole'); if (O.get(n) === Nw.get(n)) stop(n + ' did not change'); });
  for (const dep of ['isIntakeDesk']) if (!Lm.has(dep)) stop('dependency missing on live: ' + dep);
  let out = '', pos = 0;
  LS.forEach((s, i) => { out += lm.inner.slice(pos, s.start); pos = s.end; const n = nm(s.text); out += (n && SWAPS.includes(n) && Lm.get(n).i === i) ? Nw.get(n) : s.text; });
  out += lm.inner.slice(pos);
  // renderRtsBillTab differs on live (the held-back 'billing line already exists' note), so it gets one exact-once edit at its end instead
  const endOld = 'rows.forEach(r=>{try{wireShockFieldFormatting("rtsh-"+r.request_id);wireShockFieldFormatting("rtsq-"+r.request_id)}catch(e){}})}function rtsLinkValue(';
  const c = out.split(endOld).length - 1; if (c !== 1) stop('renderRtsBillTab end matched ' + c);
  out = out.replace(endOld, () => endOld.replace('catch(e){}})}function rtsLinkValue(', 'catch(e){}});if(!canDoReturnToStock())body.querySelectorAll("input,button").forEach(e=>{e.disabled=true})}function rtsLinkValue('));
  const html = live.slice(0, lm.start) + out + live.slice(lm.end); fs.writeFileSync(path.join(D, 'patched.html'), html);
  console.log('swapped', SWAPS.join(', ')); console.log('patched', crypto.createHash('sha256').update(html).digest('hex'), 'bytes added', Buffer.byteLength(html) - Buffer.byteLength(live));
})();

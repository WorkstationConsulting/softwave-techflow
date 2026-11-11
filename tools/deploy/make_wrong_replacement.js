// Production patch 2026-11-11a: "wrong replacement serial" correction + voiding a replacement order releases its unit (Isaac 2026-11-11, 8228 / 5729 / Grasshopper).
// Two changed statements (addCorrection, confirmVoid) and four new ones are taken from the new source (minified like production); the Add Correction form gets the replacement_sn field.
// Safety: each changed statement on live must equal the minified OLD source (git HEAD) before it is swapped; every edit matches exactly once. Output: patched.html
// node make_wrong_replacement.js   (run BEFORE committing the source change, so git HEAD is the old source)
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto'), terser = require('terser');
const { locateMainScript, topLevelStatements } = require('./build_generic'); const D = __dirname, ROOT = path.resolve(D, '../..');
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const mini = async (code) => { const r = await terser.minify(code, { compress: false, mangle: false, format: { comments: false } }); if (r.error) throw r.error; return r.code; };
const stmts = (inner) => { const m = new Map(); topLevelStatements(inner).forEach(s => { const n = nm(s.text); if (n && !m.has(n)) m.set(n, s.text); }); return m; };
(async () => {
  const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
  const oldSrc = cp.execSync('git show HEAD:apps/techflow/src/index.html', { cwd: ROOT, maxBuffer: 1 << 28 }).toString('utf8').replace(/\r\n/g, '\n');
  const newSrc = fs.readFileSync(path.join(ROOT, 'apps/techflow/src/index.html'), 'utf8').replace(/\r\n/g, '\n');
  const O = stmts(await mini(locateMainScript(oldSrc).inner)), Nw = stmts(await mini(locateMainScript(newSrc).inner));
  const lm = locateMainScript(live); const LS = topLevelStatements(lm.inner); const Lm = new Map(); LS.forEach((s, i) => { const n = nm(s.text); if (n && !Lm.has(n)) Lm.set(n, { i, text: s.text }); });
  const CHANGED = ['addCorrection'], NEWS = ['sameClinicName', 'restoreWronglyUsedUnit', 'applyReplacementCorrection', 'corrFieldChanged'];
  CHANGED.forEach(n => { if (!Lm.has(n) || !O.has(n) || !Nw.has(n)) stop(n + ' missing'); if (Lm.get(n).text !== O.get(n)) stop(n + ' on live is not the old source, cannot swap whole'); if (O.get(n) === Nw.get(n)) stop(n + ' did not change'); });
  NEWS.forEach(n => { if (!Nw.has(n)) stop(n + ' missing from the new source'); if (Lm.has(n)) stop(n + ' already on live'); });
  let out = '', pos = 0; const first = Lm.get('addCorrection').i;
  LS.forEach((s, i) => { out += lm.inner.slice(pos, s.start); pos = s.end; if (i === first) out += NEWS.map(n => Nw.get(n)).join(''); const n = nm(s.text); out += (CHANGED.includes(n) && Lm.get(n).i === i) ? Nw.get(n) : s.text; });
  out += lm.inner.slice(pos);
  // confirmVoid on live lacks an older staged block, so it gets ONE exact edit instead of a whole swap: after a replacement order is voided, its unit is released
  const BT = String.fromCharCode(96), DL = '$' + '{';
  const T0 = 'toast(' + BT + DL + 'pendingVoidId} voided · Visible in Audit Log' + BT + ')}else{const corrOld=';
  const T1 = 'let backMsg="";if((sr.replacement_sn||"").trim()&&/REPLACEMENT|REPAIR-REPLACEMENT/i.test(sr.work_done||"")){try{const{data:rawJob}=await sb.from("service_requests").select("clinic_name").eq("request_id",pendingVoidId).maybeSingle();const b=await restoreWronglyUsedUnit(sr.replacement_sn,rawJob?rawJob.clinic_name:sr.clinic);backMsg=b.message}catch(e){}}toast(' + BT + DL + 'pendingVoidId} voided · Visible in Audit Log' + BT + '+(backMsg?" · "+backMsg:""),backMsg?9e3:undefined)}else{const corrOld=';
  if (out.split(T0).length - 1 !== 1) stop('void toast matched ' + (out.split(T0).length - 1)); out = out.replace(T0, () => T1);
  let html = live.slice(0, lm.start) + out + live.slice(lm.end);
  // the form: replace the old select block with the new one (taken from the source)
  const block = (src) => { const a = src.indexOf('<select class="fi" id="corrField"'); const e = src.indexOf('</select>', a) + 9; return { a, e }; };
  const ob = block(oldSrc); const oldBlock = oldSrc.slice(ob.a, ob.e).replace(/\n/g, '\r\n');
  const nb = block(newSrc); const hintEnd = newSrc.indexOf('only changes the serial on that one order.</div>', nb.e); if (hintEnd < 0) stop('hint not found'); const newBlock = newSrc.slice(nb.a, hintEnd + 'only changes the serial on that one order.</div>'.length).replace(/\n/g, '\r\n');
  const cnt = html.split(oldBlock).length - 1; if (cnt !== 1) stop('form block matched ' + cnt); html = html.replace(oldBlock, () => newBlock);
  fs.writeFileSync(path.join(D, 'patched.html'), html);
  console.log('swapped', CHANGED.join(', '), '| inserted', NEWS.join(', ')); console.log('patched', crypto.createHash('sha256').update(html).digest('hex'), 'bytes added', Buffer.byteLength(html) - Buffer.byteLength(live));
})();

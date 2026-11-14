// Production patch 2026-11-14a: in the Active Jobs pencil only the serial number can be corrected; the clinic is locked, and a serial already on another job says where it is (Isaac 2026-11-12). Two functions swapped and two exact edits in the Active Jobs card, nothing else.
// Safety: checkInReturnedFromMts on live must equal the minified source of the last shipped commit (fc092fb) before it is swapped; the new text comes from the current source. Output: patched.html
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto'), terser = require('terser');
const { locateMainScript, topLevelStatements } = require('./build_generic'); const D = __dirname, ROOT = path.resolve(D, '../..');
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const mini = async (code) => { const r = await terser.minify(code, { compress: false, mangle: false, format: { comments: false } }); if (r.error) throw r.error; return r.code; };
const stmts = (inner) => { const m = new Map(); topLevelStatements(inner).forEach(s => { const n = nm(s.text); if (n && !m.has(n)) m.set(n, s.text); }); return m; };
(async () => {
  const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
  const oldSrc = cp.execSync('git show adf52b5:apps/techflow/src/index.html', { cwd: ROOT, maxBuffer: 1 << 28 }).toString('utf8').replace(/\r\n/g, '\n');
  const newSrc = fs.readFileSync(path.join(ROOT, 'apps/techflow/src/index.html'), 'utf8').replace(/\r\n/g, '\n');
  const O = stmts(await mini(locateMainScript(oldSrc).inner)), Nw = stmts(await mini(locateMainScript(newSrc).inner));
  const lm = locateMainScript(live); const LS = topLevelStatements(lm.inner); const Lm = new Map(); LS.forEach((s, i) => { const n = nm(s.text); if (n && !Lm.has(n)) Lm.set(n, { i, text: s.text }); });
  const SWAPS = ['saveSnClinicEdit', 'demoApi'];
  SWAPS.forEach(n => { if (!Lm.has(n) || Lm.get(n).text !== O.get(n)) stop(n + ' on live is not the last shipped source, cannot swap whole'); if (O.get(n) === Nw.get(n)) stop(n + ' did not change'); });
  for (const dep of ['isIntakeDesk']) if (!Lm.has(dep)) stop('dependency missing on live: ' + dep);
  let out = '', pos = 0;
  LS.forEach((s, i) => { out += lm.inner.slice(pos, s.start); pos = s.end; const n = nm(s.text); out += (n && SWAPS.includes(n) && Lm.get(n).i === i) ? Nw.get(n) : s.text; });
  out += lm.inner.slice(pos);
  const once = (a, b, label) => { const c = out.split(a).length - 1; if (c !== 1) stop(label + ' matched ' + c); out = out.replace(a, () => b); };
  once('title=\"Edit Serial Number / Clinic Name\"', 'title=\"Edit Serial Number\"', 'pencil title');
  once('<input class=\"wip-val\" id=\"snEditClinic-${r.request_id}\" value=\"${escapeHtml(r.clinic||\"\")}\" placeholder=\"Clinic Name\">', '<span id=\"snEditClinic-${r.request_id}\" style=\"font-size:12px;color:var(--muted);align-self:center\">${escapeHtml(r.clinic||\"\")} \u00b7 the clinic is set at check-in and cannot be changed here</span>', 'clinic input');
  const html = live.slice(0, lm.start) + out + live.slice(lm.end); fs.writeFileSync(path.join(D, 'patched.html'), html);
  console.log('swapped', SWAPS.join(', ')); console.log('patched', crypto.createHash('sha256').update(html).digest('hex'), 'bytes added', Buffer.byteLength(html) - Buffer.byteLength(live));
})();

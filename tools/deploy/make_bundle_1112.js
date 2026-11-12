// Production patch 2026-11-12b: Return to Stock for the check-in desk only; Ad-Hoc/My Work stop writing the RTS/TRT Owned doctor; stock-service lines export TRT Stock as the clinic and never "Return to TRT Stock" unless they are one; 100 APP percent readings get the % sign; a job cannot be sent on without an Outcome.
// Seven functions are swapped whole, only after proving the live text equals the minified OLD source (0a7ab32); five new helper statements are added; two functions that differ on live (saveQuickUpdate, accountingRowFields) get exact-once edits instead.
// No markup or CSS changes (proved by analyze_bundle.js). Output: patched.html
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto'), terser = require('terser');
const { locateMainScript, topLevelStatements } = require('./build_generic'); const D = __dirname, ROOT = path.resolve(D, '../..');
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const mini = async (code) => { const r = await terser.minify(code, { compress: false, mangle: false, format: { comments: false } }); if (r.error) throw r.error; return r.code; };
const stmts = (inner) => { const m = new Map(); topLevelStatements(inner).forEach(s => { const n = nm(s.text); if (n && !m.has(n)) m.set(n, s.text); }); return m; };
(async () => {
  const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
  const oldSrc = cp.execSync('git show 0a7ab32:apps/techflow/src/index.html', { cwd: ROOT, maxBuffer: 1 << 28 }).toString('utf8').replace(/\r\n/g, '\n');
  const newSrc = fs.readFileSync(path.join(ROOT, 'apps/techflow/src/index.html'), 'utf8').replace(/\r\n/g, '\n');
  const O = stmts(await mini(locateMainScript(oldSrc).inner)), Nw = stmts(await mini(locateMainScript(newSrc).inner));
  const lm = locateMainScript(live); const LS = topLevelStatements(lm.inner); const Lm = new Map(); LS.forEach((s, i) => { const n = nm(s.text); if (n && !Lm.has(n)) Lm.set(n, { i, text: s.text }); });
  const SWAP = ['demoApi', 'startSession', 'refreshWorkTypesAndParts', 'saveInlineUpdate', 'rtsBill', 'updateTrtStockFieldHints', 'resolveDoctorField'];
  const ADD = ['canDoReturnToStock', 'RTS_TECH_BLOCK_MSG', 'shockPercentPair', 'stockUsedForClinic', 'stockServiceOutcome'];
  SWAP.forEach(n => { if (!Lm.has(n) || !O.has(n) || !Nw.has(n)) stop(n + ' missing'); if (Lm.get(n).text !== O.get(n)) stop(n + ' on live is not the old source, cannot swap whole'); if (O.get(n) === Nw.get(n)) stop(n + ' did not change'); });
  ADD.forEach(n => { if (!Nw.has(n)) stop(n + ' missing from new source'); if (Lm.has(n)) stop(n + ' already on live'); });
  // everything else that changed in the source must already be on live (history wording, patch 2026-11-12a) or be one of the two edited functions
  const changedOther = [...Nw.keys()].filter(n => O.has(n) && O.get(n) !== Nw.get(n) && !SWAP.includes(n) && n !== 'saveQuickUpdate' && n !== 'accountingRowFields');
  console.log('changed in source but handled elsewhere (already live via 2026-11-12a):', changedOther.join(', '));
  if (changedOther.some(n => !['loadMovementHistory', 'renderMoveFeed'].includes(n))) stop('unexpected changed statement: ' + changedOther.join(', '));
  const addedText = ADD.map(n => Nw.get(n)).join('');
  const at = Lm.get('accountingRowFields').i;
  let out = '', pos = 0;
  LS.forEach((s, i) => {
    out += lm.inner.slice(pos, s.start); pos = s.end; const n = nm(s.text);
    if (i === at) out += addedText + s.text;
    else if (n && SWAP.includes(n) && Lm.get(n).i === i) out += Nw.get(n);
    else out += s.text;
  });
  out += lm.inner.slice(pos);
  const once = (a, b, label) => { const c = out.split(a).length - 1; if (c !== 1) stop(label + ' matched ' + c); out = out.replace(a, () => b); };
  // accountingRowFields (live carries its own differences, so exact-once edits)
  once('const shockActual=normalizeShockCount(r.shock_actual,r.app_type);const shockOutgoing=normalizeShockCount(r.shock_outgoing,r.app_type);',
    'const shockPair=shockPercentPair(r.shock_actual,r.shock_outgoing,r.app_type);const shockActual=normalizeShockCount(shockPair.actual,r.app_type);const shockOutgoing=normalizeShockCount(shockPair.outgoing,r.app_type);', 'export shock pair');
  once('clinic:returnedUnitBillClinic(r)||rtsCheckInOrigin(r)||r.clinic,doctor:r.doctor,swid:returnedUnitBillClinic(r)&&r.bill_swid?r.bill_swid:r.swid||"",',
    'clinic:returnedUnitBillClinic(r)||rtsCheckInOrigin(r)||(stockUsedForClinic(r)?"TRT Stock":r.clinic),doctor:r.doctor,swid:returnedUnitBillClinic(r)&&r.bill_swid?r.bill_swid:stockUsedForClinic(r)?0:r.swid||"",', 'export clinic and swid');
  once('outcome:isWaitingPartsRow(r)?WAITING_PARTS_EXPORT_LABEL:outcomeLabel,', 'outcome:isWaitingPartsRow(r)?WAITING_PARTS_EXPORT_LABEL:stockServiceOutcome(r,outcomeLabel),', 'export outcome');
  // saveQuickUpdate (Ad-Hoc / Quick Update)
  once('async function saveQuickUpdate(markDone=false,skipProviderCheck=false,waitingForReplacement=false){const saveBtn=document.getElementById("ahSubmitBtn");',
    'async function saveQuickUpdate(markDone=false,skipProviderCheck=false,waitingForReplacement=false){if((document.getElementById("quWorkDone")?.value||"").toUpperCase()==="RETURN TO STOCK"&&!canDoReturnToStock()){toast(RTS_TECH_BLOCK_MSG,7000);return}const saveBtn=document.getElementById("ahSubmitBtn");', 'Ad-Hoc guard');
  once('return}const params={request_id:id,app_type:appType,work_done:workDone,shock_actual:shockVal("quShock"),shock_outgoing:shockVal("quShockOut"),',
    'return}if(markDone&&document.getElementById("quOutcome")&&!document.getElementById("quOutcome").value&&w!=="RETURN TO STOCK"){toast("Select an Outcome before sending this job on.",6000);return}const params={request_id:id,app_type:appType,work_done:workDone,shock_actual:shockPercentPair(shockVal("quShock"),shockVal("quShockOut"),appType).actual,shock_outgoing:shockPercentPair(shockVal("quShock"),shockVal("quShockOut"),appType).outgoing,', 'Ad-Hoc outcome and percent');
  const html = live.slice(0, lm.start) + out + live.slice(lm.end); fs.writeFileSync(path.join(D, 'patched.html'), html);
  console.log('swapped', SWAP.length, '| added', ADD.length, '| 5 exact-once edits'); console.log('patched', crypto.createHash('sha256').update(html).digest('hex'), 'bytes added', Buffer.byteLength(html) - Buffer.byteLength(live));
})();

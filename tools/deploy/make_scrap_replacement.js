// Production patch 2026-11-09b: ONLY the Scrap replacement box (Isaac 2026-11-09: "if an outcome is scrap for a clinic's applicator add the replacement SN box").
// Scrapping a clinic's unit can name the replacement that goes to them; that replacement is sent to Final QC as fulfilment only, with a no-charge line (same as Return to Stock / Sent to MTS).
// NOT included (stay on staging): scrap approval, the Scrapped tab, the Ready-only replacement rule, the stock-record closing, N/A shipping, the Ready Queue chips, Don't Have It Yet changes.
// Method: six exact-once edits on the live bytes (live_now.html) + one new function taken from the source and minified the same way. Output: patched.html
const fs = require('fs'), path = require('path'), crypto = require('crypto'), terser = require('terser');
const { locateMainScript, topLevelStatements } = require('./build_generic');
const D = __dirname; const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const mini = async (code) => { const r = await terser.minify(code, { compress: false, mangle: false, format: { comments: false } }); if (r.error) throw r.error; return r.code; };
const once = (s, a, b, label) => { const n = s.split(a).length - 1; if (n !== 1) stop(label + ' matched ' + n + ' times'); return s.replace(a, () => b); };
(async () => {
  const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
  const lm = locateMainScript(live); let s = lm.inner;
  // the new function, taken from the current source (it calls only sb, clinicIsTrtStock, makeReplacementFinalQcEntry and toast, all on live)
  const cur = fs.readFileSync(path.join(D, '../../apps/techflow/src/index.html'), 'utf8').replace(/\r\n/g, '\n');
  const CS = topLevelStatements(locateMainScript(cur).inner); const st = CS.find(x => /^async function scrapReplacementFulfillment\b/.test(x.text)); if (!st) stop('scrapReplacementFulfillment not found in source');
  const fn = await mini(st.text); if (/closeStockRecordForReplacement|scrapNeedsApproval/.test(fn)) stop('the new function pulls in staging-only code');
  s = once(s, 'const REPLACEMENT_SN_OPTIONAL=new Set(["REPLACEMENT FOR APP NOT HERE","RETURN TO STOCK"]);', 'const REPLACEMENT_SN_OPTIONAL=new Set(["REPLACEMENT FOR APP NOT HERE","RETURN TO STOCK","SCRAP"]);', 'REPLACEMENT_SN_OPTIONAL');
  s = once(s, 'return false;return NEEDS_REPLACEMENT_SN.has(wu)}', 'return false;if(wu==="SCRAP")return!clinicIsTrtStock(clinic);return NEEDS_REPLACEMENT_SN.has(wu)}', 'replacementSnApplies');
  s = once(s, '(kind==="mts"?"MTS":"returned")', '(kind==="mts"?"MTS":kind==="scrap"?"scrapped":"returned")', 'fulfilment note');
  s = once(s, 'async function makeReplacementFinalQcEntry(', fn + 'async function makeReplacementFinalQcEntry(', 'insert scrapReplacementFulfillment');
  s = once(s, 'if(markDone&&NEEDS_MTS.has(wu)){const sr=', 'if(markDone&&NEEDS_SCRAP.has(wu))await scrapReplacementFulfillment(id);if(markDone&&NEEDS_MTS.has(wu)){const sr=', 'Active Jobs save');
  s = once(s, 'if(markDone&&NEEDS_MTS.has(w)){', 'if(markDone&&NEEDS_SCRAP.has(w))await scrapReplacementFulfillment(id);if(markDone&&NEEDS_MTS.has(w)){', 'Quick Update save');
  const html = live.slice(0, lm.start) + s + live.slice(lm.end);
  fs.writeFileSync(path.join(D, 'patched.html'), html);
  const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  console.log('6 edits applied, each matched exactly once'); console.log('live   ', sha(fs.readFileSync(path.join(D, 'live_now.html'))).slice(0, 12)); console.log('patched', sha(fs.readFileSync(path.join(D, 'patched.html'))), 'bytes added', Buffer.byteLength(html) - Buffer.byteLength(live));
})();

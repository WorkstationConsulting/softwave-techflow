// Production patch 2026-11-10: builds the SCOPED SOURCE = the current source with the "edit features" taken back out (Isaac/Tobiloba 2026-11-10: "push everything apart from the edit features").
// Edit features left out: (1) the TRT Stock status field in Edit unit details; (2) Awaiting Original Return: logging a known serial and Taylor's Edit on a serial.
// Output: scoped_src.html (CRLF, same as the source). node make_scoped_source.js
const fs = require('fs'), path = require('path'), cp = require('child_process');
const { locateMainScript, topLevelStatements } = require('./build_generic');
const ROOT = path.resolve(__dirname, '../..'); const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const git = (rev) => cp.execSync('git show ' + rev + ':apps/techflow/src/index.html', { cwd: ROOT, maxBuffer: 1 << 28 }).toString('utf8');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const N = '\r\n';
let cur = fs.readFileSync(path.join(ROOT, 'apps/techflow/src/index.html'), 'utf8');
const OLD_A = git('e209711'), OLD_B = git('e058137');   // before the Awaiting-Original-Return edit work / before the Edit-unit-details stock field (fc391c1 is after e058137)
const stmts = (h) => { const l = locateMainScript(h); return { l, list: topLevelStatements(h.slice(l.start, l.end)), base: l.start }; };
const swapStatement = (name, oldHtml) => {
  const c = stmts(cur), o = stmts(oldHtml);
  const ci = c.list.findIndex(s => nm(s.text) === name), oi = o.list.findIndex(s => nm(s.text) === name);
  if (ci < 0 || oi < 0) stop(name + ' not found (cur ' + ci + ', old ' + oi + ')');
  const s = c.list[ci]; const abs0 = c.base + s.start, abs1 = c.base + s.end;
  cur = cur.slice(0, abs0) + o.list[oi].text + cur.slice(abs1);
};
const dropStatement = (name) => { const c = stmts(cur); const i = c.list.findIndex(s => nm(s.text) === name); if (i < 0) stop(name + ' not found to drop'); const s = c.list[i]; cur = cur.slice(0, c.base + s.start) + cur.slice(c.base + s.end); };
const once = (a, b, label) => { const n = cur.split(a).length - 1; if (n !== 1) stop(label + ' matched ' + n + ' times'); cur = cur.replace(a, () => b); };
// (2) Awaiting Original Return back to how it was before the known-serial / edit work
swapStatement('logUnknownReplacement', OLD_A); swapStatement('saveReplacedSerial', OLD_A); swapStatement('renderReplacedStockTab', OLD_A);
dropStatement('editReplacedSerial'); dropStatement('renderReplacedStockLocal');
once("  if (markDone && w === 'REPLACEMENT FOR APP NOT HERE' && sr && replacementSn) {" + N + "    if (!sr.app_sn) logUnknownReplacement(id, sr.clinic, replacementSn);" + N + "    else if (String(sr.app_sn).trim().toUpperCase() !== String(replacementSn).trim().toUpperCase()) logUnknownReplacement(id, sr.clinic, replacementSn, sr.app_sn);" + N + "  }",
  "  if (markDone && w === 'REPLACEMENT FOR APP NOT HERE' && sr && !sr.app_sn && replacementSn) logUnknownReplacement(id, sr.clinic, replacementSn);", 'known-serial call site');
// keep the Return to Stock search working on Awaiting Original Return
once("  const rows = replacedStockRows.filter(r => !q || [r.received_from_clinic, r.received_serial, r.replaced_by_serial, r.replaced_clinic].some(v => (v || '').toLowerCase().includes(q)));",
  "  const rq = rtsSearchQ();" + N + "  const rows = replacedStockRows.filter(r => !q || [r.received_from_clinic, r.received_serial, r.replaced_by_serial, r.replaced_clinic].some(v => (v || '').toLowerCase().includes(q))).filter(r => !rq || [r.received_from_clinic, r.received_serial, r.replaced_by_serial, r.replaced_clinic].some(v => String(v || '').toLowerCase().includes(rq)));", 'awaiting search filter');
// (1) Edit unit details: no TRT Stock status field
swapStatement('openUnitEdit', OLD_B); swapStatement('saveUnitEdit', OLD_B);
const lines = cur.split(N); const ix = lines.findIndex(l => l.indexOf('id="ueStockWrap"') >= 0); if (ix < 0) stop('ueStockWrap not found'); lines.splice(ix, 1); cur = lines.join(N);
fs.writeFileSync(path.join(__dirname, 'scoped_src.html'), cur);
const bad = ['ueStockWrap', 'editReplacedSerial', 'renderReplacedStockLocal', 'ueStockCond'].filter(x => cur.includes(x)); if (bad.length) stop('edit-feature leftovers: ' + bad.join(', '));
console.log('scoped_src.html written', cur.length, 'chars; edit features removed, no leftovers');

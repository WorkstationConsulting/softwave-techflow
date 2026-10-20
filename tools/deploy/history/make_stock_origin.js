// Production patch "stock origin" 2026-10-20: live bytes + ONLY the "Came from" work.
// Swapped from the full build: demoApi (check_in keeps the typed clinic as a note), stockPileClinicHtml, submitCheckIn. Added: stockOrigin.
// renderTrtStockTab is edited on the LIVE text (one inserted line) because the staging version also carries the not-yet-live edit pencil.
// Every edit must match exactly once or the script stops. No markup or CSS changes.
const fs = require('fs'), crypto = require('crypto');
const { locateMainScript, topLevelStatements } = require('./build_generic');
const live = fs.readFileSync(__dirname + '/live_base.html', 'utf8'), full = fs.readFileSync(__dirname + '/full_build_assembled.html', 'utf8');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const Ll = locateMainScript(live), Fl = locateMainScript(full);
const Lscript = live.slice(Ll.start, Ll.end), Fscript = full.slice(Fl.start, Fl.end);
const Lst = topLevelStatements(Lscript), Fst = topLevelStatements(Fscript);
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
let script = Lscript;
const once = (o, w, label) => { if (script.split(o).length !== 2) stop(label + ' not found exactly once in live'); script = script.replace(o, () => w); };
const one = (list, n) => { const x = list.filter(s => nm(s.text) === n); if (x.length !== 1) stop('statement ' + n + ' count ' + x.length); return x[0].text; };
for (const n of ['demoApi', 'stockPileClinicHtml', 'submitCheckIn']) once(one(Lst, n), one(Fst, n), 'swap ' + n);
if (Lst.some(s => nm(s.text) === 'stockOrigin')) stop('stockOrigin already in live');
const newPile = one(Fst, 'stockPileClinicHtml');
once(newPile, one(Fst, 'stockOrigin') + newPile, 'insert stockOrigin before stockPileClinicHtml');
// the TRT Stock tab row: one line, on the live text
const NL = String.fromCharCode(92) + 'n';                                    // the two characters backslash + n that the minifier writes inside template strings
const anchor = NL + '        <div onclick="event.stopPropagation()">${trtStockShockEditHtml(r)}</div>';
const originLine = NL + '        ${stockOrigin(r)?`<div class="rr-meta" style="font-size:10px;font-weight:400">Came from ${stockOrigin(r)}</div>`:""}';
const liveTab = one(Lst, 'renderTrtStockTab');
if (liveTab.split(anchor).length !== 2) stop('TRT Stock row anchor not found exactly once');
once(liveTab, liveTab.replace(anchor, () => originLine + anchor), 'edit renderTrtStockTab');
const out = live.slice(0, Ll.start) + script + live.slice(Ll.end);
fs.writeFileSync(__dirname + '/patched.html', out);
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
console.log('live sha   :', sha(live));
console.log('patched sha:', sha(out), '| size change:', out.length - live.length, 'chars');
console.log('edit pencil leaked into the patch?', out.includes('unitEditPencil'), '| unit edit panel leaked?', out.includes('saveUnitEdit'));

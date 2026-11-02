// Production patch "where it is + how to find it" 2026-11-02: live bytes + ONLY the click path shown when a serial entered in Ad-Hoc Entry is already open.
// Isaac 2026-10-20 / call 2026-11-02: "when somebody searches a serial, direct you to where it is" and "push that live".
// What it does: two exact string edits inside doAhLookup (the "already open, <where>" strip gets "Find it: <path>"; the "open job found" strip gets the where and "To find it: <path>")
// and one added helper, openJobPath, taken unchanged from the staging build. Nothing else: no CSS, no markup, no database change.
// Deliberately NOT taken from staging: the Credit Hold strip that promises a confirm prompt live does not have (creditHoldAdHoc* is staging-only), and the "does not move it" wording.
// Every edit must match exactly once or the script stops.
// Inputs next to this file: live_now.html (the live file, fetched fresh), and BUILD (the staging build): node make_where_path.js [path-to-staging-build.html]
const fs = require('fs'), crypto = require('crypto');
const { locateMainScript, topLevelStatements } = require('./build_generic');
const live = fs.readFileSync(__dirname + '/live_now.html', 'utf8'), full = fs.readFileSync(process.argv[2] || 'C:/tmp/build_796.html', 'utf8');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const Ll = locateMainScript(live), Fl = locateMainScript(full);
const Lscript = live.slice(Ll.start, Ll.end), Fscript = full.slice(Fl.start, Fl.end);
const Lst = topLevelStatements(Lscript), Fst = topLevelStatements(Fscript);
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const one = (list, n) => { const x = list.filter(s => nm(s.text) === n); if (x.length !== 1) stop('statement ' + n + ' count ' + x.length); return x[0].text; };

if (live.includes('openJobPath')) stop('openJobPath is already in the live file');
const oldStm = one(Lst, 'doAhLookup');
let stm = oldStm;
const once = (o, w, label) => { if (stm.split(o).length !== 2) stop(label + ' not found exactly once in doAhLookup'); stm = stm.replace(o, () => w); };
once('will be blocked so it is not duplicated.</div>`', 'will be blocked so it is not duplicated.${openJobPath(openMatch)?" <b>Find it:</b> "+openJobPath(openMatch):""}</div>`', 'blocked strip');
once('Open job found \u2014 fields filled in below, saving will update it.</div>`', 'Open job found${openJobPath(openMatch)?", "+openJobWhere(openMatch):""} \u2014 fields filled in below, saving will update it.${openJobPath(openMatch)?" <b>To find it:</b> "+openJobPath(openMatch):""}</div>`', 'open-job strip');
if (!Lst.some(s => nm(s.text) === 'openJobWhere')) stop('openJobWhere is not in the live file');
let helper = one(Fst, 'openJobPath');
// one typo in the staging text (a doubled arrow in the Waiting on Carts path); fixed here, exactly once
if (helper.split('find the row → → Active Jobs').length !== 2) stop('the doubled-arrow typo was not found exactly once');
helper = helper.replace('find the row → → Active Jobs', () => 'find the row → Active Jobs');
if (/creditHoldAdHoc|ledger|finalQcShippedVia/.test(helper)) stop('the helper pulls in staging-only code');

if (Lscript.split(oldStm).length !== 2) stop('doAhLookup is not unique in the live script');
const script = Lscript.replace(oldStm, () => stm + helper);
const out = live.slice(0, Ll.start) + script + live.slice(Ll.end);
fs.writeFileSync(__dirname + '/patched.html', out);
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
console.log('live sha   :', sha(live));
console.log('patched sha:', sha(out), '| size change:', out.length - live.length, 'chars');
console.log('anything else leaked in?', ['creditHoldAdHoc', 'unitEditPencil', 'saveUnitEdit', 'rtsReplacedModal', 'finalQcShippedVia', 'serialMoveHistHtml', 'renderRtsBillTab', 'billing_hold', 'refreshServiceDataForNav'].filter(k => out.includes(k)));
console.log('CRLF kept:', !/[^\r]\n/.test(out) ? true : 'CHECK (lone LF present: ' + (out.match(/[^\r]\n/g) || []).length + ')', '| live had lone LF:', (live.match(/[^\r]\n/g) || []).length);
// statement-level proof: exactly one statement changed, exactly one added, nothing else
const P = topLevelStatements(out.slice(locateMainScript(out).start, locateMainScript(out).end));
const lm = new Map(Lst.map(s => [nm(s.text), s.text])), pm = new Map(P.map(s => [nm(s.text), s.text]));
const changed = [...pm].filter(([k, t]) => lm.has(k) && lm.get(k) !== t).map(([k]) => k), added = [...pm.keys()].filter(k => !lm.has(k)), removed = [...lm.keys()].filter(k => !pm.has(k));
console.log('statements changed:', changed.join(',') || '(none)', '| added:', added.join(',') || '(none)', '| removed:', removed.join(',') || '(none)');
if (changed.length !== 1 || changed[0] !== 'doAhLookup' || added.length !== 1 || added[0] !== 'openJobPath' || removed.length) stop('the patch changed more than intended');
console.log('OK: only doAhLookup changed and openJobPath added');

// Production = the live bytes plus ONLY the five items from Isaac's 2026-10-16 call:
//   Lookup for customer service, N/A in Actual Shock Count, Waiting on Carts on Complete service, cartridges in Client History + Lookup, who-sees-which-tabs.
// Whole statements are swapped for the new build's version ONLY where the statement differs from live by nothing but these items (checked by stm_diff.js);
// the Client History pieces are edited in place, because the new build also carries the held-back Compact view there.
// Every swap / edit must match exactly once. Reads live (patched_live_20261015a.html) and the assembled full build (full_build_assembled.html). Writes patched.html.
const fs = require('fs'), crypto = require('crypto');
const { locateMainScript, topLevelStatements } = require('./build_generic');
const live = fs.readFileSync(__dirname + '/patched_live_20261015a.html', 'utf8');
const full = fs.readFileSync(__dirname + '/full_build_assembled.html', 'utf8');
const stm = (h) => { const l = locateMainScript(h); return { l, st: topLevelStatements(h.slice(l.start, l.end)).map(s => s.text) }; };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const L = stm(live), F = stm(full);
const fmap = new Map(F.st.map(t => [nm(t), t]));
let out = live;
function replaceOnce(a, b, label) { const n = out.split(a).length - 1; if (n !== 1) { console.log('STOP: ' + n + ' matches for ' + label); process.exit(1); } out = out.replace(a, () => b); }
// 1. swap whole statements
const SWAP = ['demoApi', 'startSession', 'NAV_SECTIONS', 'buildNav', 'renderSerialLookupResultFor', 'renderCartsTab', 'confirmWaitingOnCarts', 'renderActiveJobs', 'onInlineWorkChange', 'saveInlineUpdate',
  'makeReplacementFinalQcEntry', 'mtsReplacementFulfillment', 'shockFieldKeydown', 'shockFieldSanitize', 'shockFieldBlur', 'wireShockFieldFormatting', 'shockVal'];
const liveBy = new Map(L.st.map(t => [nm(t), t]));
for (const n of SWAP) { const o = liveBy.get(n), nw = fmap.get(n); if (!o || !nw) { console.log('STOP: missing ' + n); process.exit(1); } replaceOnce(o, nw, 'swap ' + n); }
// 2. new statements (the who-sees-which-tabs code), placed just before buildNav as in the source
const NEWFN = ['tabAccessReady', 'tabAccessFor', 'isTabAccessManager', 'tabAccessLoad', 'tabCatalog', 'tabsForRole', 'applyTabAccess', 'rebuildNavKeepView', 'tabDraftFor', 'tabDraftChanged', 'tabAccessVisible',
  'toggleTabAccessPanel', 'renderTabAccessPanel', 'tabAccessToggle', 'saveTabAccess', 'exportTabAccessCsv'];
const added = NEWFN.map(n => { const t = fmap.get(n); if (!t) { console.log('STOP: new function missing ' + n); process.exit(1); } return t; }).join('');
const newBuildNav = fmap.get('buildNav');
replaceOnce(newBuildNav, added + newBuildNav, 'insert tab access functions');
// 3. Team screen markup: the button and the panel (markup is outside the script)
const BTN_OLD = '<button class="tb-btn dark" onclick="openDrawer(null)">+ Add Team Member</button>';
const mFull = full.indexOf(BTN_OLD) >= 0; // sanity: the full build has the wrapped version instead
const wrapOld = '<div style="display:flex;gap:8px"><button class="tb-btn" onclick="toggleTabAccessPanel()">Tab access</button><button class="tb-btn dark" onclick="openDrawer(null)">+ Add Team Member</button></div>';
if (full.split(wrapOld).length - 1 !== 1) { console.log('STOP: new Team button markup not found exactly once in the full build'); process.exit(1); }
const iUm = out.indexOf('<div class="um-layout">');
const i0 = out.lastIndexOf(BTN_OLD, iUm);
if (iUm < 0 || i0 < 0 || out.split('<div class="um-layout">').length - 1 !== 1) { console.log('STOP: Team markup anchors'); process.exit(1); }
const between = out.slice(i0 + BTN_OLD.length, iUm); // "\r\n        </div>\r\n        "
const nl = between.includes('\r\n') ? '\r\n' : '\n';
replaceOnce(BTN_OLD + between + '<div class="um-layout">', wrapOld + between + '<div class="panel" id="tabAccessPanel" style="display:none;margin-bottom:12px"></div>' + nl + '        <div class="um-layout">', 'Team markup');
// 4. Client History: cartridges column (last), edited in place
replaceOnce('const HISTORY_COL_WIDTHS=[220,124,170,130,140,96,124,200,150,170,230,230,110,120,124,170,260,120,90];', 'const HISTORY_COL_WIDTHS=[220,124,170,130,140,96,124,200,150,170,230,230,110,120,124,170,260,120,90,150];', 'col widths');
const hf = liveBy.get('historyFields'), hfNew = hf.replace('billed:historyBilled(r),rcKey:historyRechargeKey(r)', 'billed:historyBilled(r),rcKey:historyRechargeKey(r),cartridges:String(r.cartridges_received||"").trim()');
if (hf.split('billed:historyBilled(r),rcKey:historyRechargeKey(r)').length !== 2) { console.log('STOP: historyFields anchor'); process.exit(1); }
replaceOnce(hf, hfNew, 'historyFields');
const hv = liveBy.get('historyVisitHtml'); const rv = /(Shared drive<\/span>`:""\}<\/td>)(\\n)(\s*<\/tr>`\})/;   // the minifier writes a newline inside a template string as the two characters \ n
if (!rv.test(hv) || hv.split('Shared drive</span>').length !== 2) { console.log('STOP: historyVisitHtml anchor'); process.exit(1); }
replaceOnce(hv, hv.replace(rv, (m, a, n, c) => a + n + '    <td class="hs-wrap">${escapeHtml(f.cartridges)}</td>' + n + c), 'historyVisitHtml');
const ht = liveBy.get('historyTimelineHtml'); const rt = /(<th>Provider Form<\/th>)(\\n\s*<\/tr><\/thead><tbody>)/;
if (!rt.test(ht)) { console.log('STOP: historyTimelineHtml anchor'); process.exit(1); }
replaceOnce(ht, ht.replace(rt, (m, a, b) => a + '<th title="The cartridges Taylor logged at check-in">Cartridges In</th>' + b), 'historyTimelineHtml');
const ex = liveBy.get('exportClinicHistoryCsv');
if (ex.split('"Billed","Date billed"];').length !== 2 || ex.split('f.billed.date].map(cell)').length !== 2) { console.log('STOP: csv anchors'); process.exit(1); }
replaceOnce(ex, ex.replace('"Billed","Date billed"];', '"Billed","Date billed","Cartridges In"];').replace('f.billed.date].map(cell)', 'f.billed.date,f.cartridges].map(cell)'), 'exportClinicHistoryCsv');
fs.writeFileSync(__dirname + '/patched.html', out);
console.log('live sha   :', crypto.createHash('sha256').update(live).digest('hex'));
console.log('patched sha:', crypto.createHash('sha256').update(out).digest('hex'), '| size change:', out.length - live.length, 'chars');

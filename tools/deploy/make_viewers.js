// Production patch "view-only accounts" 2026-10-28: live bytes + ONLY the view-only work (migration 88, already applied).
// Swapped from the full build: loadUsersFromSupabase, showTechPin (each proven by stm_diff.js to differ from live only by the viewer lines).
// Added: vwSay, openViewersModal, renderViewersList, viewerCreate, viewerResetPassword, viewerToggle.
// Markup: one button on the Team screen and one modal (inserted before the admin-password modal so that one stays on top).
// Every edit must match exactly once or the script stops. No CSS changes.
const fs = require('fs'), crypto = require('crypto');
const { locateMainScript, topLevelStatements } = require('./build_generic');
const live = fs.readFileSync(__dirname + '/live_base.html', 'utf8'), full = fs.readFileSync(__dirname + '/full_build_assembled.html', 'utf8');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const Ll = locateMainScript(live), Fl = locateMainScript(full);
const Lscript = live.slice(Ll.start, Ll.end), Fscript = full.slice(Fl.start, Fl.end);
const Lst = topLevelStatements(Lscript), Fst = topLevelStatements(Fscript);
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const one = (list, n) => { const x = list.filter(s => nm(s.text) === n); if (x.length !== 1) stop('statement ' + n + ' count ' + x.length); return x[0].text; };
let script = Lscript;
const once = (o, w, label) => { if (script.split(o).length !== 2) stop(label + ' not found exactly once in live script'); script = script.replace(o, () => w); };
const NEW = ['vwSay', 'openViewersModal', 'renderViewersList', 'viewerCreate', 'viewerResetPassword', 'viewerToggle'];
for (const n of NEW) if (Lst.some(s => nm(s.text) === n)) stop(n + ' already in live');
once(one(Lst, 'showTechPin'), one(Fst, 'showTechPin'), 'swap showTechPin');
const newLoad = one(Fst, 'loadUsersFromSupabase');
once(one(Lst, 'loadUsersFromSupabase'), newLoad + NEW.map(n => one(Fst, n)).join(''), 'swap loadUsersFromSupabase + add the six new functions');
let out = live.slice(0, Ll.start) + script + live.slice(Ll.end);

// markup, on the live bytes
const rep1 = (h, o, w, label) => { if (h.split(o).length !== 2) stop(label + ' not found exactly once in the page markup'); return h.replace(o, () => w); };
const BTN = '<button class="tb-btn" onclick="toggleTabAccessPanel()">Tab access</button>';
out = rep1(out, BTN, BTN + '<button class="tb-btn" onclick="openViewersModal()">View-only access</button>', 'Team button');
const modalStart = (h) => { const i = h.indexOf('<div class="modal-bg" id="adminPinModal">'); if (i < 0 || h.indexOf('<div class="modal-bg" id="adminPinModal">', i + 1) >= 0) stop('adminPinModal anchor'); const c = h.lastIndexOf('<!--', i); if (c < 0 || i - c > 2500) stop('comment anchor'); return h.lastIndexOf('\r\n', c) + 2; };
const fs0 = full.indexOf('      <!-- View-only accounts for outside people'); if (fs0 < 0) stop('modal not found in the full build');
const block = full.slice(fs0, modalStart(full));
if (!block.includes('id="viewersModal"') || block.includes('adminPinModal')) stop('modal block is wrong');
const ms = modalStart(out); out = out.slice(0, ms) + block + out.slice(ms);

fs.writeFileSync(__dirname + '/patched.html', out);
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
console.log('live sha   :', sha(live));
console.log('patched sha:', sha(out), '| size change:', out.length - live.length, 'chars');
console.log('anything else leaked in?', ['unitEditPencil', 'saveUnitEdit', 'openWaitDelete', 'rtsReplacedModal', 'finalQcShippedVia'].filter(k => out.includes(k)));
console.log('CRLF kept:', !/[^\r]\n/.test(out.replace(/\n(?=[^]*$)/, '')) || 'check');

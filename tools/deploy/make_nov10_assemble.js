// Production patch 2026-11-10, step 4: assemble the main script statement by statement.
//   D = every top-level statement that CHANGED (or is NEW) between the last-shipped source (base, 4c3ec29) and the scoped source (current minus the edit features), both built like production.
//   Each statement in D is taken from the scoped build and put into the LIVE script (replacing the live statement of the same name, or inserted after the statement that precedes it in the new build).
//   Statements nobody touched since the base stay exactly as live has them (so older held-back work stays out).
//   HTML and CSS come from the file merge (patched_pre.html).
// Special cases listed in SKIP / HAND below. Output: patched_assembled.html + assemble_report.txt. node make_nov10_assemble.js
const fs = require('fs'), path = require('path'); const D = __dirname;
const { locateMainScript, topLevelStatements } = require('./build_generic'); const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const rd = (f) => fs.readFileSync(path.join(D, f), 'utf8');
const live = rd('live_now.html'), base = rd('base_built.html'), neu = rd('theirs_built.html'), htmlSrc = rd('patched_pre.html');
const stm = (h) => { const l = locateMainScript(h); return { l, list: topLevelStatements(h.slice(l.start, l.end)) }; };
const L = stm(live), B = stm(base), T = stm(neu);
const key = (s, i, all) => nm(s.text) || ('@' + s.text);       // named by name, anonymous by their own text
const idx = (S) => { const m = new Map(); S.list.forEach((s, i) => { const k = key(s); if (!m.has(k)) m.set(k, { i, text: s.text }); }); return m; };
const Lm = idx(L), Bm = idx(B), Tm = idx(T);
// ---- what to leave out / do by hand
const SKIP = new Set(['exportKeptReplacedLabels']);                 // the older "kept replaced" export labels: not signed off, stays out of the accounting export
const HAND = new Set(['accountingRowFields']);                      // live keeps its own; the intended edits are applied below
// Older staged features that the changed statements reach into. They are brought in whole so nothing calls a function that is not there (listed for Tobiloba in the summary).
const FORCE = ['putBackByMap', 'putBackByText', 'trtLastServicingRecord', 'trtLastServicingTech', 'showTrtLastWork', 'scrappedRows', 'trtStockSubTab', 'moveFeedShowAll', 'toggleMoveFeedAll', 'creditHoldAdHocPending', 'openCreditHoldAdHocConfirm', 'creditHoldAdHocContinue', 'creditHoldAdHocCancel', 'rtsHistLinkCell'];
// ---- D
const changed = [], added = [], removed = [];
Tm.forEach((v, k) => { if (SKIP.has(k) || HAND.has(k)) return; if (!Bm.has(k)) added.push(k); else if (Bm.get(k).text !== v.text) changed.push(k); });
Bm.forEach((v, k) => { if (!Tm.has(k)) removed.push(k); });
FORCE.forEach(k => { if (!Tm.has(k)) stop('forced statement missing from the new build: ' + k); if (!Lm.has(k) && !added.includes(k)) added.push(k); });
const report = ['changed since base: ' + changed.length, 'new since base: ' + added.length, 'removed since base: ' + removed.length, '', 'CHANGED: ' + changed.join(', '), '', 'NEW: ' + added.join(', '), '', 'REMOVED: ' + removed.join(' | ').slice(0, 400)];
// ---- build the new live script
const liveInner = live.slice(L.l.start, L.l.end);
const replacement = new Map();   // live statement index -> new text
changed.forEach(k => { if (Lm.has(k)) replacement.set(Lm.get(k).i, Tm.get(k).text); else added.push(k); });  // changed in source but absent on live: bring it in as new
const toInsert = added.filter((k, i, a) => a.indexOf(k) === i && !Lm.has(k));
const insertAfter = new Map();   // live statement index -> [texts]
const placed = new Set([...Lm.keys()]);
const order = T.list.map(s => key(s));
const pendingByPos = new Map();
order.forEach((k, ti) => { if (!toInsert.includes(k)) return; let p = ti - 1; while (p >= 0 && !placed.has(order[p])) p--; const anchorKey = p >= 0 ? order[p] : null; const li = anchorKey && Lm.has(anchorKey) ? Lm.get(anchorKey).i : (anchorKey && pendingByPos.has(anchorKey) ? pendingByPos.get(anchorKey) : -1); pendingByPos.set(k, li); placed.add(k); if (!insertAfter.has(li)) insertAfter.set(li, []); insertAfter.get(li).push(Tm.get(k).text); });
// removed on the source side: drop from live only when live still holds the base text (unchanged since the base)
const dropIdx = new Set(); removed.forEach(k => { if (Lm.has(k) && Bm.has(k) && Lm.get(k).text === Bm.get(k).text) dropIdx.add(Lm.get(k).i); });
let out = '', pos = 0;
L.list.forEach((s, i) => {
  out += liveInner.slice(pos, s.start); pos = s.end;
  if (dropIdx.has(i)) { /* removed */ } else out += replacement.has(i) ? replacement.get(i) : s.text;
  if (insertAfter.has(i)) out += insertAfter.get(i).join('');
});
out += liveInner.slice(pos);
if (insertAfter.has(-1)) out = insertAfter.get(-1).join('') + out;
// ---- edit features out (the Edit unit details panel and the Waiting delete button are not shipped): take their buttons out of the rows that call them
const once = (s, a, b, label) => { const n = s.split(a).length - 1; if (n !== 1) stop(label + ' matched ' + n + ' times'); return s.replace(a, () => b); };
out = once(out, '${canEditUnitDetails()&&!isIntakeDesk()?unitEditPencil(r.request_id):""}', '', 'Ready Queue pencil');
out = once(out, '</button>${unitEditPencil(r.request_id)}<button class="grab-btn"', '</button><button class="grab-btn"', 'TRT Stock row pencil');
{ const BT = String.fromCharCode(96), DL = '$' + '{', Q = "'";
  const grab = BT + '<button class="grab-btn" onclick="event.stopPropagation();grabOrder(' + Q + DL + 'r.request_id}' + Q + ')">Grab →</button>' + BT;
  const edit = BT + '<button class="grab-btn" title="Edit this unit, or move it where it belongs" onclick="event.stopPropagation();openUnitEdit(' + Q + DL + 'r.request_id}' + Q + ')">Edit →</button>' + BT;
  out = once(out, DL + 'isIntakeDesk()?' + edit + ':' + grab + '}', '<button class="grab-btn" onclick="event.stopPropagation();grabOrder(' + Q + DL + 'r.request_id}' + Q + ')">Grab →</button>', 'Ready Queue edit-or-grab button'); }
out = once(out, '${unitEditPencil(r.request_id)}${waitDeleteButton(r.request_id)}', '', 'Waiting row pencil and delete');
// ---- accounting export (accountingRowFields, done by hand): every TRT Stock line says N/A for shipping and requested priority (Isaac 2026-11-09). Nothing else in the export changes.
{ const A = 'shipping_type:r.priority||"",requested_priority:r.requested_priority||"",tracking:';
  const COND = 'r.billing_type==="TRT_STOCK_SERVICE"||clinicIsTrtStock(r.clinic)||r.status==="TRT Stock"?"N/A":';
  out = once(out, A, 'shipping_type:' + COND + 'r.priority||"",requested_priority:' + COND + 'r.requested_priority||"",tracking:', 'export N/A shipping'); }
// ---- assemble the file: HTML/CSS from the file merge, script from here
const Hs = locateMainScript(htmlSrc);
let htmlPart = htmlSrc;
{ // the Credit Hold confirmation dialog that Quick Update opens (markup taken from the new build)
  const ni = neu.indexOf('<div class="modal-bg" id="creditHoldAdHocModal">'); const nj = neu.indexOf('<div class="modal-bg" id="noProviderFormModal">'); if (ni < 0 || nj < ni) stop('credit hold dialog markup not found in the new build');
  const block = neu.slice(ni, nj); const at = htmlPart.indexOf('<div class="modal-bg" id="noProviderFormModal">'); if (at < 0 || htmlPart.indexOf('id="creditHoldAdHocModal"') >= 0) stop('credit hold dialog anchor problem');
  htmlPart = htmlPart.slice(0, at) + block + htmlPart.slice(at);
}
{ // LAYOUT POLISH OUT (Billing Log, Held Units, history filters, buttons, Voids headings...): cosmetic work from the earlier staging sessions, not part of this update. Only the CSS this update needs is kept.
  const hs = locateMainScript(htmlPart); const liveHs = locateMainScript(live);
  const liveLines = new Set(live.slice(0, liveHs.start).split('\n')); const KEEP = /^\.ann-body \{|^\.hf-btn\.hf-colored/;
  let removedCss = 0; const kept = htmlPart.slice(0, hs.start).split('\n').filter(l => { if (liveLines.has(l)) return true; const t = l.trim(); if (!t || t.includes('<') || t.startsWith('<!--')) return true; if (KEEP.test(t)) return true; removedCss++; return false; });
  let head = kept.join('\n');
  const void1 = '        <div class="void-rules" style="display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-bottom:20px">';
  const void0 = '        <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-bottom:20px;padding-bottom:20px;border-bottom:1px solid var(--border)">';
  head = once(head, void1, void0, 'Voids rules block'); head = once(head, '<div class="section-hd" style="margin-bottom:12px">\r\n              <span class="section-title">Voided Records</span>', '<div class="section-hd">\r\n              <span class="section-title">Voided Records</span>', 'Voids heading');
  head = once(head, '            <div style="flex-basis:100%;height:0" aria-hidden="true"></div>\r\n', '', 'Billing Log row break');
  // the old "Clinic Replaced TRT Stock" tab is gone (its list is now inside Return to Stock, as Isaac asked); the hidden tab button would point at a panel that no longer exists
  head = once(head, '          <div class="stab" id="stabReplacedStock" style="display:none" onclick="setSub(this,\'sub-replacedstock\')">Awaiting Original Return</div>\r\n', '', 'dead Awaiting Original Return tab button');
  console.log('layout polish CSS rules left out:', removedCss);
  htmlPart = head + htmlPart.slice(hs.start);
}
const Hs2 = locateMainScript(htmlPart);
let html = htmlPart.slice(0, Hs2.start) + out + htmlPart.slice(Hs2.end);
fs.writeFileSync(path.join(D, 'patched_assembled.html'), html);
report.push('', 'replaced ' + replacement.size + ' live statements, inserted ' + toInsert.length + ' new, dropped ' + dropIdx.size);
fs.writeFileSync(path.join(D, 'assemble_report.txt'), report.join('\n'));
console.log(report.slice(0, 3).join(' | ')); console.log('replaced', replacement.size, '| inserted', toInsert.length, '| dropped', dropIdx.size); console.log('patched_assembled.html written', html.length);

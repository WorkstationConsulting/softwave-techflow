// Production patch 2026-11-17b: the functional package that goes with the visual one (the changes from Isaac's calls and messages, nothing that changes how billing works).
//   Important List: reason first, apps-here list only for "replacing app here", assign to a tech (which grabs a Ready Queue unit), edit shipping priority, light red card, green block in Final QC, details on click, Move to Important buttons.
//   Awaiting Original Return: every replacement for an app not here is listed from today, Taylor's check-in matches it, the clinic serial can be typed on the line.
//   Recharge sheet wording rules; KPI tiles follow Day / Week / Month; clinic shown on Audit Log lines; every accounting export is written to the Audit Log (the file itself is unchanged);
//   the record summary and billing line preview before a job is sent on; duties (who gets the export reminder, who owns complaint tickets) with a fallback until migration 97 is run.
// Method: statements are changed by choosing hunks (hunk_patch.js); every hunk that is left out is printed. Nothing is swapped whole. Output: patched.html (built on top of BASE, default live_now.html)
const fs = require('fs'), path = require('path'), crypto = require('crypto'), terser = require('terser'), acorn = require('acorn');
const { locateMainScript, topLevelStatements } = require('./build_generic'); const { patch } = require('./hunk_patch');
const D = __dirname, ROOT = path.resolve(D, '../..');
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const once = (s, a, b, label) => { const c = s.split(a).length - 1; if (c !== 1) stop(label + ' matched ' + c); return s.replace(a, () => b); };
(async () => {
  const baseFile = process.env.BASE || 'live_now.html';
  const base = fs.readFileSync(path.join(D, baseFile), 'utf8');
  const srcRaw = fs.readFileSync(path.join(ROOT, 'apps/techflow/src/index.html'), 'utf8'), src = srcRaw.replace(/\r\n/g, '\n');
  const min = (await terser.minify(locateMainScript(src).inner, { compress: false, mangle: false, format: { comments: false } })).code;
  const C = new Map(); topLevelStatements(min).forEach(s => { const n = nm(s.text); if (n && !C.has(n)) C.set(n, s.text); });
  const lm = locateMainScript(base); const LS = topLevelStatements(lm.inner); const Lm = new Map(); LS.forEach((s, i) => { const n = nm(s.text); if (n && !Lm.has(n)) Lm.set(n, { i, text: s.text }); });
  const FORBIDDEN = /confirmSerialType|tagTechNote|inlineNoteValue|cartsSendOn|finalQcShippedVia|historyCols|waitDeleteButton|openWaitDelete|updateWatch|isStagingHost|STAGING_TAG|installStagingTrace|isIntakeDesk\(\)\?`<button/;
  const ALL = () => true;
  const RULES = {
    openPriority: ALL, submitPriority: ALL, renderImportantSpreadsheetBody: ALL, renderAuditLog: ALL, exportAccountingSheet: ALL, generateMtsPdf: ALL, openRtsReplacedAsk: ALL, renderReplacedStockTab: ALL,
    lookupSuggestions: ALL, lkSuggestPick: ALL, lkSuggestUpdate: ALL, demoApi: ALL, renderLiveRoom: ALL, startSession: ALL,
    renderFinalQcList: (h) => /finalQcBoardFirst|onBoardRow/.test(h.add.join('')),
    saveInlineUpdate: (h) => /confirmCompletionPreview/.test(h.add.join('')),
    saveQuickUpdate: (h) => /confirmCompletionPreview|canDoReturnToStock/.test(h.add.join('')),
    renderActiveJobs: (h) => /importantRefresh|flag-s/.test(h.add.join(''))
  };
  const ADD = ['DUTY_FALLBACK_NAMES', 'loadUserDuties', 'hasDuty', 'sessionHasDuty', 'dutyHolders',
    'IMPORTANT_REASONS', 'IMPORTANT_NOT_HERE', 'importantLoadedAt', 'canAddToBoard', 'canAssignOnBoard', 'loadImportantItems', 'boardHasSn', 'importantUnitNow', 'importantItemsFor', 'importantRowHtml', 'importantShowDetails', 'importantSectionHtml', 'renderImportantSection', 'importantRefresh', 'importantAdminHtml', 'saveImportantPriority', 'assignImportantAlert', 'finalQcBoardFirst', 'priorityUnitSuggestions', 'prReasonChanged', 'prClinicApply', 'boardMoveButton', 'moveToImportant',
    'WAITING_ORIGINAL_FROM', 'waitingOriginalRows', 'waitingOriginalFor', 'saveWaitingOriginalSerial', 'auditClinicFor', 'completionDraft', 'completionPreviewHtml', 'confirmCompletionPreview'];
  ADD.forEach(n => { if (!C.has(n)) stop('missing in source: ' + n); if (Lm.has(n)) stop('already on the base: ' + n); if (FORBIDDEN.test(C.get(n))) stop(n + ' mentions something that must not ship'); });
  const newText = new Map(); const report = [];
  for (const [n, rule] of Object.entries(RULES)) {
    if (!Lm.has(n) || !C.has(n)) stop('statement missing ' + n);
    const r = patch(Lm.get(n).text, C.get(n), (h) => rule(h));
    if (r.taken.some(t => FORBIDDEN.test(t.add))) stop(n + ': a chosen change mentions something that must not ship: ' + r.taken.filter(t => FORBIDDEN.test(t.add)).map(t => t.add.slice(0, 100)).join(' | '));
    newText.set(n, r.text); report.push([n, r.taken.length, r.left]);
  }
  console.log('--- hunks taken / left out per statement ---');
  report.forEach(([n, t, l]) => { console.log(n.padEnd(32), 'taken', t, '| left out', l.length); l.forEach(x => console.log('      left out #' + x.k + ' live: ' + x.del.slice(0, 110).replace(/\n/g, ' ') + ' || new: ' + x.add.slice(0, 110).replace(/\n/g, ' '))); });
  // the Edit link on a saved row belongs to an older staging item (editReplacedSerial); it does not travel with this package
  const EDIT_LINK = String.raw`escapeHtml(r.received_serial)+' <a href="#" data-rid="'+escapeHtml(String(r.id))+'" style="font-size:11px" onclick="editReplacedSerial(&quot;'+jsAttr(String(r.id))+'&quot;);return false">Edit</a>'`;
  newText.set('renderReplacedStockTab', once(newText.get('renderReplacedStockTab'), EDIT_LINK, 'escapeHtml(r.received_serial)', 'Edit link in the Awaiting list'));
  // custom edits that must not drag staging-only buttons along
  let rq = Lm.get('renderReadyQueueBody').text;
  rq = once(rq, '${canEditUnitDetails()?unitEditPencil(r.request_id):""}<button class="grab-btn" onclick="event.stopPropagation();grabOrder(', '${boardMoveButton(r.request_id)}${canEditUnitDetails()?unitEditPencil(r.request_id):""}<button class="grab-btn" onclick="event.stopPropagation();grabOrder(', 'Ready Queue row');
  newText.set('renderReadyQueueBody', rq);
  let ow = Lm.get('renderOtherWaitingReplacements').text;
  ow = once(ow, 'flex-direction:column;gap:6px;align-items:flex-end">\\n          <button type="button" class="tb-btn" onclick="pickUpWaitingReplacement(', 'flex-wrap:wrap;gap:8px;align-items:center;justify-content:flex-end;flex-shrink:0;max-width:none">\\n          <button type="button" class="tb-btn dark" onclick="pickUpWaitingReplacement(', 'other waiting container');
  ow = once(ow, '${canMoveWaitingToReadyQueue()?`<button type="button" class="tb-btn" style="color:var(--danger);border-color:var(--danger)"', '${boardMoveButton(r.request_id)}${unitEditPencil(r.request_id)}\\n          ${canMoveWaitingToReadyQueue()?`<button type="button" class="tb-btn" style="background:transparent;color:var(--danger);border-color:color-mix(in srgb,var(--danger) 40%,transparent)"', 'other waiting buttons');
  newText.set('renderOtherWaitingReplacements', ow);
  let wr = Lm.get('renderWaitingReplacement').text;
  wr = once(wr, 'flex-direction:column;gap:6px;align-items:flex-end"><button type="button" class="tb-btn" onclick="resumeWaitingReplacement(', 'flex-wrap:wrap;gap:8px;align-items:center;justify-content:flex-end;flex-shrink:0;max-width:none"><button type="button" class="tb-btn" onclick="resumeWaitingReplacement(', 'waiting container');
  wr = once(wr, 'gap:6px"></div></div>\\n      </div>\\n    </div>`).join("")}', 'gap:6px">${boardMoveButton(r.request_id)}${unitEditPencil(r.request_id)}</div></div>\\n      </div>\\n    </div>`).join("")}', 'waiting pencil');
  newText.set('renderWaitingReplacement', wr);
  // assemble the script
  const at = Lm.get('renderActiveJobs').i; let out = '', pos = 0;
  LS.forEach((s, i) => { out += lm.inner.slice(pos, s.start); pos = s.end; const n = nm(s.text); if (i === at) out += ADD.map(a => C.get(a)).join('\n');
    out += (n && newText.has(n) && Lm.get(n).i === i) ? newText.get(n) : s.text; }); out += lm.inner.slice(pos);
  try { acorn.parse(out, { ecmaVersion: 'latest', allowReturnOutsideFunction: true }); } catch (e) { stop('the new script does not parse: ' + e.message); }
  // every function the new text calls must exist
  const names = new Set(); topLevelStatements(out).forEach(s => { const n = nm(s.text); if (n) names.add(n); });
  const newCode = ADD.map(a => C.get(a)).join('\n') + '\n' + report.map(([n]) => n).join('\n') ; // (only the added statements are scanned for unknown calls; chosen hunks are scanned below)
  const scanText = ADD.map(a => C.get(a)).join('\n') + [...newText.entries()].map(([n, t]) => t).join('\n');
  const ignore = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'async', 'await', 'return', 'typeof', 'forEach', 'find', 'filter', 'map', 'trim', 'test', 'toUpperCase', 'toLowerCase', 'toString', 'add', 'remove', 'maybeSingle', 'select', 'from', 'update', 'upsert', 'insert', 'delete', 'eq', 'is', 'in', 'order', 'limit', 'single', 'getElementById', 'querySelector', 'querySelectorAll', 'then', 'join', 'push', 'includes', 'slice', 'indexOf', 'some', 'every', 'replace', 'sort', 'concat', 'startsWith', 'localeCompare', 'toFixed', 'reduce', 'keys', 'values', 'entries', 'has', 'get', 'set', 'clear', 'appendChild', 'createElement', 'addEventListener', 'removeEventListener', 'contains', 'toggle', 'setAttribute', 'getBoundingClientRect', 'focus', 'click', 'preventDefault', 'stopPropagation', 'resolve', 'reject', 'parse', 'stringify', 'floor', 'round', 'max', 'min', 'abs', 'now', 'toISOString', 'toLocaleString', 'toLocaleDateString', 'assign', 'isArray', 'from', 'match', 'matchAll', 'split', 'test', 'exec', 'Number', 'String', 'Boolean', 'Set', 'Map', 'Date', 'Promise', 'Array', 'Object', 'setTimeout', 'clearTimeout', 'setInterval', 'confirm', 'alert', 'encodeURIComponent', 'decodeURIComponent', 'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'closest', 'remove', 'reverse', 'padStart', 'padEnd', 'repeat', 'substring', 'substr', 'charAt', 'at', 'flat', 'flatMap', 'findIndex', 'lastIndexOf', 'fill', 'is', 'cb', 'res', 'rej', 'e', 'fn', 'sync', 'btn']);
  const unknown = new Set(); for (const m of scanText.matchAll(/\b([A-Za-z_$][\w$]*)\(/g)) { const k = m[1]; if (!ignore.has(k) && !names.has(k) && !/^(a|b|c|d|e|f|g|h|i|j|k|l|o|p|q|r|s|t|u|v|w|x|y|z)$/.test(k)) unknown.add(k); }
  const declared = (k) => new RegExp(String.raw`(function\*?\s+` + k + String.raw`\b|(?:const|let|var)\s+` + k + String.raw`\b|[,(]\s*` + k + String.raw`\s*[,)=]|\b` + k + String.raw`\s*=>|\b` + k + String.raw`\s*=[^=])`).test(out);
  const reallyUnknown = [...unknown].filter(k => !declared(k) && !/^(var|row|rgba|head|done|Blob|createObjectURL|revokeObjectURL|open|print|hit|sub|counted|all|gte|lt|pick|ICONS|Sentry|Chart|XLSX|PDFLib|supabase|sb|APP)$/.test(k) && !/^(get|set)(UTC)?[A-Z]/.test(k));
  console.log('calls to names that are not declared anywhere in the result (review): ' + reallyUnknown.join(', '));
  if (reallyUnknown.length) console.log('   ^ check each of these exists on the page (as a method or a global) before shipping');
  let html = base.slice(0, lm.start) + out + base.slice(lm.end);
  // ---- markup: from the source, as they read now
  const lineOf = (re, label) => { const m = re.exec(srcRaw); if (!m) stop('source markup not found: ' + label); return m[0]; };
  const reasonBlock = lineOf(/      <div class="fg"><label class="fl">Reason \*<\/label><select class="fi" id="prReasonType"[^\r\n]*<\/div>\r\n/, 'reason block');
  const clinicNew = lineOf(/      <div class="fg"><label class="fl">Clinic \/ SWID<\/label><input class="fi" id="prClinic"[^\r\n]*<\/div>\r\n/, 'clinic line');
  const noteNew = lineOf(/      <div class="fg"><label class="fl">Note \(optional\)<\/label><textarea class="note-area" id="prReason"[^\r\n]*<\/div>\r\n/, 'note line');
  const clinicOld = '      <div class="fg"><label class="fl">Clinic / SWID</label><input class="fi" id="prClinic" placeholder="Type clinic name or SWID..."></div>\r\n';
  const noteOld = '      <div class="fg"><label class="fl">Reason</label><textarea class="note-area" id="prReason" placeholder="What did they need? Any context..."></textarea></div>\r\n';
  html = once(html, clinicOld, reasonBlock + '      <div id="prRest" style="display:none">\r\n' + clinicNew, 'Flag Priority clinic line');
  html = once(html, noteOld, noteNew + '      </div>\r\n', 'Flag Priority reason line');
  html = once(html, '<button class="tb-btn dark" onclick="openPriority()">+ Flag Priority</button>', '<button class="tb-btn dark" id="csAddBtn" onclick="openPriority()">+ Flag Priority</button>', 'add button id');
  html = once(html, '          <div id="activeJobs"></div>\r\n', '          <div id="activeJobs"></div>\r\n          <div id="importantSection"></div>\r\n', 'important section');
  const hint = lineOf(/      <div id="rtsReplHint"[^\r\n]*<\/div>\r\n/, 'rtsReplHint');
  html = once(html, '      <label style="display:flex;gap:8px;align-items:center;margin-bottom:6px"><input type="radio" name="rtsRepl" id="rtsReplYes"', hint + '      <label style="display:flex;gap:8px;align-items:center;margin-bottom:6px"><input type="radio" name="rtsRepl" id="rtsReplYes"', 'RTS hint');
  fs.writeFileSync(path.join(D, 'patched.html'), html);
  console.log('added statements', ADD.length, '| statements changed by hunks', report.length, '| custom edits 4 | markup edits 6');
  console.log('patched', crypto.createHash('sha256').update(html).digest('hex'), 'bytes added', Buffer.byteLength(html) - Buffer.byteLength(base));
})();

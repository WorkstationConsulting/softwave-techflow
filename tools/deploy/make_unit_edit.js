// Production patch 2026-11-16a: the unit edit pencil on Ready Queue and TRT Stock rows (Isaac 2026-10-20), with the edit panel.
// Added: the panel markup, canEditUnitDetails, unitEditPencil, unitEditOrig, openUnitEdit, moveUnitFromPanel, saveUnitEdit (all new on live, text from the current source).
// Changed with exact-once edits: the Ready Queue row and the TRT Stock row each get the pencil beside Grab. Nothing else on live is touched.
// Not shipped on purpose: Taylor's "Edit replaces Grab", the Backlog pencil and the Waiting on Replacements delete choice.
// Safety: every edit must match exactly once; every added name must be absent from live. Output: patched.html
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { locateMainScript, topLevelStatements } = require('./build_generic');
const D = __dirname, ROOT = path.resolve(D, '../..');
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const mini = async (code) => { const r = await require('terser').minify(code, { compress: false, mangle: false, format: { comments: false } }); if (r.error) throw r.error; return r.code; };
(async () => {
  const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
  const srcRaw = fs.readFileSync(path.join(ROOT, 'apps/techflow/src/index.html'), 'utf8');
  const src = srcRaw.replace(/\r\n/g, '\n');
  const S = new Map(); topLevelStatements(await mini(locateMainScript(src).inner)).forEach(s => { const n = nm(s.text); if (n && !S.has(n)) S.set(n, s.text); });
  const lm = locateMainScript(live); const LS = topLevelStatements(lm.inner); const Lm = new Map(); LS.forEach((s, i) => { const n = nm(s.text); if (n && !Lm.has(n)) Lm.set(n, { i, text: s.text }); });
  const ADD = ['canEditUnitDetails', 'unitEditPencil', 'unitEditOrig', 'openUnitEdit', 'moveUnitFromPanel', 'saveUnitEdit'];
  ADD.forEach(n => { if (!S.has(n)) stop(n + ' missing from the source'); if (Lm.has(n)) stop(n + ' is already on live'); });
  for (const dep of ['isIntakeDesk', 'canTriageReadyQueue', 'sortTriageRow', 'advanceStockCondition', 'refreshServiceData', 'refreshCustomersData', 'appSnLooksValid', 'logAudit', 'exportCellText', 'friendlyError', 'closeModal', 'toast']) if (!Lm.has(dep) && !['toast', 'closeModal'].includes(dep)) stop('dependency missing on live: ' + dep);
  const at = Lm.get('isIntakeDesk').i; let out = '', pos = 0;
  LS.forEach((s, i) => { out += lm.inner.slice(pos, s.start); pos = s.end; if (i === at) out += ADD.map(a => S.get(a)).join('\n'); out += s.text; }); out += lm.inner.slice(pos);
  const once = (s, a, b, label) => { const c = s.split(a).length - 1; if (c !== 1) stop(label + ' matched ' + c); return s.replace(a, () => b); };
  // Ready Queue row: the pencil beside Grab (a plain person with no edit right sees no pencil)
  out = once(out, '<div style="display:flex;gap:6px;align-items:center" onclick="event.stopPropagation()"><button class="grab-btn" onclick="event.stopPropagation();grabOrder(\'${r.request_id}\')">Grab →</button></div>',
    '<div style="display:flex;gap:6px;align-items:center" onclick="event.stopPropagation()">${canEditUnitDetails()?unitEditPencil(r.request_id):""}<button class="grab-btn" onclick="event.stopPropagation();grabOrder(\'${r.request_id}\')">Grab →</button></div>', 'Ready Queue row');
  // TRT Stock row: the pencil beside Grab
  out = once(out, '<button class="grab-btn" onclick="event.stopPropagation();grabFromStock(\'${r.request_id}\')">Grab →</button></div>\\n    </div>`;const condOf', '${unitEditPencil(r.request_id)}<button class="grab-btn" onclick="event.stopPropagation();grabFromStock(\'${r.request_id}\')">Grab →</button></div>\\n    </div>`;const condOf', 'TRT Stock row');
  let html = live.slice(0, lm.start) + out + live.slice(lm.end);
  // the panel markup, taken from the source, placed before the FAQ dialog
  const ms = srcRaw.indexOf('      <div class="modal-bg" id="unitEditModal">'); const me = srcRaw.indexOf('\r\n      </div>\r\n', srcRaw.indexOf('id="ueSaveBtn"', ms)); if (ms < 0 || me < 0) stop('panel markup not found in the source');
  const modal = srcRaw.slice(ms, me + '\r\n      </div>\r\n'.length) + '\r\n';
  const anchor = '<div class="modal-bg" id="faqModal">';
  if (html.split(anchor).length !== 2) stop('faq anchor matched ' + (html.split(anchor).length - 1));
  const ai = html.indexOf(anchor); const lineStart = html.lastIndexOf('\n', ai) + 1;
  html = html.slice(0, lineStart) + modal + html.slice(lineStart);
  fs.writeFileSync(path.join(D, 'patched.html'), html);
  console.log('added', ADD.join(', ')); console.log('patched', crypto.createHash('sha256').update(html).digest('hex'), 'bytes added', Buffer.byteLength(html) - Buffer.byteLength(live));
})();

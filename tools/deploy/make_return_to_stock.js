// Production patch "Return to Stock bundle" 2026-11-02 (option B: Isaac's Return to Stock flow, NOT the speed fixes, scrap, bell filter, part filter or design polish).
// Method: live bytes stay byte-identical except for the statements and markup named below.
//   - statements that exist on live and were changed this session: three-way merged (live, staging-before-this-session, current) so older staging-only features do not ride along;
//   - statements that are new or not on live: taken from the current work;
//   - three tiny edits on live statements where staging uses the newer intake-desk role but live still decides by name (startSession, setSub, renderAdmin);
//   - markup: three-way merged on the page with the script blanked out, minus the excluded features' markup.
// Every step either succeeds exactly or stops; nothing is guessed. Run: node make_return_to_stock.js   (needs rts/ from rts_merge_prep.js, and live_now.html)
const fs = require('fs'), cp = require('child_process'), path = require('path'), crypto = require('crypto'), os = require('os');
const terser = require('terser'), acorn = require('acorn');
const { locateMainScript, topLevelStatements } = require('./build_generic');
const D = __dirname, R = path.join(D, 'rts');
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const mini = async (code) => { const r = await terser.minify(code, { compress: false, mangle: false, format: { comments: false } }); if (r.error) throw r.error; return r.code; };
const scriptRange = (h) => { const re = /<script>([\s\S]*?)<\/script>/g; let m, best = null; while ((m = re.exec(h))) if (!best || m[1].length > best.inner.length) best = { start: m.index + 8, inner: m[1] }; return { start: best.start, end: best.start + best.inner.length, inner: best.inner }; };

const MERGE3 = ['mapServiceRow', 'demoApi', 'serialLifetimeHtml', 'outcomeOptionsHtml', 'submitCheckIn', 'submitCheckInMyWork', 'renderBillingTable', 'accountingRowFields'];
// not on live: the "already replaced?" prompt, its list, and the state they need (older staging work the flow is built on)
const TAKE_THEIRS = ['isIntakeDesk', 'rtsReplacedAnswered', 'rtsReplacedCancel', 'openRtsReplacedAsk', 'rtsReplacedContinue', 'logClinicReplacedStock', 'replacedStockRows', 'renderReplacedStockTab'];
const ADD_NEW = ['billingHoldProbe', 'billingHoldReady', 'rtsCameFrom', 'rtsWaitingRows', 'rtsReplText', 'rtsInlineDismissed', 'rtsHeldInfo', 'renderRtsInline', 'rtsInlineSetDate', 'rtsInlineToggleHidden', 'rtsInlineLater', 'openRtsBillBox', 'renderRtsHistory', 'renderRtsBillTab', 'rtsLinkValue', 'rtsShockValue', 'rtsReportedValue', 'rtsSaveLink', 'rtsBill', 'rtsCheckInOrigin', 'serialMoveHistHtml', 'loadMovementHistory'];
const EXTRA = (process.env.EXTRA_TAKE || '').split(',').filter(Boolean);   // dependencies found by the undefined-name check, taken from the current work
const get = (f) => { const h = fs.readFileSync(path.join(R, f), 'utf8'); const r = scriptRange(h); return { doc: h, r, stm: topLevelStatements(r.inner) }; };
const mergeText = (ours, base, theirs) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm3-')); const f = (n, t) => { const p = path.join(dir, n); fs.writeFileSync(p, t + '\n'); return p; };
  const r = cp.spawnSync('git', ['merge-file', '-p', f('ours', ours), f('base', base), f('theirs', theirs)], { encoding: 'utf8', maxBuffer: 1 << 28 });
  // A conflict where live's side is EMPTY is a pure insertion of this session's lines at a spot where staging had older lines that live lacks: take the insertion. Any other kind of conflict stays and stops the build.
  const lines = r.stdout.replace(/\n$/, '').split('\n'), outLines = []; let i = 0, left = 0, auto = 0;
  while (i < lines.length) {
    if (lines[i].startsWith('<<<<<<<')) {
      let mid = -1, end = -1, j = i + 1;
      while (j < lines.length) { if (lines[j].startsWith('=======') && mid < 0) mid = j; if (lines[j].startsWith('>>>>>>>')) { end = j; break; } j++; }
      const oursSide = lines.slice(i + 1, mid), theirsSide = lines.slice(mid + 1, end);
      if (oursSide.join('').trim() === '') { outLines.push(...theirsSide); auto++; } else { outLines.push(...lines.slice(i, end + 1)); left++; }
      i = end + 1;
    } else { outLines.push(lines[i]); i++; }
  }
  return { text: outLines.join('\n'), conflicts: left, auto };
};

(async () => {
  const L = get('live.pretty.html'), B = get('base.pretty.html'), T = get('theirs.pretty.html');
  const liveMinScript = fs.readFileSync(path.join(R, 'live.script.min.js'), 'utf8');
  const LM = topLevelStatements(liveMinScript);
  if (LM.length !== L.stm.length) stop('statement counts differ between the live script and its readable copy');
  const idx = (stm) => { const m = new Map(); stm.forEach((s, i) => { const n = nm(s.text); if (n && !m.has(n)) m.set(n, i); }); return m; };
  const Li = idx(L.stm), Bi = idx(B.stm), Ti = idx(T.stm);

  // ---------- script: build the new statement texts (readable form) ----------
  const changed = new Map();   // live index -> new readable text
  const report = [];
  for (const n of MERGE3) {
    if (!Li.has(n) || !Bi.has(n) || !Ti.has(n)) stop(n + ' is missing from live, the base or the current work');
    const lt = L.stm[Li.get(n)].text, bt = B.stm[Bi.get(n)].text, tt = T.stm[Ti.get(n)].text;
    const m = mergeText(lt, bt, tt);
    if (m.conflicts) { fs.writeFileSync(path.join(R, 'CONFLICT_' + n + '.txt'), m.text); stop('three-way merge of ' + n + ' has ' + m.conflicts + ' conflict(s); see rts/CONFLICT_' + n + '.txt'); }
    if (m.text !== lt) { changed.set(Li.get(n), m.text); report.push('merged  ' + n + (m.auto ? ' (' + m.auto + ' insertion(s) taken where live had nothing)' : '')); } else report.push('no change after merge: ' + n);
  }
  // three small edits on live statements (live decides by name, staging by the intake-desk role; live has no hooks for the new tabs)
  const edit = (n, fn) => { const i = Li.get(n); if (i === undefined) stop(n + ' not on live'); const cur = changed.has(i) ? changed.get(i) : L.stm[i].text; const out = fn(cur); if (out === cur) stop('edit of ' + n + ' changed nothing'); changed.set(i, out); report.push('edited  ' + n); };
  const once = (txt, a, b, label) => { if (txt.split(a).length !== 2) stop(label + ': anchor not found exactly once'); return txt.replace(a, () => b); };
  // Taylor's tabs follow the Team Management checkbox (the intake-desk role, users.can_triage_ready_queue) instead of her name; she is the only person with it ticked, so nobody's tabs change. Taken from the current work, minus the Scrapped tab lines.
  { const i = Li.get('startSession'); const out = T.stm[Ti.get('startSession')].text.replace(/\n[ \t]*const stabScrappedEl = document\.getElementById\("stabScrapped"\);\n[ \t]*if \(stabScrappedEl\)[^\n]*/, ''); if (/Scrapped/.test(out) || !/isIntakeDesk/.test(out) || !/stabRtsBill/.test(out)) stop('startSession from the current work is not what was expected'); changed.set(i, out); report.push('taken   startSession (role-based tabs, new tabs, Scrapped lines removed)'); }
  // the Client History popup: provider-link row and the "completed in stock" fix (the only differences from live in that statement)
  { const i = Li.get('buildWorkDoneHtml'); const out = T.stm[Ti.get('buildWorkDoneHtml')].text; if (!/Provider Form/.test(out) || !/Completed in stock/.test(out)) stop('buildWorkDoneHtml from the current work is not what was expected'); changed.set(i, out); report.push('taken   buildWorkDoneHtml (provider-link row, completed-in-stock fix)'); }
  edit('setSub', (t) => { const open = /function setSub\(el, subId\) \{\n/.exec(t); if (!open) stop('setSub opening not found'); return t.replace(open[0], () => open[0] + '  if (subId === "sub-replacedstock") { try { renderReplacedStockTab(); } catch (e) {} }\n  if (subId === "sub-rtsbill") { try { renderRtsBillTab(); } catch (e) {} }\n  if (subId === "sub-checkin") { try { renderRtsInline(); } catch (e) {} }\n'); });
  // the popup on live has no recharge-link line (older staging work), so only the movement history is added to it
  edit('showWorkDoneDetails', (t) => once(t, 'document.getElementById("jobIntakeBody").innerHTML = buildWorkDoneHtml(r);', [
    'document.getElementById("jobIntakeBody").innerHTML = buildWorkDoneHtml(r);',
    '  document.getElementById("jobIntakeBody").insertAdjacentHTML("beforeend", jiSection("Movement history", \'<div id="woMoveHist" style="font-size:12px;color:var(--muted)">Loading\\u2026</div>\'));',
    '  loadMovementHistory("woMoveHist", r.app_sn, [ r.request_id ]);'].join('\n'), 'showWorkDoneDetails'));
  edit('renderAdmin', (t) => { const open = /async function renderAdmin\(\) \{\n/.exec(t); if (!open) stop('renderAdmin opening not found'); return t.replace(open[0], () => open[0] + '  try { renderRtsInline(); } catch (e) {}\n'); });

  // ---------- new statements ----------
  const adds = [...TAKE_THEIRS, ...ADD_NEW, ...EXTRA];
  for (const n of adds) { if (Li.has(n)) stop(n + ' is already on live (decide whether to merge it instead)'); if (!Ti.has(n)) stop(n + ' not in the current work'); }
  // where each goes: right after the nearest earlier statement (in the current work) that live also has
  const after = new Map();   // live index -> [new readable texts in order]
  for (const n of adds) {
    let j = Ti.get(n) - 1, anchor = -1;
    while (j >= 0) { const pn = nm(T.stm[j].text); if (pn && Li.has(pn) && !adds.includes(pn)) { anchor = Li.get(pn); break; } j--; }
    if (anchor < 0) stop('no anchor for ' + n);
    (after.get(anchor) || after.set(anchor, []).get(anchor)).push({ n, text: T.stm[Ti.get(n)].text, ti: Ti.get(n) });
    report.push('added   ' + n);
  }
  for (const v of after.values()) v.sort((a, b) => a.ti - b.ti);

  // ---------- assemble the minified script: live's own bytes for every untouched statement ----------
  let out = '', prevEnd = 0, nChanged = 0, nAdded = 0;
  for (let i = 0; i < LM.length; i++) {
    out += liveMinScript.slice(prevEnd, LM[i].start);
    if (changed.has(i)) { out += await mini(changed.get(i)); nChanged++; } else out += LM[i].text;
    if (after.has(i)) for (const a of after.get(i)) { out += await mini(a.text); nAdded++; }
    prevEnd = LM[i].end;
  }
  out += liveMinScript.slice(prevEnd);
  try { acorn.parse(out, { ecmaVersion: 'latest', allowReturnOutsideFunction: true }); } catch (e) { stop('the new script does not parse: ' + e.message); }
  fs.writeFileSync(path.join(R, 'new.script.min.js'), out);
  console.log(report.join('\n'));
  console.log('\nscript: ' + nChanged + ' statements changed, ' + nAdded + ' added, ' + (LM.length - nChanged) + ' of live\'s ' + LM.length + ' statements byte-identical');

  // ---------- markup: three-way merge of the page with the script blanked out ----------
  const blank = (h, r) => h.slice(0, r.start) + '/*MAINSCRIPT*/' + h.slice(r.end);
  let theirsDoc = blank(T.doc, T.r);
  const cut = (txt, a, b, label) => { const i = txt.indexOf(a); if (i < 0) stop('markup anchor missing: ' + label); const j = txt.indexOf(b, i); if (j < 0) stop('markup end anchor missing: ' + label); return txt.slice(0, i) + txt.slice(j); };
  // excluded features' markup: the Scrapped tab and its panel, and the Client History part drop-down
  theirsDoc = theirsDoc.replace(/[ \t]*<div class="stab" id="stabScrapped"[^\n]*\r?\n/, '');
  theirsDoc = cut(theirsDoc, '<div class="subview" id="sub-scrapped">', '<div class="subview" id="sub-backlog">', 'sub-scrapped');
  theirsDoc = theirsDoc.replace(/[ \t]*<select id="histPartFilter"[^\n]*\r?\n/, '');
  if (/stabScrapped|sub-scrapped|histPartFilter/.test(theirsDoc)) stop('excluded markup is still in the current work copy');
  const mk = (name, txt) => { const p = path.join(R, name); fs.writeFileSync(p, txt); return p; };
  const mm = cp.spawnSync('git', ['merge-file', '-p', mk('mk.live.html', blank(L.doc, L.r)), mk('mk.base.html', blank(B.doc, B.r)), mk('mk.theirs.html', theirsDoc)], { encoding: 'utf8', maxBuffer: 1 << 28 });
  fs.writeFileSync(path.join(R, 'mk.merged.raw.html'), mm.stdout);
  // same safe rule as for statements: a conflict where live's side is empty is a pure insertion, take it; anything else stops
  const mkLines = mm.stdout.split('\n'), mkOut = []; let mi = 0, mkAuto = 0, mkLeft = 0;
  while (mi < mkLines.length) {
    if (mkLines[mi].startsWith('<<<<<<<')) {
      let mid = -1, end = -1, j = mi + 1;
      while (j < mkLines.length) { if (mkLines[j].startsWith('=======') && mid < 0) mid = j; if (mkLines[j].startsWith('>>>>>>>')) { end = j; break; } j++; }
      if (mkLines.slice(mi + 1, mid).join('').trim() === '') { mkOut.push(...mkLines.slice(mid + 1, end)); mkAuto++; } else { mkOut.push(...mkLines.slice(mi, end + 1)); mkLeft++; }
      mi = end + 1;
    } else { mkOut.push(mkLines[mi]); mi++; }
  }
  let mkText = mkOut.join('\n');
  // the insertion above also carried an older staging-only pop-up (Credit Hold ad-hoc prompt) that is not part of this release and that no shipped code uses: cut it out
  mkText = cut(mkText, '<div class="modal-bg" id="creditHoldAdHocModal">', '<div class="modal-bg" id="noProviderFormModal">', 'creditHoldAdHocModal');
  if (/creditHoldAdHoc/.test(mkText)) stop('the Credit Hold pop-up markup is still present');
  fs.writeFileSync(path.join(R, 'mk.merged.html'), mkText);
  console.log('markup merge: ' + mkAuto + ' insertion(s) taken where live had nothing, ' + mkLeft + ' conflict(s) left');
  if (mkLeft) { console.log('see rts/mk.merged.html (search for <<<<<<<)'); process.exit(2); }
  const finalDoc = mkText.replace('/*MAINSCRIPT*/', () => out);
  fs.writeFileSync(path.join(D, 'patched.html'), finalDoc);
  const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
  const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
  console.log('live sha   :', sha(live)); console.log('patched sha:', sha(finalDoc), '| size change:', finalDoc.length - live.length, 'chars');
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });

// Production patch 2026-11-19a: everything built since the 2026-11-17b release (Tobiloba: "you can push all changes live"):
//   Parts Replaced as the inline grouped list with a check box on every part, job card layout, darker field titles, record summary wording, Flag Priority accepts a Ready Queue unit,
//   shock 100% follows # / %, PASSED QC tag until scanned, Waiting list Move to Important, Live Room Passed Final QC / Confirmed Shipped, Important List (status tracker, Final QC marks handled,
//   handled history shows the job, admin edit, everyone sees every open entry, claim shows the claimer), compliance items on every job, 100k button, Important List under Operations,
//   Return to Stock tab order and "Replacements for apps not here" section.
// METHOD: the difference between the build of the last shipped source (commit 750b767) and the build of the current source is cut into edits (whole statements, token hunks inside a statement,
//   and line hunks of the markup / stylesheet). The edit list must turn the OLD build into the NEW build byte for byte (proof), then it is replayed on the live bytes; every edit must match exactly once.
// Output: patched.html. Nothing is written to the live site by this script.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process'), os = require('os');
const { build, locateMainScript, topLevelStatements } = require('./build_generic'); const { align } = require('./hunk_patch');
const D = __dirname, ROOT = path.resolve(D, '../..'), BASE_COMMIT = process.env.BASE_COMMIT || '1b7be33';
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+)|class\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2] || m[3]) : null; };
const count = (s, a) => s.split(a).length - 1;
const MARKUP_LIVE_OVERRIDES = [];
const FORBIDDEN = /confirmSerialType|tagTechNote|cartsSendOn|finalQcShippedVia|historyCols|openWaitDelete|updateWatch|isStagingHost|STAGING_TAG|installStagingTrace/;

function stmts(built) { const l = locateMainScript(built); const script = built.slice(l.start, l.end); return { l, script, list: topLevelStatements(script).map((s) => ({ text: s.text, start: s.start, end: s.end, name: nm(s.text) })) }; }
// token hunks of one statement a -> b, as a list of {before, del, add, after} with a little context so each can be found in a drifted copy
function hunksOf(a, b) {
  const segs = align(a, b), out = []; let ctx = [];
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.same) { ctx = s.same.slice(-6); continue; }
    const nxt = segs[i + 1] && segs[i + 1].same ? segs[i + 1].same.slice(0, 6) : [];
    out.push({ before: ctx.slice(), del: s.hunk.del.join(''), add: s.hunk.add.join(''), after: nxt.slice() });
  }
  return out;
}
// Each hunk is found by its removed text plus the tokens around it. The widest context that matches exactly once is used; where the live copy lacks part of the context
// (a held-back feature sits right next to the change) a narrower one is tried, and the fallback is reported so it can be read.
function applyHunks(text, hs, label, notes) {
  let t = text;
  for (const h of hs) {
    let done = false;
    const tries = []; for (let nb = h.before.length; nb >= 0; nb--) for (let na = h.after.length; na >= 0; na--) tries.push([nb, na]);
    tries.sort((x, y) => (y[0] + y[1]) - (x[0] + x[1]));
    for (const [nb, na] of tries) {
      const B = h.before.slice(h.before.length - nb).join(''), A = h.after.slice(0, na).join('');
      if (!h.del && !B && !A) continue;
      const from = B + h.del + A; if (!from) continue;
      if (count(t, from) !== 1) continue;
      t = t.replace(from, () => B + h.add + A); done = true;
      if (nb < h.before.length || na < h.after.length) notes.push(label + ': hunk applied with narrower context (' + nb + '/' + h.before.length + ' before, ' + na + '/' + h.after.length + ' after): ' + (h.del || '(insert)').slice(0, 60) + ' -> ' + h.add.slice(0, 80));
      break;
    }
    if (!done) return { ok: false, why: label + ': a hunk could not be placed exactly once: ' + (h.before.join('') + h.del + h.after.join('')).slice(0, 140) };
  }
  return { ok: true, text: t };
}
// Every change group of two texts (line based, no context): { a, b, del: [lines], add: [lines] } where a is the 1-based first removed line (for a pure insert: the line it goes after).
function gitDiffHunks(aText, bText) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-')), fa = path.join(dir, 'a'), fb = path.join(dir, 'b');
  fs.writeFileSync(fa, aText); fs.writeFileSync(fb, bText);
  let out = ''; try { out = cp.execSync('git diff --no-index --no-color -U0 -- "' + fa + '" "' + fb + '"', { maxBuffer: 1e9 }).toString('utf8'); } catch (e) { out = (e.stdout || '').toString('utf8'); }
  const groups = []; let cur = null;
  for (const line of out.split(String.fromCharCode(10))) {
    const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (m) { cur = { a: Number(m[1]), b: m[2] === undefined ? 1 : Number(m[2]), del: [], add: [] }; groups.push(cur); continue; }
    if (!cur || /^(diff |index |--- |\+\+\+ |\\ )/.test(line)) continue;
    if (line[0] === '-') cur.del.push(line.slice(1)); else if (line[0] === '+') cur.add.push(line.slice(1));
  }
  return groups;
}
(async () => {
  const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
  const oldSrc = cp.execSync('git show ' + BASE_COMMIT + ':apps/techflow/src/index.html', { cwd: ROOT, maxBuffer: 1e9 }).toString('utf8');
  const newSrc = fs.readFileSync(path.join(ROOT, 'apps/techflow/src/index.html'), 'utf8');
  const OLD = await build(oldSrc), NEW = await build(newSrc);
  const o = stmts(OLD), n = stmts(NEW), lv = stmts(live);
  const nameIdx = (list) => { const m = new Map(); list.forEach((s, i) => { if (s.name && !m.has(s.name)) m.set(s.name, i); }); return m; };
  const oi = nameIdx(o.list), ni = nameIdx(n.list), li = nameIdx(lv.list);
  const report = { swapped: [], hunked: [], added: [], removed: [], drift: [], notes: [] };
  // ---- script edits, as (old text -> new text) applied in order to a script string
  const edits = [];   // { kind, name, from, to, hunks }
  for (const s of n.list) {
    if (!s.name) continue;
    if (!oi.has(s.name)) continue;
    const a = o.list[oi.get(s.name)];
    if (a.text !== s.text) edits.push({ kind: 'change', name: s.name, from: a.text, to: s.text, hunks: hunksOf(a.text, s.text) });
  }
  for (const s of o.list) if (s.name && !ni.has(s.name)) edits.push({ kind: 'remove', name: s.name, from: s.text });
  // added statements: put each right after the statement that precedes it in the new script (by NEW text, so it works after the swaps)
  n.list.forEach((s, i) => { if (!s.name || oi.has(s.name)) return;
    let k = i - 1; while (k >= 0 && (!n.list[k].name || !oi.has(n.list[k].name) && !n.list[k].name)) k--;
    // anchor: nearest earlier NEW statement that also exists in OLD (named)
    let j = i - 1; while (j >= 0 && !n.list[j].name) j--;   // the statement just before it in the new script (it may itself be an added one: they go in order)
    if (j < 0) stop('no anchor for added statement ' + s.name);
    const cands = []; for (let q = i - 1; q >= 0 && cands.length < 12; q--) if (n.list[q].name) cands.push({ name: n.list[q].name, to: n.list[q].text, gap: n.script.slice(n.list[q].end, n.list[q + 1].start) });
    edits.push({ kind: 'add', name: s.name, cands, to: s.text, order: i });
  });
  // Statements that exist on staging in a form production never had (the Waiting list delete choice) are not part of this patch. Their Nov-18 button changes reach live through LIVE_ONLY below.
  const EXCLUDE = [];
  for (const x of EXCLUDE) { const k = edits.findIndex(e => e.name === x); if (k >= 0) edits.splice(k, 1); }
  // Statements where production lacks held-back neighbours of the change: the change is written as exact-once literal replacements inside the statement (applied to the old build for the proof, and to the live bytes).
  const PAIRS = {
    historyFields: [['"No tracking on file":r.status||""', '"No tracking on file":r.status==="Shipped"&&!r.confirmed_shipped_at&&!clinicIsTrtStock(r.clinic||"")?"Passed Final QC":r.status||""']],
    renderRtsBillTab: [
      ['placeholder="Paste the provider sheet link (https://\u2026)" style="min-width:220px"></td>\'+\'<td style="white-space:nowrap"><button class="tb-btn"', 'placeholder="Paste the provider sheet link (https://\u2026)" style="width:100%;min-width:120px;box-sizing:border-box"></td>\'+\'<td><div class="imp-actions"><button class="tb-btn"'],
      ['Return to stock and bill</button></td></tr>"', 'Return to stock and bill</button></div></td></tr>"'],
      ['placeholder="optional" inputmode="numeric" autocomplete="off" style="width:105px">', 'placeholder="optional" inputmode="numeric" autocomplete="off" style="width:92px">'],
      ['placeholder="required" inputmode="numeric" autocomplete="off" style="width:105px">', 'placeholder="required" inputmode="numeric" autocomplete="off" style="width:92px">']]
  };
  for (const e of edits) if (e.kind === 'change' && PAIRS[e.name]) e.pairs = PAIRS[e.name];
  const unnamedOld = o.list.filter(s => !s.name).map(s => s.text), unnamedNew = n.list.filter(s => !s.name).map(s => s.text);
  if (JSON.stringify(unnamedOld) !== JSON.stringify(unnamedNew)) stop('unnamed top-level statements differ between old and new build (' + unnamedOld.length + ' / ' + unnamedNew.length + '); handle by hand');
  // ---- markup / stylesheet edits: line hunks outside the main script
  const split = (b, st) => [b.slice(0, st.l.start), b.slice(st.l.end)];
  const [oPre, oPost] = split(OLD, o), [nPre, nPost] = split(NEW, n), [lPre, lPost] = split(live, lv);
  const markup = [];
  for (const [a, b, label] of [[oPre, nPre, 'pre'], [oPost, nPost, 'post']]) {
    if (a === b) continue;
    gitDiffHunks(a, b).forEach(g => markup.push({ label, g, oldLines: a.split(String.fromCharCode(13, 10)) }));
  }
  console.log('script edits:', edits.filter(e => e.kind === 'change').length, 'changed,', edits.filter(e => e.kind === 'add').length, 'added,', edits.filter(e => e.kind === 'remove').length, 'removed | markup hunks:', markup.length);
  console.log(edits.map(e => '  ' + e.kind + ': ' + e.name + (e.kind !== 'add' && !li.has(e.name) ? '   <-- NOT ON LIVE' : '')).join(String.fromCharCode(10)));
  // ---- forbidden items must not travel
  const bad = [...edits.filter(e => e.kind === 'change').flatMap(e => e.pairs ? e.pairs.map(p => p[1]) : e.hunks.map(h => h.add)), ...edits.filter(e => e.kind === 'add').map(e => e.to), ...markup.map(m => m.to)].filter(t => FORBIDDEN.test(t));
  if (bad.length) stop('an edit mentions something that must not ship: ' + bad.map(t => (FORBIDDEN.exec(t) || [''])[0]).join(', '));

  // ---- apply to a given script/markup pair
  const applyAll = (base, st, pre, post, isLiveRun) => {
    let script = base; const log = [];
    const lineSep = (b) => b.includes('\r\n') ? '\r\n' : '\n';
    // 1. changes and removals
    for (const e of edits.filter(x => x.kind !== 'add')) {
      if (e.kind === 'change' && e.pairs) {
        const idx = st.list.find(x => x.name === e.name); if (!idx || count(script, idx.text) !== 1) return { err: 'statement missing or not unique: ' + e.name };
        let t = idx.text; for (const [f, to] of e.pairs) { if (count(t, f) !== 1) return { err: e.name + ': literal not found exactly once: ' + f.slice(0, 90) }; t = t.replace(f, () => to); }
        script = script.replace(idx.text, () => t); log.push('pairs ' + e.name + ' (' + e.pairs.length + ')'); continue;
      }
      if (e.kind === 'change') {
        const whole = count(script, e.from);
        if (whole === 1) { script = script.replace(e.from, () => e.to); log.push('swap ' + e.name); continue; }
        // the live copy of this statement differs from the old build: apply the hunks one by one on that statement
        const idx = st.list.find(s => s.name === e.name); if (!idx) return { err: 'statement missing: ' + e.name };
        const cur = script.slice(script.indexOf(idx.text), script.indexOf(idx.text) + idx.text.length);
        if (count(script, idx.text) !== 1) return { err: 'statement not unique: ' + e.name };
        const r = applyHunks(idx.text, e.hunks, e.name, report.notes); if (!r.ok) return { err: r.why };
        // the result must equal the new build's statement except for the live-only drift: report it
        script = script.replace(idx.text, () => r.text); log.push('hunks ' + e.name + ' (' + e.hunks.length + ')'); report.drift.push(e.name);
      } else { if (count(script, e.from) !== 1) return { err: 'removal not found once: ' + e.name }; script = script.replace(e.from, () => ''); log.push('remove ' + e.name); }
    }
    // 2. additions, in new-script order
    for (const e of edits.filter(x => x.kind === 'add').sort((a, b) => a.order - b.order)) {
      // anchor: the nearest statement before it in the new script that can be found exactly once (by its new text, or by its live text)
      let done = false;
      for (const c of e.cands) {
        let anchor = count(script, c.to) === 1 ? c.to : null;
        if (!anchor) { const f = st.list.find(x => x.name === c.name); if (f && count(script, f.text) === 1) anchor = f.text; }
        if (!anchor) continue;
        script = script.replace(anchor, () => anchor + c.gap + e.to); done = true; if (c !== e.cands[0]) report.notes.push(e.name + ': placed after ' + c.name + ' (the statement just before it is not on live)'); break;
      }
      if (!done) return { err: 'no anchor found once for ' + e.name };
      log.push('add ' + e.name);
    }
    // 3. markup
    const CRLF = String.fromCharCode(13, 10);
    const edit2 = (txt) => {
      for (const m of markup.filter(x => x.label === (txt === pre ? 'pre' : 'post'))) {
        const g = m.g, O = m.oldLines, first = g.b === 0 ? g.a : g.a - 1;   // index of the first removed line (for an insert: the index just after the line it follows)
        const startIdx = g.b === 0 ? g.a : g.a - 1, endIdx = startIdx + g.b;
        const tries = []; for (let x = 3; x >= 0; x--) for (let y = 3; y >= 0; y--) tries.push([x, y]); tries.sort((p, q) => (q[0] + q[1]) - (p[0] + p[1]));
        let done = false;
        for (const [x, y] of tries) {
          const before = O.slice(Math.max(0, startIdx - x), startIdx), after = O.slice(endIdx, endIdx + y);
          const fr = before.concat(g.del, after).join(CRLF), to = before.concat(g.add, after).join(CRLF);
          if (!fr || count(txt, fr) !== 1) continue;
          txt = txt.replace(fr, () => to); done = true; if (x < 3 || y < 3) report.notes.push('markup change placed with ' + x + ' lines before and ' + y + ' after: ' + g.add.join(' ').slice(0, 70).trim()); break;
        }
        if (!done) {
          // production's Return to Stock history header is missing its Provider sheet column (the rows already have the cell); the new header is written whole
          const ov = MARKUP_LIVE_OVERRIDES.find(o => g.add.join(' ').includes(o.when));
          if (ov && count(txt, ov.from) === 1) { txt = txt.replace(ov.from, () => ov.to); done = true; report.notes.push('markup override used: ' + ov.when); }
        }
        if (!done) return { err: 'markup change could not be placed exactly once: remove [' + g.del.join(' ').slice(0, 120) + '] add [' + g.add.join(' ').slice(0, 120) + ']' };
      }
      return { txt };
    };
    const eol = (t) => t;   // the build output is CRLF; hunks are cut from it, so the line breaks inside a hunk are CRLF too
    return { script, edit2, log };
  };
  // git diff splits on \n; the builds are CRLF, so every hunk line ends with \r. Re-join with \n keeps the \r that sits at the end of each line.
  // proof on the OLD build
  const toLines = (t) => t;   // (kept for clarity)
  const proof = (() => {
    let script = o.script; const r1 = applyAll(script, o, oPre, oPost, false); if (r1.err) return { err: r1.err };
    const a = r1.edit2(oPre); if (a.err) return { err: 'old pre: ' + a.err }; const b = r1.edit2(oPost); if (b.err) return { err: 'old post: ' + b.err };
    return { built: a.txt + r1.script + b.txt };
  })();
  if (proof.err) stop('proof on the old build failed: ' + proof.err);
  let expectedNew = NEW; for (const x of EXCLUDE) { const a = o.list[oi.get(x)], b = n.list[ni.get(x)]; if (!a || !b || count(expectedNew, b.text) !== 1) stop('proof: cannot revert excluded statement ' + x); expectedNew = expectedNew.replace(b.text, () => a.text); }
  for (const e of edits) if (e.pairs) { const a = o.list[oi.get(e.name)], b = n.list[ni.get(e.name)]; let t = a.text; for (const [f, to] of e.pairs) t = t.replace(f, () => to); if (count(expectedNew, b.text) !== 1) stop('proof: statement not unique ' + e.name); expectedNew = expectedNew.replace(b.text, () => t); if (t !== b.text) console.log('note: ' + e.name + ' in the new build also carries other staging-only changes; only the listed literals travel'); }
  if (proof.built !== expectedNew) { fs.writeFileSync(path.join(D, '_proof_got.html'), proof.built); fs.writeFileSync(path.join(D, '_proof_want.html'), expectedNew); stop('PROOF FAILED: the edit list does not turn the old build into the new build byte for byte (see _proof_got.html / _proof_want.html)'); }
  console.log('PROOF OK: edit list applied to the old build = the new build (apart from the ' + EXCLUDE.length + ' excluded statements), byte for byte (' + sha(expectedNew).slice(0, 12) + ')');
  // ---- replay on live
  const r = applyAll(lv.script, lv, lPre, lPost, true); if (r.err) stop('live replay: ' + r.err);
  const a = r.edit2(lPre); if (a.err) stop('live pre: ' + a.err); const b = r.edit2(lPost); if (b.err) stop('live post: ' + b.err);
  let patchedScript = r.script;
  // ---- PART 2: the compact Client History (Compact / Fit to screen / Columns), taken straight from the new build because production has none of it.
  //      Whole new statements + the small hunks of three existing statements + its stylesheet lines. The other staging-only Client History features (part filter, grouped Service History,
  //      Add to Important) are NOT taken: they sit in other statements/hunks.
  let patchedPre = a.txt;
  {
    const CRLF2 = String.fromCharCode(13, 10);
    const C_ADDED = ['historyCols', 'historyPrefGet', 'historyPrefSet', 'historyViewState', 'historyRedrawPanel', 'toggleHistoryDensity', 'toggleHistoryCol', 'resetHistoryCols', 'toggleHistoryFit', 'historyResizeTimer'];
    const C_CHANGED = ['toggleHistorySheetFull', 'historyMoreRowHtml', 'historyTimelineHtml'];
    const FORB2 = /confirmSerialType|tagTechNote|cartsSendOn|finalQcShippedVia|openWaitDelete|updateWatch|isStagingHost|STAGING_TAG|installStagingTrace|historyPart|renderTimelineGrouped|importantQuickAdd|fillHistPartFilter|historyRowHasPart/;
    const idxs = C_ADDED.map(x => ni.get(x)); if (idxs.some(v => v === undefined)) stop('part 2: an added statement is missing in the new build');
    for (let k = 1; k < idxs.length; k++) if (idxs[k] !== idxs[k - 1] + 1) stop('part 2: the added statements are not contiguous in the new build');
    for (const x of C_ADDED) { if (li.has(x)) stop('part 2: ' + x + ' already on live'); if (FORB2.test(n.list[ni.get(x)].text)) stop('part 2: ' + x + ' mentions a held-back feature'); }
    // the resize listener (the one unnamed statement that belongs to it)
    const listener = n.list.find(x => !x.name && /^window\.addEventListener\("resize"/.test(x.text) && x.text.includes('historyResizeTimer')); if (!listener) stop('part 2: resize listener not found');
    if (FORB2.test(listener.text)) stop('part 2: resize listener mentions a held-back feature');
    const first = n.list[idxs[0]], last = n.list[idxs[idxs.length - 1]];
    let blockText = n.script.slice(first.start, last.end);
    const after = n.script.slice(last.end, n.list[idxs[idxs.length - 1] + 1].start);
    // 2a. the three existing statements: hunks from live to new (all of them belong to this feature; checked below by making the result equal the new statement)
    for (const nameC of C_CHANGED) {
      const lt = lv.list.find(x => x.name === nameC), nt = n.list[ni.get(nameC)]; if (!lt || !nt) stop('part 2: ' + nameC + ' missing');
      if (count(patchedScript, lt.text) !== 1) stop('part 2: ' + nameC + ' not unique on the patched script');
      const hs = hunksOf(lt.text, nt.text); if (hs.some(h => FORB2.test(h.add))) stop('part 2: ' + nameC + ' has a hunk that mentions a held-back feature');
      const r2 = applyHunks(lt.text, hs, nameC, report.notes); if (!r2.ok) stop('part 2: ' + r2.why);
      if (r2.text !== nt.text) stop('part 2: ' + nameC + ' does not become the new statement after its hunks (it carries other changes)');
      patchedScript = patchedScript.replace(lt.text, () => r2.text);
    }
    // 2b. the new statements go right after the statement that precedes them in the new build
    const prevStmt = n.list[idxs[0] - 1]; const anchor = prevStmt.text; if (count(patchedScript, anchor) !== 1) stop('part 2: anchor ' + prevStmt.name + ' not found once');
    const gapBefore = n.script.slice(prevStmt.end, first.start);
    patchedScript = patchedScript.replace(anchor, () => anchor + gapBefore + blockText + after + listener.text);
    // 2c. stylesheet lines
    const HS_RE = /^(\.hs-scroll(::| \{)|\.page:has\(\.hs-panel\.hs-full\) \.topbar|\.hs-compact |\.hs-actions \.tb-btn\.on|details\.hs-colmenu|\.hs-colbox)/;
    const nLines = nPre.split(CRLF2), lLines = patchedPre.split(CRLF2); const lset = new Set(lLines);
    const OLD_SCROLL = '.hs-scroll { overflow: auto; height: calc(100vh - 300px); min-height: 160px; }';
    if (lLines.filter(x => x === OLD_SCROLL).length !== 1) stop('part 2: live .hs-scroll rule not found once');
    let cssAdded = 0;
    for (let i = 0; i < nLines.length; i++) {
      const L = nLines[i]; if (!HS_RE.test(L) || lset.has(L)) continue;
      if (L.startsWith('.hs-scroll { ')) { patchedPre = patchedPre.replace(OLD_SCROLL, () => L); cssAdded++; continue; }
      // a new line goes right after the line that precedes it in the new stylesheet (which must exist once on live, or be one of the new lines just placed)
      let j = i - 1; while (j >= 0 && HS_RE.test(nLines[j]) && !lset.has(nLines[j]) && !nLines[j].startsWith('.hs-scroll { ')) j--;
      const prev = nLines[j]; const cur = patchedPre.split(CRLF2); const hits = cur.map((x, q) => x === prev ? q : -1).filter(q => q >= 0);
      if (hits.length !== 1) stop('part 2: anchor line for stylesheet rule not found once: ' + prev.slice(0, 80));
      // keep the run in order: place after the last already-inserted line of this run
      let at = hits[0]; while (cur[at + 1] !== undefined && HS_RE.test(cur[at + 1]) && nLines.includes(cur[at + 1]) && !lLines.includes(cur[at + 1])) at++;
      cur.splice(at + 1, 0, L); patchedPre = cur.join(CRLF2); cssAdded++;
    }
    console.log('part 2: ' + C_ADDED.length + ' new statements + the resize listener, 3 statements by hunks, ' + cssAdded + ' stylesheet lines');
  }
  const patched = patchedPre + patchedScript + b.txt;
  fs.writeFileSync(path.join(D, 'patched.html'), patched);
  console.log('live', live.length, 'chars sha', sha(live).slice(0, 12), '-> patched', patched.length, 'chars sha', sha(patched).slice(0, 12));
  console.log('statements patched with hunks because live differs from the old build:', report.drift.join(', ') || '(none)');
  console.log('hunk fallbacks (live differs from the old build next to a change):' + (report.notes.length ? '' : ' none')); report.notes.forEach(x => console.log('   ' + x));
  console.log(r.log.join('\n'));
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

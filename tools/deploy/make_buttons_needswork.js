// Production patch 2026-11-09: ONLY the button updates, the TRT Stock outcome names + "Waiting on parts", and Taylor's check-ins landing under Needs Work (Isaac 2026-11-09).
// NOT included (stay on staging): N/A shipping in the export, the Ready-only replacement rule, the Scrap tab / tab bar, the unknown-serial list, the Return to Stock merge, all layout polish.
// Method: live bytes stay identical except for the statements/markup named below.
//   - statements that are IDENTICAL on live and in the last-shipped source (4c3ec29, minified the same way) are swapped for the minified scoped version;
//   - demoApi (live carries its own drift) is three-way merged on minified text split at ';' (live, last-shipped, scoped); any conflict stops the build;
//   - accountingRowFields gets one exact edit; three small statements are inserted before it; CSS and markup get exact edits. Every anchor must match exactly once.
// Inputs: live_now.html (the live file) and base_4c3ec29.html (git show 4c3ec29:apps/techflow/src/index.html). Output: patched.html
const fs = require('fs'), path = require('path'), cp = require('child_process'), os = require('os'), crypto = require('crypto'), terser = require('terser');
const { locateMainScript, topLevelStatements } = require('./build_generic');
const D = __dirname; const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const mini = async (code) => { const r = await terser.minify(code, { compress: false, mangle: false, format: { comments: false } }); if (r.error) throw r.error; return r.code; };
const once = (s, a, b, label) => { const n = s.split(a).length - 1; if (n !== 1) stop(label + ' matched ' + n + ' times'); return s.replace(a, () => b); };
const SWAP = ['renderActiveJobs', 'onInlineWorkChange', 'completeInternalStock', 'OUTCOME_OPTIONS', 'TRT_STOCK_ALLOWED_OUTCOME_VALUES', 'TRT_STOCK_OUTCOME_LABEL_OVERRIDES', 'outcomeOptionsHtml'];
const NEW_BEFORE_ACCOUNTING = ['WAITING_PARTS_NOTE', 'WAITING_PARTS_EXPORT_LABEL', 'isWaitingPartsRow'];
(async () => {
  const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
  const baseSrc = cp.execSync('git show 4c3ec29:apps/techflow/src/index.html', { cwd: path.join(D, '../..'), maxBuffer: 1 << 28 }).toString('utf8').replace(/\r\n/g, '\n');
  const curSrc = fs.readFileSync(path.join(D, '../../apps/techflow/src/index.html'), 'utf8').replace(/\r\n/g, '\n');
  const bs = locateMainScript(baseSrc), cs = locateMainScript(curSrc);
  const BS = topLevelStatements(bs.inner), CS = topLevelStatements(cs.inner);
  const idx = (stm) => { const m = new Map(); stm.forEach((s, i) => { const n = nm(s.text); if (n && !m.has(n)) m.set(n, i); }); return m; };
  const Bi = idx(BS), Ci = idx(CS);
  // ---- scoped source = last-shipped source + the in-scope statements from the current work ----
  const take = (n) => { if (!Ci.has(n)) stop(n + ' missing from the current source'); return CS[Ci.get(n)].text; };
  const replaced = new Map(); [...SWAP, 'demoApi'].forEach(n => replaced.set(n, take(n)));
  let acct = take('accountingRowFields');
  // keep only the Waiting-on-parts outcome edit; put the two N/A shipping lines back to their last-shipped form (not in this push)
  const naA = "    shipping_type: (r.billing_type === 'TRT_STOCK_SERVICE' || clinicIsTrtStock(r.clinic)) ? 'N/A' : (r.priority || ''),", naB = "    requested_priority: (r.billing_type === 'TRT_STOCK_SERVICE' || clinicIsTrtStock(r.clinic)) ? 'N/A' : (r.requested_priority || ''),";
  const naC = "    // Isaac 2026-11-06: every TRT Stock line says N/A for shipping. \"2-Day\" on stock work confused the accountant (stock does not ship to a customer).\n";
  acct = once(acct, naC + naA, "    shipping_type: r.priority || '',", 'N/A shipping line'); acct = once(acct, naB, "    requested_priority: r.requested_priority || '',", 'N/A priority line');
  replaced.set('accountingRowFields', acct);
  let scopedParts = []; BS.forEach((s, i) => {
    const n = nm(s.text);
    if (n === 'accountingRowFields' && Bi.get(n) === i) scopedParts.push(...NEW_BEFORE_ACCOUNTING.map(take));
    scopedParts.push(n && replaced.has(n) && Bi.get(n) === i ? replaced.get(n) : s.text);
  });
  const scopedMin = await mini(scopedParts.join('\n')), baseMin = await mini(bs.inner);
  const SM = topLevelStatements(scopedMin), BM = topLevelStatements(baseMin); const Si = idx(SM), BMi = idx(BM);
  const lm = locateMainScript(live); const LM = topLevelStatements(lm.inner); const Li = idx(LM);
  const crlf = (t) => t.replace(/\r?\n/g, '\r\n');
  // ---- build the new live statements ----
  const edits = new Map(); const report = [];
  for (const n of SWAP) {
    const lt = LM[Li.get(n)].text, bt = BM[BMi.get(n)].text; if (lt !== bt) stop(n + ' on live is not identical to the last-shipped source; cannot swap whole');
    edits.set(Li.get(n), crlf(SM[Si.get(n)].text)); report.push('swapped ' + n);
  }
  const merge3 = (ours, base, theirs, label) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm3-')); const f = (nme, t) => { const p = path.join(dir, nme); fs.writeFileSync(p, t.split(';').join(';\n') + '\n'); return p; };
    const r = cp.spawnSync('git', ['merge-file', '-p', f('ours', ours), f('base', base), f('theirs', theirs)], { encoding: 'utf8', maxBuffer: 1 << 28 });
    if (r.status !== 0 && r.status !== null && r.stdout.includes('<<<<<<<')) stop(label + ': three-way merge has conflicts (' + r.status + ')');
    if (r.stdout.includes('<<<<<<<')) stop(label + ': conflict markers in merge');
    return r.stdout.replace(/\n$/, '').split(';\n').join(';');
  };
  { const n = 'demoApi'; const m = merge3(LM[Li.get(n)].text, BM[BMi.get(n)].text, SM[Si.get(n)].text, n); if (m === LM[Li.get(n)].text) stop('demoApi merge changed nothing'); edits.set(Li.get(n), crlf(m)); report.push('merged  demoApi'); }
  // accountingRowFields: live has no keptReplaced yet, so one exact edit instead of a merge
  { const n = 'accountingRowFields'; let t = LM[Li.get(n)].text; t = once(t, 'outcome:outcomeLabel,', 'outcome:isWaitingPartsRow(r)?WAITING_PARTS_EXPORT_LABEL:outcomeLabel,', 'accountingRowFields outcome'); edits.set(Li.get(n), t); report.push('edited  accountingRowFields (outcome only)'); }
  // ---- assemble the script ----
  let out = lm.inner, delta = 0; const order = [...edits.keys()].sort((a, b) => a - b); let script = ''; let pos = 0;
  const newStm = NEW_BEFORE_ACCOUNTING.map(n => SM[Si.get(n)].text).join('');
  for (const i of order) {
    const s = LM[i]; script += lm.inner.slice(pos, s.start);
    if (nm(s.text) === 'accountingRowFields') script += newStm;
    script += edits.get(i); pos = s.end;
  }
  script += lm.inner.slice(pos);
  let html = live.slice(0, lm.start) + script + live.slice(lm.end);
  // ---- CSS and markup ----
  { const sr = require('./build_generic').styleRanges(html)[0]; if (!sr) stop('no stylesheet found'); html = html.slice(0, sr.end) + '.tb-btn.btn-teal{background:#0f766e;border-color:#0f766e;color:#fff}.tb-btn.btn-teal:hover{background:#115e59;border-color:#115e59}' + html.slice(sr.end); }
  html = once(html, '<button type="button" class="tb-btn" id="quWaitingReplBtn"', '<button type="button" class="tb-btn btn-teal" id="quWaitingReplBtn"', 'teal Quick Update button');
  fs.writeFileSync(path.join(D, 'patched.html'), html);
  const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
  report.forEach(r => console.log(r)); console.log('live   ', sha(fs.readFileSync(path.join(D, 'live_now.html'))).slice(0, 12)); console.log('patched', sha(fs.readFileSync(path.join(D, 'patched.html'))), 'bytes added', Buffer.byteLength(html) - Buffer.byteLength(live));
})();

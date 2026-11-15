// Production patch 2026-11-15a: TRT Stock select-and-move (Isaac 2026-11-14): admins tick Ready units and move them to Needs Work/Review in one go.
// Only commit 19c34d5's own change is shipped: the new functions are added, the two renderers it touched are swapped whole.
// Safety: each swapped function on live must equal the minified source of the commit before it (19c34d5~1); the new text comes from 19c34d5. Output: patched.html
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto'), terser = require('terser');
const { locateMainScript, topLevelStatements } = require('./build_generic'); const D = __dirname, ROOT = path.resolve(D, '../..');
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const mini = async (code) => { const r = await terser.minify(code, { compress: false, mangle: false, format: { comments: false } }); if (r.error) throw r.error; return r.code; };
const stmts = (inner) => { const m = new Map(); topLevelStatements(inner).forEach(s => { const n = nm(s.text); if (n && !m.has(n)) m.set(n, s.text); }); return m; };
const git = (rev) => cp.execSync('git show ' + rev + ':apps/techflow/src/index.html', { cwd: ROOT, maxBuffer: 1 << 28 }).toString('utf8').replace(/\r\n/g, '\n');
(async () => {
  const live = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8');
  const O = stmts(await mini(locateMainScript(git('19c34d5~1')).inner)), Nw = stmts(await mini(locateMainScript(git('19c34d5')).inner));
  const Hd = stmts(await mini(locateMainScript(fs.readFileSync(path.join(ROOT, 'apps/techflow/src/index.html'), 'utf8').replace(/\r\n/g, '\n')).inner));
  const lm = locateMainScript(live); const LS = topLevelStatements(lm.inner); const Lm = new Map(); LS.forEach((s, i) => { const n = nm(s.text); if (n && !Lm.has(n)) Lm.set(n, { i, text: s.text }); });
  const changed = [...Nw.keys()].filter(n => O.has(n) && O.get(n) !== Nw.get(n)), added = [...Nw.keys()].filter(n => !O.has(n));
  console.log('changed:', changed.join(', '), '| added:', added.join(', '));
  if (!changed.length || !added.length) stop('unexpected shape');
  // Live does not carry the unit edit pencil in this list (held back for staging), so the comparison and the swap both leave that one button out.
  const PENCIL = '${unitEditPencil(r.request_id)}'; const noPencil = (t) => { if (t.split(PENCIL).length !== 2) stop('pencil marker not found exactly once'); return t.replace(PENCIL, ''); };
  changed.forEach(n => { if (!Lm.has(n) || Lm.get(n).text !== noPencil(O.get(n))) stop(n + ' on live is not the previous source (without the held-back pencil), cannot swap whole'); });
  added.forEach(n => { if (Lm.has(n)) stop(n + ' already on live'); });
  [...changed, ...added].forEach(n => { if (Hd.get(n) !== Nw.get(n)) console.log('note: ' + n + ' differs in the current source from 19c34d5 (shipping the 19c34d5 text)'); });
  for (const dep of ['advanceStockCondition', 'refreshServiceData', 'logAudit', 'renderTrtStockTab', 'stockConditionBadge', 'toast']) if (!Lm.has(dep)) stop('dependency missing on live: ' + dep);
  const at = Lm.get(changed[0]).i; let out = '', pos = 0;
  LS.forEach((s, i) => { out += lm.inner.slice(pos, s.start); pos = s.end; const n = nm(s.text); const isCh = n && changed.includes(n) && Lm.get(n).i === i;
    if (isCh) { if (i === at) out += added.map(a => Nw.get(a)).join('\n'); out += noPencil(Nw.get(n)); } else out += s.text; });
  out += lm.inner.slice(pos);
  const html = live.slice(0, lm.start) + out + live.slice(lm.end); fs.writeFileSync(path.join(D, 'patched.html'), html);
  console.log('patched', crypto.createHash('sha256').update(html).digest('hex'), 'bytes added', Buffer.byteLength(html) - Buffer.byteLength(live));
})();

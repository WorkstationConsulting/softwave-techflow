// Production patch 2026-11-10, step 3: resolve the merge conflicts (merged_lines.txt) and write patched_pre.html.
// Rule: live carries the earlier patches of 2026-11-09 and the new source carries those plus the later work. A statement that had ANY conflict is taken whole from the new source afterwards
// (make_nov10_finish.js): merging piece by piece left a stray tag in one of them. Everything else keeps the clean merge result.
// Exceptions decided by hand after reading each conflict:
//   #2  the FAQ dialog sits next to the Edit unit details dialog (an edit feature, not shipped): take only what the new source ADDED there (the FAQ).
//   #16 the new side would put the older "kept replaced" labels into the accounting export (not signed off): keep the LIVE line (accountingRowFields is handled by hand afterwards).
// node make_nov10_resolve.js
const fs = require('fs'), path = require('path'); const D = __dirname; const S = '\u0001';
const { locateMainScript, topLevelStatements } = require('./build_generic');
const raw = fs.readFileSync(path.join(D, 'merged_lines.txt'), 'utf8'); const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const join = (t) => t.split('\n' + S).join('').split(S).join('');
function inserted(B, N) { const n = B.length, m = N.length, dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1)); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = B[i] === N[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]); const out = []; let i = 0, j = 0; while (j < m) { if (i < n && B[i] === N[j]) { i++; j++; } else if (i < n && dp[i + 1][j] >= dp[i][j + 1]) i++; else { out.push(N[j]); j++; } } return out; }
const RES = { 2: 'inserts', 16: 'live' };
const re = /^<<<<<<< live\r?\n([\s\S]*?)^\|\|\|\|\|\|\| base\r?\n([\s\S]*?)^=======\r?\n([\s\S]*?)^>>>>>>> new\r?\n/gm;
const theirs = fs.readFileSync(path.join(D, 'theirs_built.html'), 'utf8'); const tl = locateMainScript(theirs); const tstm = topLevelStatements(theirs.slice(tl.start, tl.end));
const hit = new Map(); const nonScript = []; let idx = 0;
const resolvedLines = raw.replace(re, (all, L, B, N) => {
  const i = idx++; const how = RES[i] || 'new';
  const key = join(N).replace(/\s+/g, ' ').trim(), probe = key.slice(0, 70);
  const s = probe.length >= 20 ? tstm.find(x => x.text.replace(/\s+/g, ' ').includes(probe)) : null;
  if (s) hit.set(nm(s.text) || ('#anon' + tstm.indexOf(s)), s.text); else nonScript.push(i);
  if (how === 'live') return L; if (how === 'new') return N;
  const ins = inserted(B.split('\n'), N.split('\n')); return ins.join('\n') + (ins.length ? '\n' : '');
});
if (/^<<<<<<< |^>>>>>>> /m.test(resolvedLines)) stop('unresolved conflict markers remain');
const resolved = join(resolvedLines); if (resolved.includes(S)) stop('marker char left');
console.log('resolved', idx, 'conflicts');
console.log('conflicts not inside a script statement (HTML/CSS or too short to place):', JSON.stringify(nonScript));
console.log('statements with a conflict:', [...hit.keys()].join(', '));
fs.writeFileSync(path.join(D, 'conflict_statements.json'), JSON.stringify({ names: [...hit.keys()], nonScript }));
fs.writeFileSync(path.join(D, 'patched_pre.html'), resolved); console.log('patched_pre.html written', resolved.length);

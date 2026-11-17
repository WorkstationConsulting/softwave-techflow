// Proof for the visual package: which statements differ between live and the patched file, and do any of them touch data, billing or the export?
const fs = require('fs'), path = require('path'); const { locateMainScript, topLevelStatements } = require('./build_generic');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const get = (f) => { const h = fs.readFileSync(path.join(__dirname, f), 'utf8'); const m = new Map(); topLevelStatements(locateMainScript(h).inner).forEach((s, i) => { const n = nm(s.text) || '#' + i; if (!m.has(n)) m.set(n, s.text); }); return m; };
const L = get('live_now.html'), P = get('patched.html');
const changed = [...P.keys()].filter(k => L.has(k) && L.get(k) !== P.get(k)), added = [...P.keys()].filter(k => !L.has(k)), removed = [...L.keys()].filter(k => !P.has(k));
console.log('changed:', changed.join(', ')); console.log('added:', added.join(', ')); console.log('removed from live:', removed.join(', ') || 'none');
const risky = /\bbilling|accounting|\.insert\(|\.update\(|\.upsert\(|\.delete\(|\.rpc\(|apiRpc|sb\.from\(|api\(/i;
[...changed, ...added].forEach(n => {
  // compare the risky tokens present in each version: nothing may be gained
  const a = L.get(n) || '', b = P.get(n); const cnt = (s) => ((s.match(new RegExp(risky.source, 'gi')) || []).length);
  const na = cnt(a), nb = cnt(b); console.log((nb > na ? 'MORE   ' : nb < na ? 'fewer  ' : 'same   ') + n.padEnd(22) + ' data/billing tokens live ' + na + ' -> patched ' + nb);
});

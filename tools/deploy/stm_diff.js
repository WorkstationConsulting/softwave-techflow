// For each top-level statement that differs between the live file and the new full build, print the changed middle (after trimming the common start and end), so every difference can be read.
const fs = require('fs'); const { locateMainScript, topLevelStatements } = require('./build_generic');
const live = fs.readFileSync(process.argv[2], 'utf8'), neu = fs.readFileSync(process.argv[3], 'utf8');
const stm = (h) => { const l = locateMainScript(h); return topLevelStatements(h.slice(l.start, l.end)).map(s => s.text); };
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : t.slice(0, 40); };
const a = stm(live), b = stm(neu); const ma = new Map(a.map(t => [nm(t), t])), mb = new Map(b.map(t => [nm(t), t]));
const only = process.argv[4] ? new Set(process.argv[4].split(',')) : null;
for (const [k, t] of mb) { const o = ma.get(k); if (o === undefined || o === t) continue; if (only && !only.has(k)) continue;
  let i = 0; while (i < o.length && i < t.length && o[i] === t[i]) i++;
  let j = 0; while (j < o.length - i && j < t.length - i && o[o.length - 1 - j] === t[t.length - 1 - j]) j++;
  console.log('=== ' + k + ' | live ' + o.length + ' new ' + t.length + ' | changed region live ' + (o.length - i - j) + ' / new ' + (t.length - i - j));
  console.log('  LIVE: ' + o.slice(Math.max(0, i - 40), o.length - j + 40).slice(0, 700).replace(/\n/g, '\n'));
  console.log('  NEW : ' + t.slice(Math.max(0, i - 40), t.length - j + 40).slice(0, 700).replace(/\n/g, '\n')); }

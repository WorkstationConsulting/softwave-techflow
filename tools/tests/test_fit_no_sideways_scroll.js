// Isaac 2026-11-18: Client History, Billing Log, Return to Stock and the Important List fit the page at laptop widths (1280 and 1440) with no sideways scroll.
const path = require('path'), { spawnSync } = require('child_process');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const r = spawnSync(process.execPath, [path.join(__dirname, 'shot_fit.js'), file, 'c:/tmp/fit'], { encoding: 'utf8', timeout: 120000 });
let rep = []; try { rep = JSON.parse(r.stdout); } catch (e) { console.log('FAIL  could not read the measurement: ' + (r.stderr || r.stdout).slice(0, 200)); process.exit(1); }
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
const seen = {};
for (const x of rep) { if (!x.m) continue; for (const t of x.m) { const k = x.name + ' ' + (t.id || 'table') + ' @' + x.W; seen[k] = true; ok(!t.over, k + ': ' + t.sw + ' of ' + t.cw + ' px, no sideways scroll'); } }
['history', 'billing', 'rts', 'important'].forEach(n => ok(Object.keys(seen).some(k => k.startsWith(n + ' ')), 'measured the ' + n + ' screen'));
ok(!rep.some(x => x.errs || x.shotErr), 'no page errors while measuring');
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);

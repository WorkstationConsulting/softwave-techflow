// Rule: the two parts the shop tracks on the KPI Dashboard are exactly the two that record an install on the serial, and no other part name triggers it.
// (From 11/20 to 12/15 installs went unrecorded because the switch that recording waited for was never turned on; this test keeps the part names and the matching rules together.) Real part names, read-only.
const fs = require('fs'), path = require('path'), env = require('../lib/env');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
const src = fs.readFileSync(file, 'utf8');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const take = (name) => { const m = new RegExp('const ' + name + ' ?= ?(/.+/[a-z]*);').exec(src); if (!m) return null; return eval(m[1]); };
  const oil = take('OIL_SENSOR_TAG'), strain = take('STRAIN_RELIEF_TAG');
  ok(!!oil && !!strain, 'both matching rules are in the page');
  const r = await (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'select name, tracked, active from repair_parts' }) })).json();
  if (!Array.isArray(r)) throw new Error(JSON.stringify(r));
  const names = r.map(x => x.name), tracked = r.filter(x => x.tracked).map(x => x.name).sort();
  const hitOil = names.filter(n => oil.test(n)).sort(), hitStrain = names.filter(n => strain.test(n)).sort();
  ok(hitOil.length >= 1 && hitStrain.length >= 1, 'each rule matches at least one real part (' + hitOil.join(', ') + ' | ' + hitStrain.join(', ') + ')');
  ok(JSON.stringify([...hitOil, ...hitStrain].sort()) === JSON.stringify(tracked), 'the parts that record an install are exactly the parts flagged as tracked: ' + tracked.join(', '));
  ok(!['pressure-sensor-replaced', 'pressure-sensor-upgrade', 'pressure-sensor-tube', 'strain-relief-repair'].some(n => oil.test(n) || strain.test(n)), 'the plain pressure sensor and strain relief repair parts do not record an install');
  console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL PASS'); process.exitCode = fails ? 1 : 0;
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

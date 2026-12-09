// DAILY CHECK (read-only). Run it at the end of each working day, or before anyone exports:  node tools/daily_check.js
// It runs the live-data rules that have each caught a real problem and prints ONLY what is new, so the shop finds out from us, not from a person doing a job twice:
//   - the live-data invariants (no unit that left in the pile, no stuck entry, no YYYY-MM-DD on screen, ...)
//   - the export-vs-billing audit (every READY line exported once, no READY row without a line, no broken cells, dates and tracking equal the line's, no double billing)
//     with the offenders already agreed as known held in tools/tests/export_live_baseline.json
//   - units that came in and were replaced but are not in TRT Stock (tools/audit/originals_not_in_stock.js)
// Nothing is written to the database. Exit code 1 when something new is found.
'use strict';
const path = require('path'), { spawnSync } = require('child_process');
const run = (file, args) => spawnSync(process.execPath, [path.join(__dirname, file)].concat(args || []), { encoding: 'utf8', timeout: 600000 });
let bad = 0; const line = (s) => console.log(s);
line('DAILY CHECK ' + new Date().toISOString().slice(0, 10) + ' (read-only)\n');
for (const [label, file] of [['Live-data invariants', 'tests/test_invariants_live.js'], ['Export vs billing lines', 'tests/test_export_vs_billing_live.js']]) {
  const r = run(file), text = (r.stdout || '') + (r.stderr || '');
  const fails = text.split('\n').filter(l => /^\s*(FAIL|        )/.test(l) && l.trim());
  const known = text.split('\n').filter(l => /^KNOWN/.test(l));
  if (r.status === 0) { line('OK    ' + label + (known.length ? '  (' + known.length + ' known rules still have old offenders; see export_live_baseline.json)' : '')); }
  else { bad++; line('NEW   ' + label); fails.slice(0, 40).forEach(l => line('      ' + l.trim())); if (!fails.length) line('      ' + text.trim().split('\n').slice(-3).join(' | ')); }
}
const o = run('audit/originals_not_in_stock.js'), m = /Tier A \(no record says otherwise\): (\d+)/.exec(o.stdout || '');
if (!m) { bad++; line('NEW   Units not in TRT Stock: the check could not run: ' + ((o.stdout || '') + (o.stderr || '')).trim().split('\n').slice(-2).join(' | ')); }
else { line((+m[1] ? 'NOTE  ' : 'OK    ') + 'Units that came in and were replaced with no later record: ' + m[1] + (+m[1] ? '  (run node tools/audit/originals_not_in_stock.js for the list; it falls as the shelf is checked)' : '')); }
line(bad ? '\n' + bad + ' check(s) found something NEW. Show the list to Isaac; do not change records to make it pass.' : '\nNothing new today.');
process.exit(bad ? 1 : 0);

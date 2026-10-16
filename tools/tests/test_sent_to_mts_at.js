// Isaac 2026-09-29 item 7: sort My History by when a unit was sent to MTS.
// The date did not exist anywhere; migration 81 adds it. This checks the code
// behaves correctly BOTH before and after that migration runs, because the
// front end may be deployed either side of it.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');

let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

// the REAL comparator
const laSrc = /const lastActivity = \(r\) => \{[\s\S]*?\n  \};/.exec(src)[0];
const lastActivity = new Function(laSrc + '; return lastActivity;')();

console.log('[1] the comparator');
ok('an MTS date newer than the arrival wins',
  lastActivity({ checked_in_at: '2026-09-23', sent_to_mts_at: '2026-09-28' }) === '2026-09-28');
ok('work completed still wins when it is the latest',
  lastActivity({ checked_in_at: '2026-09-20', work_completed_at: '2026-09-27', sent_to_mts_at: '2026-09-22' }) === '2026-09-27');
ok('the MTS date wins over an older work date',
  lastActivity({ checked_in_at: '2026-09-01', work_completed_at: '2026-09-05', sent_to_mts_at: '2026-09-28' }) === '2026-09-28');
ok('a row with only an arrival date is unchanged',
  lastActivity({ checked_in_at: '2026-09-15' }) === '2026-09-15');
ok('a row with nothing at all does not crash', lastActivity({}) === '');
ok('BEFORE the migration (no such field) behaves exactly as it did',
  lastActivity({ checked_in_at: '2026-09-20', work_completed_at: '2026-09-25' }) === '2026-09-25');
ok('a blank MTS date never beats a real one',
  lastActivity({ checked_in_at: '2026-09-20', sent_to_mts_at: '' }) === '2026-09-20');

console.log('\n[2] the write is safe if the migration has not run');
const writes = src.split("update({sent_to_mts_at: new Date().toISOString()})").length - 1;
ok('stamped on both MTS save paths', writes === 2, writes + ' paths');
ok('never overwrites an existing date', src.split(".is('sent_to_mts_at', null)").length - 1 === 2);
ok('fire-and-forget, so a missing column cannot fail a save',
  src.split(".then(()=>{}, ()=>{})").length - 1 >= 2);
ok('it is not awaited', !/await sb\.from\('service_requests'\)\.update\(\{sent_to_mts_at/.test(src));

console.log('\n[3] display');
ok('Last Service falls back to the MTS date', src.includes("r.sent_to_mts_at ? nyDateFromTs(r.sent_to_mts_at)"));
ok('the column is carried onto the row', src.includes("sent_to_mts_at: r.sent_to_mts_at||''"));

console.log('\n[4] the migration files');
const dir = __dirname + '/../../apps/techflow/supabase/migrations/';
const mig = fs.readFileSync(dir + '20260701000081_sent_to_mts_at.sql', 'utf8');
const back = fs.readFileSync(dir + '20260701000081_sent_to_mts_at_BACKFILL.sql', 'utf8');
const roll = fs.readFileSync(dir + '20260701000081_sent_to_mts_at_ROLLBACK.sql', 'utf8');
ok('the column is nullable with no default (no table rewrite)',
  /ADD COLUMN IF NOT EXISTS sent_to_mts_at timestamptz;/.test(mig) && !/NOT NULL/.test(mig.split('ALTER TABLE')[1]));
ok('the migration adds nothing else', (mig.match(/ALTER TABLE/g) || []).length === 1 && !/CREATE INDEX|DROP|UPDATE /.test(mig));
ok('the backfill only fills blanks (safe to re-run)', /AND s\.sent_to_mts_at IS NULL/.test(back));
ok('the backfill takes the EARLIEST send per job', /min\(created_at\)/.test(back));
ok('the backfill touches one column only', (back.match(/SET /g) || []).length === 1);
ok('the rollback drops only this column', /DROP COLUMN IF EXISTS sent_to_mts_at/.test(roll) && !/DROP TABLE/.test(roll));

console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
process.exit(bad === 0 ? 0 : 1);

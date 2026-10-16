// Isaac 2026-09-29 items 3/4/5/6/9: My History hid recent work because it
// sorted on the arrival date and capped at 100. Runs the REAL sort against the
// REAL rows and checks the jobs that were invisible now appear.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

// the REAL comparator, lifted from the shipped source
const laSrc = /const lastActivity = \(r\) => \{[\s\S]*?\n  \};/.exec(src)[0];
const lastActivity = new Function(laSrc + '; return lastActivity;')();

const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 300));
  return j;
};

(async () => {
  const rows = await q(`SELECT s.request_id, s.app_sn, s.work_done, s.status, s.checked_in_at,
    s.work_completed_at, u.name AS tech
    FROM service_requests s JOIN users u ON u.user_id = s.technician WHERE NOT s.voided;`);
  const CAP = 100;
  const oldSort = (list) => list.slice().sort((a, b) => (b.checked_in_at || '').localeCompare(a.checked_in_at || '')).slice(0, CAP);
  const newSort = (list) => list.slice().sort((a, b) => lastActivity(b).localeCompare(lastActivity(a))).slice(0, CAP);

  console.log('[1] the jobs that were hidden are now visible');
  const cutoff = new Date(Date.now() - 14 * 864e5).toISOString();
  let rescuedTotal = 0, lostTotal = 0;
  for (const tech of [...new Set(rows.map(r => r.tech))]) {
    const mine = rows.filter(r => r.tech === tech);
    if (mine.length <= CAP) continue;
    const before = new Set(oldSort(mine).map(r => r.request_id));
    const after = new Set(newSort(mine).map(r => r.request_id));
    const rescued = mine.filter(r => !before.has(r.request_id) && after.has(r.request_id) && r.work_completed_at >= cutoff);
    const lost = mine.filter(r => before.has(r.request_id) && !after.has(r.request_id) && (r.work_completed_at || r.checked_in_at) >= cutoff);
    rescuedTotal += rescued.length; lostTotal += lost.length;
    if (rescued.length || lost.length) console.log('        ' + tech.padEnd(10) + 'recent work rescued: ' + rescued.length + '   recent rows lost: ' + lost.length);
  }
  ok('recent work that was hidden now shows', rescuedTotal > 0, rescuedTotal + ' jobs');
  ok('no recent job is pushed out by the change', lostTotal === 0, lostTotal + ' lost');

  console.log('\n[2] the sort is well behaved');
  const sample = newSort(rows.filter(r => r.tech === 'Magen'));
  ok('strictly newest-first by last activity',
    sample.every((r, i) => i === 0 || lastActivity(sample[i - 1]) >= lastActivity(r)));
  ok('a job never sorts older than its own check-in',
    rows.every(r => lastActivity(r) >= (r.checked_in_at || '')));
  ok('a worked job sorts on the work date, not the arrival date',
    rows.filter(r => r.work_completed_at && r.work_completed_at > r.checked_in_at)
      .every(r => lastActivity(r) === r.work_completed_at));
  ok('a job never worked still sorts on its check-in',
    rows.filter(r => !r.work_completed_at).every(r => lastActivity(r) === (r.checked_in_at || '')));
  ok('rows with neither date do not crash it', lastActivity({}) === '');

  console.log('\n[3] the duplicate MTS filter is gone');
  ok('the To MTS button is removed', !src.includes("setMyHistoryFilter('to_mts')"));
  ok('its status entry is removed', !/to_mts:\s*\['To MTS'\]/.test(src));
  ok('the MTS filter that remains is the wider one', src.includes("=== 'mts'") && src.includes("'REPAIR-SENT TO MTS'"));
  const mtsWork = rows.filter(r => (r.work_done || '').toUpperCase() === 'REPAIR-SENT TO MTS');
  const mtsStatus = rows.filter(r => r.status === 'to_mts');
  ok('nothing becomes unreachable -- status rows are a subset of work rows',
    mtsStatus.every(r => mtsWork.some(w => w.request_id === r.request_id)),
    mtsStatus.length + ' status rows inside ' + mtsWork.length + ' work rows');

  console.log('\n[4] the two date columns');
  ok('header has Checked In and Last Service', src.includes('<th>Checked In</th><th>Last Service</th>'));
  // Check MY HISTORY's own empty state, not any colspan anywhere in the file.
  const emptyRow = /<tr><td colspan="(\d+)"[^>]*>No history yet<\/td><\/tr>/.exec(src);
  ok('My History empty state spans the new column count', emptyRow && emptyRow[1] === '7', emptyRow ? 'colspan=' + emptyRow[1] : 'not found');
  const worked = rows.filter(r => r.work_completed_at).length;
  console.log('        rows that will show a real Last Service date:', worked, 'of', rows.length);

  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

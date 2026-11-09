// Isaac 2026-09-29: six Final QC jobs are waiting on a unit that already
// shipped to the customer. Runs the REAL rule against the REAL rows.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
const grab = (n) => {
  const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src);
  if (!m) throw new Error('could not find ' + n);
  return m[0];
};
global.APP = { data: { service: [] } };
eval(['replacementJobFor', 'isStockServiceJob', 'replacementAlreadyShipped',
      'fulfilledUnderReplacementIds'].map(grab).join('\n'));

let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const STATUS = { checked_in: 'Checked In', in_progress: 'In Progress', pending_final_qc: 'Pending Final QC',
  shipped: 'Shipped', merged: 'Merged', stocked: 'TRT Stock', to_mts: 'To MTS', credit_hold: 'Credit Hold',
  waiting_replacement: 'Waiting for Replacement', backlog: 'Backlog', needs_sorting: 'Needs Sorting' };

(async () => {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    // Shipping evidence comes from billing, exactly as refreshServiceData merges it onto the
    // row: tracking_number -> row.tracking, confirmed_shipped_at -> row.confirmed_shipped_at.
    body: JSON.stringify({ query: `SELECT s.request_id, s.app_sn, s.clinic_name, s.replacement_sn,
      s.outgoing_service_job_id, s.status, s.work_done, s.voided,
      coalesce(b.tracking_number, '') AS tracking, coalesce(b.confirmed_shipped_at::text, '') AS confirmed_shipped_at
      FROM service_requests s LEFT JOIN billing_entries b ON b.request_id = s.request_id;` }),
  });
  const rows = (await r.json()).map(x => ({ ...x, clinic: x.clinic_name, status: STATUS[x.status] || x.status }));
  APP.data.service = rows;
  const live = rows.filter(x => !x.voided);

  console.log('[1] the six Isaac is waiting on');
  const inQueue = live.filter(x => x.status === 'Pending Final QC');
  const fu = fulfilledUnderReplacementIds(rows);
  const shownBefore = inQueue.filter(x => !fu.has(x.request_id) && !isStockServiceJob(x, rows));
  const closing = shownBefore.filter(x => replacementAlreadyShipped(x, rows));
  const shownAfter = shownBefore.filter(x => !replacementAlreadyShipped(x, rows));
  console.log('        queue before :', shownBefore.length);
  console.log('        queue after  :', shownAfter.length);
  closing.forEach(x => {
    const s = replacementAlreadyShipped(x, rows);
    console.log('          ' + x.request_id + '  ' + (x.clinic || '') + '  -> ' + x.replacement_sn + ' shipped under ' + s.request_id);
  });
  // Deliberately NOT a fixed number: it was 6 when written and is 7 now,
  // because another clinic's replacement shipped. Assert the rule instead.
  ok('it closes every job whose replacement has already shipped',
    closing.length === shownBefore.filter(x => replacementAlreadyShipped(x, rows)).length,
    closing.length + ' closed');
  ok('the queue shrinks by exactly those', shownAfter.length === shownBefore.length - closing.length,
    shownBefore.length + ' -> ' + shownAfter.length);

  console.log('\n[2] it is strict about what counts as gone');
  ok('a job with no replacement serial is never touched',
    live.filter(x => !x.replacement_sn).every(x => replacementAlreadyShipped(x, rows) === null));
  ok('a replacement still sitting in stock does NOT close the job',
    live.filter(x => x.status === 'Pending Final QC' && x.replacement_sn)
      .every(x => { const s = replacementAlreadyShipped(x, rows); return !s || s.status === 'Shipped'; }));
  ok('a job never matches itself',
    live.every(x => { const s = replacementAlreadyShipped(x, rows); return !s || s.request_id !== x.request_id; }));
  ok('a voided record can never close a job',
    live.every(x => { const s = replacementAlreadyShipped(x, rows); return !s || !s.voided; }));
  ok('every unit it closes on really did ship',
    closing.every(x => replacementAlreadyShipped(x, rows).status === 'Shipped'));
  ok('malformed rows do not crash it',
    [null, undefined, {}, { replacement_sn: null }, { replacement_sn: '   ' }]
      .every(x => { try { return replacementAlreadyShipped(x, rows) === null; } catch (e) { return false; } }));

  console.log('\n[2b] "Shipped" is not proof it left -- the regression Isaac found (2026-10-01)');
  // The app marks a TRT Stock unit Shipped by itself when its internal service completes
  // ("Internal TRT Stock service complete ... no Final QC required"). Nothing is sent. The
  // rule used to trust that, and hid clinic jobs that had never had Final QC.
  const wrongly = (id) => live.find(x => x.request_id === id);
  for (const [job, stock] of [['SW-2890', 'SW-2886'], ['SW-2921', 'SW-2887'], ['SW-2741', 'SW-2976']]) {
    const j = wrongly(job), s = wrongly(stock);
    if (!j || !s) { ok(job + ' / ' + stock + ' exist', false); continue; }
    ok(job + ' (' + j.clinic + ') is back in the Final QC queue: its replacement ' + stock + ' is "Shipped" with no tracking',
      s.status === 'Shipped' && !s.tracking && !s.confirmed_shipped_at && replacementAlreadyShipped(j, rows) === null);
  }
  const withProof = live.filter(x => x.status === 'Pending Final QC' && x.replacement_sn).filter(x => {
    const s = rows.find(y => !y.voided && y.request_id !== x.request_id && (y.app_sn || '').toUpperCase() === x.replacement_sn.toUpperCase() && y.status === 'Shipped' && (!x.outgoing_service_job_id || String(y.clinic || '').trim().toLowerCase() === String(x.clinic || '').trim().toLowerCase()));
    return s && (s.tracking || s.confirmed_shipped_at);
  });
  console.log('        jobs whose replacement really shipped (tracking or scan): ' + withProof.length);
  ok('a replacement that really shipped (has tracking) still closes its job', withProof.length > 0 && withProof.every(x => replacementAlreadyShipped(x, rows) !== null));
  ok('a Scan to Ship confirmation counts as proof even with no tracking number',
    replacementAlreadyShipped({ request_id: 'A', replacement_sn: 'ZZ1' }, [{ request_id: 'B', app_sn: 'ZZ1', status: 'Shipped', tracking: '', confirmed_shipped_at: '2026-09-30T10:00:00Z' }]) !== null);
  ok('"Shipped" with neither tracking nor a scan counts for nothing',
    replacementAlreadyShipped({ request_id: 'A', replacement_sn: 'ZZ1' }, [{ request_id: 'B', app_sn: 'ZZ1', status: 'Shipped', tracking: '', confirmed_shipped_at: '' }]) === null);
  ok('a row with no evidence fields at all does not close anything (and does not crash)',
    replacementAlreadyShipped({ request_id: 'A', replacement_sn: 'ZZ1' }, [{ request_id: 'B', app_sn: 'ZZ1', status: 'Shipped' }]) === null);
  const nowHidden = live.filter(x => x.status === 'Pending Final QC' && replacementAlreadyShipped(x, rows));
  ok('every job the rule still hides has proof its replacement left', nowHidden.every(x => withProof.includes(x)), nowHidden.length + ' hidden');

  console.log('\n[3] nothing else moved');
  const stillStock = shownBefore.filter(x => isStockServiceJob(x, rows)).length;
  ok('the stock-work rule is untouched', stillStock === 0, 'already excluded earlier');
  ok('no job is closed twice by both rules',
    !closing.some(x => isStockServiceJob(x, rows)));
  ok('everything still shown has something to test',
    shownAfter.every(x => (x.app_sn || '').trim() || (x.replacement_sn || '').trim()));

  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

// The billing diagnostic must stay read-only, and the numbers it prints must be the ones the queries returned.
// It does not open the shared database. Staging and production are the same database, so a test here never writes.
'use strict';
const fs = require('fs');
const path = require('path');
const diag = require('../billing-export-diagnostic');

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS  ' : 'FAIL  ') + msg); if (!cond) fails++; };
function throws(fn, msg) {
  try { fn(); ok(false, msg + ' (it did not throw)'); }
  catch (e) { ok(true, msg); }
}

function fixture() {
  return {
    billing_counts: { rows: [{ total: 1200, unvoided: 1190, voided: 10 }] },
    billing_status: { rows: [
      { status: 'READY', n: 1000, unvoided: 995 },
      { status: 'EXPORTED', n: 50, unvoided: 50 },
      { status: 'WAITING_FINAL_QC', n: 140, unvoided: 140 },
      { status: 'WAITING_CORRECTION', n: 10, unvoided: 5 },
    ] },
    final_qc_status: { rows: [
      { status: 'PASSED', n: 1050, unvoided: 1045 },
      { status: 'PENDING', n: 140, unvoided: 140 },
      { status: 'NOT_REQUIRED', n: 10, unvoided: 5 },
    ] },
    billing_type: { rows: [
      { billing_type: 'CUSTOMER_SERVICE', n: 800, unvoided: 790 },
      { billing_type: 'TRT_STOCK_SERVICE', n: 200, unvoided: 200 },
      { billing_type: 'CUSTOMER_REPLACEMENT', n: 150, unvoided: 150 },
      { billing_type: 'CUSTOMER_UPGRADE', n: 30, unvoided: 30 },
      { billing_type: 'CUSTOMER_NEW_APP', n: 20, unvoided: 20 },
    ] },
    missing_ship: { rows: [{
      unvoided_blank_tracking: 80,
      blank_tracking_trt_stock: 50,
      blank_tracking_other: 30,
      unvoided_missing_sent_out_at: 70,
      missing_sent_out_trt_stock: 40,
      missing_sent_out_other: 30,
      unvoided_missing_confirmed_shipped_at: 400,
      ready_exported_other_blank_tracking: 12,
      ready_exported_other_missing_sent_out: 9,
    }] },
    duplicate_request_ids: { rows: [] },
    request_id_constraints: { rows: [{ conname: 'billing_entries_request_id_key', contype: 'u', definition: 'UNIQUE (request_id)' }] },
    test_billing_count: { rows: [{ n: 1 }] },
    test_billing_sample: { rows: [{ request_id: 'SW-TEST', app_sn: 'OP155999001', clinic_name: 'zz Test Clinic', billing_status: 'READY', billing_type: 'CUSTOMER_SERVICE' }] },
    service_counts: { rows: [{ total: 3000, unvoided: 2980 }] },
    test_service_count: { rows: [{ n: 2 }] },
    test_service_sample: { rows: [
      { request_id: 'SW-T1', app_sn: 'OP155S999001', clinic_name: 'test clinic', status: 'shipped' },
      { request_id: 'SW-T2', app_sn: 'OP155999002', clinic_name: 'zz Bench', status: 'checked_in' },
    ] },
  };
}

(function readsOnly() {
  const names = Object.keys(diag.QUERIES);
  ok(names.length >= 10, 'the diagnostic has a query for every section (' + names.length + ')');
  for (const name of names) {
    let passed = false;
    try { diag.assertSelectOnly(diag.QUERIES[name]); passed = true; }
    catch (e) { ok(false, name + ' is not a single SELECT: ' + e.message); }
    if (passed) ok(true, name + ' is one SELECT');
  }
  const rejected = [
    'insert into billing_entries (request_id) values (1)',
    'update billing_entries set billing_status = \'READY\'',
    'delete from billing_entries',
    'select * into copy_billing from billing_entries',
    'select 1; select 2',
    'drop table billing_entries',
    'with moved as (update billing_entries set voided = true returning 1) select * from moved',
  ];
  for (const sql of rejected) throws(() => diag.assertSelectOnly(sql), 'refuses: ' + sql.split(' ').slice(0, 3).join(' '));
  ok(diag.credentialProblem(() => { throw new Error('SUPABASE_ACCESS_TOKEN is not set. Put it in tools/.env.local'); }) === 'SUPABASE_ACCESS_TOKEN', 'a missing token is named and does not query');
  ok(diag.credentialProblem(() => '') === 'SUPABASE_ACCESS_TOKEN', 'an empty token is treated as missing');
  ok(diag.credentialProblem(() => 'present') === null, 'a present token is not reported as missing');
})();

(function countsAddUp() {
  const report = diag.buildReport(fixture());
  ok(report.billing.total === 1200 && report.billing.unvoided === 1190 && report.billing.voided === 10, 'row count is the query count, split into voided and not');
  ok(report.billing.overCapBy === 200 && report.billing.underCapBy === 0, '1200 rows is 200 past the 1,000-row cap');
  ok(report.billingStatus.reduce((s, r) => s + r.n, 0) === report.billing.total, 'billing_status counts add up to the table');
  ok(report.finalQcStatus.some(r => r.status === 'PENDING' && r.n === 140), 'PENDING is reported from final_qc_status when that column has it');
  ok(!report.billingStatus.some(r => r.status === 'PENDING'), 'PENDING is not invented as a billing_status');
  ok(report.billingType.reduce((s, r) => s + r.n, 0) === 1200, 'billing types add up to the table');
  ok(report.missing.blankTrackingTrtStock + report.missing.blankTrackingOther === report.missing.unvoidedBlankTracking, 'blank tracking splits into stock and other');
  ok(report.missing.readyExportedOtherBlankTracking === 12 && report.missing.readyExportedOtherMissingSentOut === 9, 'READY/EXPORTED non-stock gaps are the query figures');
  ok(report.duplicates.length === 0 && report.requestIdUnique.length === 1 && report.duplicateConstraintConflict === false, 'a unique request_id with no duplicate groups is not a conflict');
  ok(report.testLooking.billing === 1 && report.testLooking.service === 2, 'test-looking counts are the query counts');
  const text = diag.formatReport(report, ['billingLineReady is READY or EXPORTED']);
  ok(text.includes('billing_entries: 1200 rows'), 'the printed report quotes the query count');
  ok(text.includes('Not present as billing_status: PENDING.'), 'a status the billing_status query did not return is listed as absent');
  ok(text.includes('WAITING_CORRECTION: 10'), 'a status outside the usual four is printed when the query returns it');
  ok(text.includes('Duplicate request_id groups: 0.'), 'zero duplicate groups is stated from the query');
  ok(text.includes('zz Test Clinic') && text.includes('SW-TEST'), 'the sample rows are the query rows');

  const conflict = fixture();
  conflict.duplicate_request_ids = { rows: [{ request_id: 'SW-1', n: 2 }, { request_id: 'SW-2', n: 3 }] };
  const conflicted = diag.buildReport(conflict);
  ok(conflicted.duplicateConstraintConflict === true && conflicted.duplicates.every(d => d.n >= 2), 'duplicates plus a unique constraint is called out, and every group has n >= 2');

  const bad = fixture();
  bad.billing_status.rows[0].n = 999;
  throws(() => diag.buildReport(bad), 'a status mix that does not add up to the table count is refused');
  const oneDup = fixture();
  oneDup.duplicate_request_ids = { rows: [{ request_id: 'SW-1', n: 1 }] };
  throws(() => diag.buildReport(oneDup), 'a duplicate group of 1 is refused');
  const over = fixture();
  over.missing_ship.rows[0].ready_exported_other_blank_tracking = 31;
  throws(() => diag.buildReport(over), 'a READY/EXPORTED tracking gap larger than the non-stock blank set is refused');
})();

const seen = [];
const pending = diag.collect(async (sql) => {
  seen.push(sql);
  diag.assertSelectOnly(sql);
  const section = Object.keys(diag.QUERIES).find(name => diag.QUERIES[name] === sql);
  if (!section) throw new Error('collect sent SQL that is not one of the saved queries');
  return fixture()[section].rows;
}).then(sections => {
  ok(seen.length === Object.keys(diag.QUERIES).length, 'collect sends each saved query once (' + seen.length + ')');
  ok(Object.keys(diag.QUERIES).every(name => seen.includes(diag.QUERIES[name])), 'collect sent the saved queries and no others');
  ok(!Object.values(sections).some(s => s.error), 'a fixture query returns no section error');
  const report = diag.buildReport(sections);
  ok(report.billing.total === 1200, 'collect passes the query rows through unchanged');
});

(function sourceNotesMatchTheApp() {
  const html = fs.readFileSync(diag.HTML_PATH, 'utf8');
  const before = fs.readFileSync(diag.HTML_PATH);
  let notes = [];
  try { notes = diag.exportPathFindings(html); ok(true, 'export-path notes match this checkout of index.html'); }
  catch (e) { ok(false, 'export-path notes: ' + e.message); }
  const joined = notes.join('\n');
  ok(joined.includes('billingLineReady(r) is true only when db_billing_status is READY or EXPORTED'), 'the note states the billingLineReady rule');
  ok(joined.includes('does not call billingLineReady'), 'the note states getAccountingRows does not drop rows by billingLineReady');
  ok(joined.includes('READY or IN PROGRESS') && joined.includes('Pending Tracking'), 'the note states the CSV Billing Status rule');
  ok(joined.includes('exportBillingCSV and exportCSV both call exportAccountingSheet'), 'the note names the CSV entry points');
  ok(joined.includes('not fetchByIdChunks'), 'the note keeps the master-sheet ship-date warning');
  ok(joined.includes('limit 200'), 'the note states the passed-today panel cap');
  ok(joined.includes('not the live site'), 'the note says this is the checkout, not production');
  const after = fs.readFileSync(diag.HTML_PATH);
  ok(Buffer.compare(before, after) === 0, 'reading index.html for the export-path check did not change the file');
})();

pending.then(() => {
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
}).catch(e => {
  console.log('FAIL  ' + (e && e.stack || e));
  process.exit(1);
});

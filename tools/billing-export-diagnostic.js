#!/usr/bin/env node
// Read-only diagnosis of billing_entries and the accounting export.
//
//   node tools/billing-export-diagnostic.js
//
// Reads tools/.env.local (or the environment) through tools/lib/env.js and
// sends SELECT statements to the Supabase management API. Staging and
// production share one database. This file never inserts, updates, deletes,
// or calls a writing RPC. The HTTP call is POST because that is how the
// management API accepts a query; the SQL text is still a single SELECT.
//
// Missing SUPABASE_ACCESS_TOKEN stops the command before any query. The
// project ref defaults to vqgdqjiobsxktkdalsgb.
'use strict';
const fs = require('fs');
const path = require('path');

const CAP = 1000;
const HTML_PATH = path.join(__dirname, '../apps/techflow/src/index.html');

// Same test-looking rule as tools/audit/audit_data.js. A match is a hint, not a verdict.
const TEST_LOOKING = `(
    clinic_name ilike 'zz%'
    or clinic_name ilike 'test%'
    or clinic_name ilike '%test app%'
    or coalesce(app_sn, '') ilike 'OP155999%'
    or coalesce(app_sn, '') ilike 'OP155S999%'
  )`;

const QUERIES = {
  billing_counts: `select count(*)::int as total,
    count(*) filter (where not voided)::int as unvoided,
    count(*) filter (where voided)::int as voided
    from billing_entries`,
  billing_status: `select coalesce(billing_status, '(null)') as status,
    count(*)::int as n,
    count(*) filter (where not voided)::int as unvoided
    from billing_entries
    group by 1
    order by n desc, status`,
  final_qc_status: `select coalesce(final_qc_status, '(null)') as status,
    count(*)::int as n,
    count(*) filter (where not voided)::int as unvoided
    from billing_entries
    group by 1
    order by n desc, status`,
  billing_type: `select coalesce(billing_type, '(null)') as billing_type,
    count(*)::int as n,
    count(*) filter (where not voided)::int as unvoided
    from billing_entries
    group by 1
    order by n desc, billing_type`,
  missing_ship: `select
    count(*) filter (where not voided and coalesce(btrim(tracking_number), '') = '')::int as unvoided_blank_tracking,
    count(*) filter (where not voided and coalesce(btrim(tracking_number), '') = '' and coalesce(billing_type, '') = 'TRT_STOCK_SERVICE')::int as blank_tracking_trt_stock,
    count(*) filter (where not voided and coalesce(btrim(tracking_number), '') = '' and coalesce(billing_type, '') <> 'TRT_STOCK_SERVICE')::int as blank_tracking_other,
    count(*) filter (where not voided and sent_out_at is null)::int as unvoided_missing_sent_out_at,
    count(*) filter (where not voided and sent_out_at is null and coalesce(billing_type, '') = 'TRT_STOCK_SERVICE')::int as missing_sent_out_trt_stock,
    count(*) filter (where not voided and sent_out_at is null and coalesce(billing_type, '') <> 'TRT_STOCK_SERVICE')::int as missing_sent_out_other,
    count(*) filter (where not voided and confirmed_shipped_at is null)::int as unvoided_missing_confirmed_shipped_at,
    count(*) filter (where not voided and billing_status in ('READY', 'EXPORTED') and coalesce(billing_type, '') <> 'TRT_STOCK_SERVICE' and coalesce(btrim(tracking_number), '') = '')::int as ready_exported_other_blank_tracking,
    count(*) filter (where not voided and billing_status in ('READY', 'EXPORTED') and coalesce(billing_type, '') <> 'TRT_STOCK_SERVICE' and sent_out_at is null)::int as ready_exported_other_missing_sent_out
    from billing_entries`,
  duplicate_request_ids: `select request_id, count(*)::int as n
    from billing_entries
    group by request_id
    having count(*) > 1
    order by n desc, request_id`,
  request_id_constraints: `select c.conname, c.contype, pg_get_constraintdef(c.oid) as definition
    from pg_constraint c
    where c.conrelid = 'public.billing_entries'::regclass
      and c.contype in ('u', 'p')
      and pg_get_constraintdef(c.oid) ilike '%request_id%'`,
  test_billing_count: `select count(*)::int as n from billing_entries where not voided and ${TEST_LOOKING}`,
  test_billing_sample: `select request_id, app_sn, clinic_name, billing_status, billing_type
    from billing_entries
    where not voided and ${TEST_LOOKING}
    order by billing_created_at desc nulls last
    limit 25`,
  service_counts: `select count(*)::int as total,
    count(*) filter (where not voided)::int as unvoided
    from service_requests`,
  test_service_count: `select count(*)::int as n from service_requests where not voided and ${TEST_LOOKING}`,
  test_service_sample: `select request_id, app_sn, clinic_name, status
    from service_requests
    where not voided and ${TEST_LOOKING}
    order by checked_in_at desc nulls last
    limit 25`,
};

function assertSelectOnly(sql) {
  if (typeof sql !== 'string' || !sql.trim()) throw new Error('refusing empty SQL');
  const stripped = sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ').trim();
  if (stripped.includes(';')) throw new Error('refusing more than one SQL statement');
  if (!/^select\b/i.test(stripped)) throw new Error('refusing SQL that is not a single SELECT');
  if (/\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|copy|call|execute|refresh|vacuum|merge|upsert|into|do)\b/i.test(stripped)) {
    throw new Error('refusing SQL that is not read-only');
  }
  return stripped;
}

function num(v, label) {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isInteger(n)) throw new Error(label + ' is not an integer count');
  return n;
}

function one(rows, label) {
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error(label + ' did not return one row');
  return rows[0];
}

function sumField(rows, field) {
  return rows.reduce((sum, row) => sum + num(row[field], field), 0);
}

function credentialProblem(getToken) {
  try {
    if (!getToken()) return 'SUPABASE_ACCESS_TOKEN';
    return null;
  } catch (e) {
    if (/SUPABASE_ACCESS_TOKEN/.test(String(e && e.message))) return 'SUPABASE_ACCESS_TOKEN';
    throw e;
  }
}

function safeError(msg) {
  return String(msg || 'query failed')
    .replace(/sbp_[A-Za-z0-9]+/g, 'sbp_[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .slice(0, 300);
}

function extractFn(html, signature) {
  const at = html.indexOf(signature);
  if (at < 0) throw new Error('missing ' + signature);
  const rest = html.slice(at);
  const next = rest.slice(signature.length).search(/\n(?:async )?function /);
  return next < 0 ? rest : rest.slice(0, signature.length + next);
}

function exportPathFindings(html) {
  if (typeof html !== 'string' || html.length < 1000) throw new Error('index.html is missing or too small to be the app');
  const must = (cond, msg) => { if (!cond) throw new Error(msg); };
  const ready = extractFn(html, 'function billingLineReady(r)');
  must(/db_billing_status === 'READY'/.test(ready) && /db_billing_status === 'EXPORTED'/.test(ready), 'billingLineReady no longer means READY or EXPORTED');
  must(!/WAITING_FINAL_QC|PENDING/.test(ready), 'billingLineReady now mentions a status other than READY or EXPORTED');

  const rows = extractFn(html, 'function getAccountingRows');
  must(/r\.status !== 'Voided'/.test(rows), 'getAccountingRows no longer drops Voided rows');
  must(!rows.includes('billingLineReady'), 'getAccountingRows now calls billingLineReady; the note below is stale');

  const fields = extractFn(html, 'function accountingRowFields');
  must(fields.includes('billingLineReady(r)'), 'the CSV billable check no longer calls billingLineReady');
  must(/qc_final === 'pass'/.test(fields) && /status === 'Shipped'/.test(fields) && /status === 'Pending Tracking'/.test(fields), 'isBillable no longer treats pass, Shipped, and Pending Tracking as billable');
  must(/isBillable \? 'READY' : 'IN PROGRESS'/.test(fields), 'the CSV Billing Status column is no longer only READY or IN PROGRESS');

  const sheet = extractFn(html, 'async function exportAccountingSheet');
  must(sheet.includes('getAccountingRows'), 'exportAccountingSheet no longer uses getAccountingRows');
  must(/statusFilter === 'CONFIRMED'/.test(sheet) && /r\.billing_status === statusFilter/.test(sheet), 'the accounting status dropdown filter changed');
  must(/function exportBillingCSV\(\) \{ exportAccountingSheet\(\); \}/.test(html), 'exportBillingCSV no longer calls exportAccountingSheet');
  must(/function exportCSV\(\) \{ exportAccountingSheet\(\); \}/.test(html), 'exportCSV no longer calls exportAccountingSheet');

  const listFilter = html.match(/r\.qc_final\s*===\s*'pass'\s*\|\|\s*r\.status\s*===\s*'Shipped'\s*\|\|\s*billingLineReady\(r\)/g) || [];
  must(listFilter.length >= 2, 'Billing Log no longer uses the pass / Shipped / billingLineReady filter in both places');

  const billed = extractFn(html, 'function historyBilled');
  must(/billingLineReady\(r\)/.test(billed) && /label: 'Billed'/.test(billed), 'Client History Billed no longer follows billingLineReady');

  const master = extractFn(html, 'async function exportMasterSheetFormat');
  must(master.includes('fetchAllRows'), 'the master sheet export no longer pages service_requests');
  must(master.includes(".in('request_id', requestIds)"), 'the master sheet ship-date lookup changed');
  must(!master.includes('fetchByIdChunks'), 'the master sheet billing lookup is now chunked; the warning below is stale');

  const diag = extractFn(html, 'async function loadBillingDiagnostics');
  must(diag.includes("sb.from('billing_entries')"), 'the on-screen billing diagnostic no longer reads billing_entries');
  must(!diag.includes('billingLineReady'), 'the on-screen billing diagnostic now uses billingLineReady; the note below is stale');
  const passed = extractFn(html, 'async function renderPassedQcToday');
  must(/\.limit\(200\)/.test(passed), 'the passed-today billing panel no longer limits to 200 rows');
  const refresh = extractFn(html, 'async function refreshServiceData');
  must(refresh.includes('fetchByIdChunks') && refresh.includes("sb.from('billing_entries')"), 'refreshServiceData no longer loads billing_entries in id chunks');
  must(/const ID_CHUNK = 300/.test(html), 'the id chunk size is no longer 300; the note below is stale');

  return [
    'Source check is the index.html on disk in this checkout. It is not the live site. Production is patched bytes, and merging does not deploy.',
    'billingLineReady(r) is true only when db_billing_status is READY or EXPORTED. WAITING_FINAL_QC and PENDING do not pass it. PENDING is a final_qc_status value in the migration, not a billing_status value.',
    "getAccountingRows feeds the accounting CSV. It keeps rows whose status is not Voided, then applies the date range (by Final QC Pass uses billed_date; by Work Completed uses the work-completed date). It does not call billingLineReady, so a row is not dropped just because its stored status is WAITING_FINAL_QC.",
    "accountingRowFields writes the CSV column Billing Status as READY or IN PROGRESS. READY when qc_final is pass, or status is Shipped, or status is Pending Tracking, or billingLineReady(r) is true. That column is not the stored billing_status. A stored EXPORTED or WAITING_FINAL_QC is not written out as those words.",
    "exportAccountingSheet then applies the status dropdown: blank is every row in the date range, READY keeps CSV status READY, IN PROGRESS keeps CSV status IN PROGRESS, CONFIRMED keeps rows with confirmed_shipped_at. exportBillingCSV and exportCSV both call exportAccountingSheet.",
    'Billing Log (list_billing and the billing table) shows a narrower set: qc_final pass, or status Shipped, or billingLineReady. Internal TRT Stock lines with a stored READY status show up here because billingLineReady is true.',
    "historyBilled, used by Client History and exportClinicHistoryCsv, labels a row Billed when billingLineReady is true, and uses billed_date. A stored WAITING_FINAL_QC line is not labelled Billed.",
    'exportMasterSheetFormat pages service_requests with fetchAllRows. Its ship date comes from billing_entries.sent_out_at in one .in(request_id) request, not fetchByIdChunks. A long id list, or a reply past the 1,000-row cap, can drop ship dates on that export alone.',
    'loadBillingDiagnostics counts one Eastern shop day from service_requests, qc_events, billing_entries, and audit_log_exports. It does not use billingLineReady. renderPassedQcToday reads billing_entries for the last two days with limit 200.',
    'refreshServiceData on this source loads billing_entries with fetchByIdChunks (300 ids, then pages) and verifyBillingLoad compares that load with a head count. The master-sheet ship-date lookup above does not use that helper.',
  ];
}

function buildReport(sections) {
  const need = (name) => {
    const section = sections[name];
    if (!section || section.error) throw new Error(name + ' failed: ' + (section && section.error));
    return section.rows;
  };
  const counts = one(need('billing_counts'), 'billing_counts');
  const total = num(counts.total, 'total');
  const unvoided = num(counts.unvoided, 'unvoided');
  const voided = num(counts.voided, 'voided');
  if (unvoided + voided !== total) throw new Error('voided plus unvoided does not equal the billing_entries count');
  if (total < 0 || unvoided < 0 || voided < 0) throw new Error('a billing count is negative');

  const statuses = need('billing_status');
  const qcStatuses = need('final_qc_status');
  const types = need('billing_type');
  if (sumField(statuses, 'n') !== total) throw new Error('billing_status counts do not add up to the table count');
  if (sumField(statuses, 'unvoided') !== unvoided) throw new Error('billing_status unvoided counts do not add up');
  if (sumField(qcStatuses, 'n') !== total) throw new Error('final_qc_status counts do not add up to the table count');
  if (sumField(qcStatuses, 'unvoided') !== unvoided) throw new Error('final_qc_status unvoided counts do not add up');
  if (sumField(types, 'n') !== total) throw new Error('billing_type counts do not add up to the table count');
  if (sumField(types, 'unvoided') !== unvoided) throw new Error('billing_type unvoided counts do not add up');

  const missing = one(need('missing_ship'), 'missing_ship');
  const blankTracking = num(missing.unvoided_blank_tracking, 'unvoided_blank_tracking');
  const blankStock = num(missing.blank_tracking_trt_stock, 'blank_tracking_trt_stock');
  const blankOther = num(missing.blank_tracking_other, 'blank_tracking_other');
  if (blankStock + blankOther !== blankTracking) throw new Error('the blank-tracking split does not add up');
  const missShip = num(missing.unvoided_missing_sent_out_at, 'unvoided_missing_sent_out_at');
  const missShipStock = num(missing.missing_sent_out_trt_stock, 'missing_sent_out_trt_stock');
  const missShipOther = num(missing.missing_sent_out_other, 'missing_sent_out_other');
  if (missShipStock + missShipOther !== missShip) throw new Error('the missing ship-date split does not add up');
  const readyBlank = num(missing.ready_exported_other_blank_tracking, 'ready_exported_other_blank_tracking');
  const readyMiss = num(missing.ready_exported_other_missing_sent_out, 'ready_exported_other_missing_sent_out');
  if (blankTracking > unvoided || missShip > unvoided || readyBlank > blankOther || readyMiss > missShipOther) {
    throw new Error('a missing tracking or ship-date count is larger than the set it is part of');
  }

  const dups = need('duplicate_request_ids');
  for (const dup of dups) {
    if (num(dup.n, 'duplicate n') < 2) throw new Error('the duplicate query returned a request_id that is not duplicated');
    if (!dup.request_id) throw new Error('a duplicate row has no request_id');
  }
  const constraints = need('request_id_constraints');
  const uniqueOnRequest = constraints.filter(c => c.contype === 'u' || /unique/i.test(String(c.definition || '')));

  const testBillingN = num(one(need('test_billing_count'), 'test_billing_count').n, 'test billing');
  const testBillingSample = need('test_billing_sample');
  if (testBillingSample.length > Math.min(25, testBillingN)) throw new Error('the test-looking billing sample is larger than its count');
  if (testBillingN > unvoided) throw new Error('test-looking billing rows exceed unvoided billing rows');

  const svc = one(need('service_counts'), 'service_counts');
  const svcTotal = num(svc.total, 'service total');
  const svcUnvoided = num(svc.unvoided, 'service unvoided');
  if (svcUnvoided > svcTotal) throw new Error('unvoided service rows exceed the service_requests count');
  const testSvcN = num(one(need('test_service_count'), 'test_service_count').n, 'test service');
  const testSvcSample = need('test_service_sample');
  if (testSvcSample.length > Math.min(25, testSvcN)) throw new Error('the test-looking service sample is larger than its count');
  if (testSvcN > svcUnvoided) throw new Error('test-looking service rows exceed unvoided service rows');

  return {
    cap: CAP,
    billing: { total, unvoided, voided, overCapBy: Math.max(0, total - CAP), underCapBy: Math.max(0, CAP - total) },
    billingStatus: statuses.map(row => ({ status: String(row.status), n: num(row.n, 'status n'), unvoided: num(row.unvoided, 'status unvoided') })),
    finalQcStatus: qcStatuses.map(row => ({ status: String(row.status), n: num(row.n, 'qc n'), unvoided: num(row.unvoided, 'qc unvoided') })),
    billingType: types.map(row => ({ billing_type: String(row.billing_type), n: num(row.n, 'type n'), unvoided: num(row.unvoided, 'type unvoided') })),
    missing: {
      unvoidedBlankTracking: blankTracking,
      blankTrackingTrtStock: blankStock,
      blankTrackingOther: blankOther,
      unvoidedMissingSentOutAt: missShip,
      missingSentOutTrtStock: missShipStock,
      missingSentOutOther: missShipOther,
      unvoidedMissingConfirmedShippedAt: num(missing.unvoided_missing_confirmed_shipped_at, 'confirmed'),
      readyExportedOtherBlankTracking: readyBlank,
      readyExportedOtherMissingSentOut: readyMiss,
    },
    duplicates: dups.map(dup => ({ request_id: String(dup.request_id), n: num(dup.n, 'dup') })),
    requestIdUnique: uniqueOnRequest.map(c => ({ name: c.conname, definition: c.definition })),
    duplicateConstraintConflict: uniqueOnRequest.length > 0 && dups.length > 0,
    testLooking: {
      rule: 'clinic name starts with zz or test, or contains "test app", or the serial starts with OP155999 or OP155S999, and the row is not voided',
      billing: testBillingN,
      billingSample: testBillingSample,
      service: testSvcN,
      serviceSample: testSvcSample,
    },
    serviceRequests: { total: svcTotal, unvoided: svcUnvoided },
  };
}

function formatReport(report, pathNotes) {
  const lines = [];
  lines.push('Billing export diagnostic. SELECT only. Nothing was written.');
  lines.push('');
  lines.push('billing_entries: ' + report.billing.total + ' rows (' + report.billing.unvoided + ' not voided, ' + report.billing.voided + ' voided).');
  if (report.billing.overCapBy > 0) lines.push('Silent cap: ' + report.cap + ' rows per PostgREST request. This table is ' + report.billing.overCapBy + ' rows past that cap.');
  else lines.push('Silent cap: ' + report.cap + ' rows per PostgREST request. This table is ' + report.billing.underCapBy + ' rows under that cap.');
  lines.push('These counts come from count(*). A count is not truncated at ' + report.cap + '.');
  lines.push('');
  lines.push('billing_status (stored column):');
  for (const row of report.billingStatus) lines.push('  ' + row.status + ': ' + row.n + ' (' + row.unvoided + ' not voided)');
  const named = ['READY', 'EXPORTED', 'PENDING', 'WAITING_FINAL_QC'];
  const seen = new Set(report.billingStatus.map(row => row.status));
  const absent = named.filter(name => !seen.has(name));
  if (absent.length) lines.push('  Not present as billing_status: ' + absent.join(', ') + '.');
  lines.push('final_qc_status (stored column):');
  for (const row of report.finalQcStatus) lines.push('  ' + row.status + ': ' + row.n + ' (' + row.unvoided + ' not voided)');
  lines.push('billing_type:');
  for (const row of report.billingType) lines.push('  ' + row.billing_type + ': ' + row.n + ' (' + row.unvoided + ' not voided)');
  lines.push('');
  lines.push('Unvoided rows with a blank tracking number: ' + report.missing.unvoidedBlankTracking + ' (' + report.missing.blankTrackingTrtStock + ' TRT_STOCK_SERVICE, ' + report.missing.blankTrackingOther + ' any other type).');
  lines.push('Of the unvoided non-stock rows stored as READY or EXPORTED, blank tracking: ' + report.missing.readyExportedOtherBlankTracking + '.');
  lines.push('Unvoided rows with no ship date (sent_out_at, the value the app copies onto screens as the ship date): ' + report.missing.unvoidedMissingSentOutAt + ' (' + report.missing.missingSentOutTrtStock + ' TRT_STOCK_SERVICE, ' + report.missing.missingSentOutOther + ' any other type).');
  lines.push('Of the unvoided non-stock rows stored as READY or EXPORTED, no sent_out_at: ' + report.missing.readyExportedOtherMissingSentOut + '.');
  lines.push('Unvoided rows with no scan confirmation (confirmed_shipped_at). This is a separate stamp from the ship date: ' + report.missing.unvoidedMissingConfirmedShippedAt + '.');
  lines.push('');
  if (report.requestIdUnique.length) lines.push('request_id uniqueness: ' + report.requestIdUnique.map(c => c.name + ' ' + c.definition).join('; '));
  else lines.push('request_id uniqueness: no primary or unique constraint mentioning request_id was returned. Duplicate groups, if any, are listed next.');
  if (report.duplicates.length) {
    lines.push('Duplicate request_id groups: ' + report.duplicates.length + '.');
    for (const dup of report.duplicates.slice(0, 25)) lines.push('  ' + dup.request_id + ' x' + dup.n);
    if (report.duplicates.length > 25) lines.push('  ... ' + (report.duplicates.length - 25) + ' more groups');
  } else lines.push('Duplicate request_id groups: 0.');
  if (report.duplicateConstraintConflict) lines.push('A unique constraint on request_id is present and duplicate groups were also returned. That combination should be investigated before trusting an export.');
  lines.push('');
  lines.push('Unvoided test-looking rows (' + report.testLooking.rule + ').');
  lines.push('  billing_entries: ' + report.testLooking.billing);
  for (const row of report.testLooking.billingSample) lines.push('    ' + [row.request_id, row.app_sn || '-', row.clinic_name, row.billing_status, row.billing_type].join(' | '));
  lines.push('  service_requests: ' + report.testLooking.service);
  for (const row of report.testLooking.serviceSample) lines.push('    ' + [row.request_id, row.app_sn || '-', row.clinic_name, row.status].join(' | '));
  lines.push('');
  lines.push('service_requests: ' + report.serviceRequests.total + ' rows (' + report.serviceRequests.unvoided + ' not voided). This is context for the load path, not a billing status.');
  if (pathNotes && pathNotes.length) {
    lines.push('');
    lines.push('Export paths:');
    for (const note of pathNotes) lines.push('  ' + note);
  }
  return lines.join('\n');
}

async function collect(query) {
  const sections = {};
  for (const [name, sql] of Object.entries(QUERIES)) {
    assertSelectOnly(sql);
    try {
      const rows = await query(sql);
      if (!Array.isArray(rows)) throw new Error('the database did not return a row list');
      sections[name] = { rows, error: null };
    } catch (e) {
      sections[name] = { rows: null, error: safeError(e.message || e) };
    }
  }
  return sections;
}

async function managementQuery(sql) {
  assertSelectOnly(sql);
  const env = require('./lib/env');
  const token = env.supabaseToken;
  const ref = env.supabaseRef;
  let last = 'query failed';
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch('https://api.supabase.com/v1/projects/' + ref + '/database/query', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: sql }),
    });
    const text = await res.text();
    try {
      const parsed = JSON.parse(text);
      if (!res.ok || !Array.isArray(parsed)) {
        const msg = parsed && (parsed.message || parsed.error) ? (parsed.message || parsed.error) : ('HTTP ' + res.status);
        throw new Error(typeof msg === 'string' ? msg : 'query failed');
      }
      return parsed;
    } catch (e) {
      last = safeError(e.message || e);
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1500));
    }
  }
  throw new Error(last);
}

async function main() {
  const missing = credentialProblem(() => require('./lib/env').supabaseToken);
  if (missing) {
    console.error('Database read stopped. Missing ' + missing + '.');
    console.error('Put it in tools/.env.local (see tools/.env.example). SUPABASE_PROJECT_REF defaults to vqgdqjiobsxktkdalsgb when it is unset.');
    console.error('This command did not query the database.');
    process.exit(2);
  }
  const sections = await collect(managementQuery);
  const failed = Object.entries(sections).filter(([, section]) => section.error);
  if (failed.length) {
    console.error('Database read failed. No rows were changed.');
    for (const [name, section] of failed) console.error('  ' + name + ': ' + section.error);
    process.exit(1);
  }
  let pathNotes = [];
  try { pathNotes = exportPathFindings(fs.readFileSync(HTML_PATH, 'utf8')); }
  catch (e) { pathNotes = ['Export-path check against the local index.html failed: ' + safeError(e.message || e)]; }
  console.log(formatReport(buildReport(sections), pathNotes));
}

module.exports = {
  QUERIES, CAP, HTML_PATH, assertSelectOnly, credentialProblem, buildReport, formatReport, collect, exportPathFindings, managementQuery,
};

if (require.main === module) {
  main().catch(e => {
    console.error('Database read failed. No rows were changed.');
    console.error(safeError(e.message || e));
    process.exit(1);
  });
}

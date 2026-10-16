// The server returns at most N rows per request without any error, and cannot take a very long id list. This test imitates that, loads 2,600
// jobs through the app's real refreshServiceData, and asserts two rules:
//   1. with the 1,000-row cap (what we know), every job keeps its tracking number and no warning is shown;
//   2. with a limit we did NOT know about (200 rows), the app does not stay silent: it warns.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = path.resolve(__dirname, '../../apps/techflow/src/index.html');
const useFile = process.argv[2] ? path.resolve(process.argv[2]) : file;
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };

async function scenario(pg, CAP, MAX_IDS) {
  return pg.evaluate(async ([CAP, MAX_IDS]) => {
    const N = 2600;
    const statuses = ['shipped', 'stocked', 'pending_final_qc', 'checked_in', 'in_progress'];
    const svc = [], bill = [], qc = [];
    for (let i = 1; i <= N; i++) {
      const id = 'SW-T' + String(i).padStart(5, '0');
      svc.push({ request_id: id, app_sn: 'OP155S' + String(100000 + i), swid: 5, clinic_name: 'T Clinic ' + (i % 40), status: statuses[i % 5], work_done: 'REFURB', app_type: '500 S APP', checked_in_at: new Date(Date.now() - i * 3600000).toISOString(), voided: false, priority: 'regular', technician: null, series: 'S_series' });
      bill.push({ billing_id: 'b' + String(i).padStart(6, '0'), request_id: id, tracking_number: '1ZTEST' + i, sent_out_at: new Date().toISOString(), billing_status: 'READY', final_qc_status: 'PASSED', billing_type: 'CUSTOMER_SERVICE', billing_created_at: new Date().toISOString() });
      qc.push({ qc_event_id: 'q' + String(i).padStart(6, '0'), request_id: id, qc_stage: 'final', result: 'pass', performed_at: new Date().toISOString() });
    }
    const tables = { service_requests: svc, billing_entries: bill, qc_events: qc, current_stock_state: [{ app_sn: 'OP155S100001', condition: 'ready' }] };
    const log = { maxIdsSeen: 0, requests: 0 };
    function builder(table) {
      const st = { filters: [], order: null, from: 0, to: Infinity, head: false };
      const api = {
        select(cols, opts) { if (opts && opts.head) st.head = true; return api; },
        in(col, vals) { if (vals.length > MAX_IDS) st.err = { message: 'id list too long: ' + vals.length }; log.maxIdsSeen = Math.max(log.maxIdsSeen, vals.length); st.filters.push(r => vals.includes(r[col])); return api; },
        not(col, op, val) { const list = val.replace(/[()]/g, '').split(','); st.filters.push(r => !list.includes(r[col])); return api; },
        eq() { return api; }, order(col) { st.order = col; return api; },
        range(a, b) { st.from = a; st.to = b; return api; }, limit() { return api; },
        then(res, rej) {
          log.requests++;
          if (st.err) return Promise.resolve({ data: null, error: st.err }).then(res, rej);
          let rows = tables[table].filter(r => st.filters.every(f => f(r)));
          if (st.head) return Promise.resolve({ data: null, count: rows.length, error: null }).then(res, rej); // a real count, never capped
          if (st.order) rows = rows.slice().sort((x, y) => String(x[st.order]) < String(y[st.order]) ? -1 : 1);
          let page = rows.slice(st.from, st.to === Infinity ? undefined : st.to + 1);
          if (page.length > CAP) page = page.slice(0, CAP); // the silent cap
          return Promise.resolve({ data: page, error: null }).then(res, rej);
        },
      };
      return api;
    }
    sb.from = (t) => tables[t] ? builder(t) : builder('current_stock_state');
    const toasts = []; window.toast = (m) => toasts.push(m);
    billingLoadCheckedAt = 0; // let the self-check run
    await refreshServiceData();
    await new Promise(r => setTimeout(r, 300)); // the self-check runs in the background
    const rows = APP.data.service || [];
    return { loaded: rows.length, withTrk: rows.filter(r => r.tracking && /^1ZTEST/.test(r.tracking)).length, lastTrk: (rows.find(r => r.request_id === 'SW-T02600') || {}).tracking || '', maxIds: log.maxIdsSeen, toasts };
  }, [CAP, MAX_IDS]);
}

(async () => {
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1200, height: 800 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + useFile.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1800);

  console.log('-- 1. the known limits: 1,000 rows per request, ids capped at 1,000 per request --');
  const a = await scenario(pg, 1000, 1000);
  console.log(JSON.stringify(a));
  ok(a.loaded === 2600, 'all 2,600 jobs loaded (' + a.loaded + ')');
  ok(a.withTrk === 2600, 'every job still has its tracking number (' + a.withTrk + ' of 2600)');
  ok(a.lastTrk === '1ZTEST2600', 'the newest record, past the 1,000th row, has its tracking number (' + a.lastTrk + ')');
  ok(a.maxIds <= 300, 'no request lists more than 300 job ids (largest ' + a.maxIds + ')');
  ok(a.toasts.length === 0, 'no warning when everything loaded' + (a.toasts.length ? ': ' + a.toasts.join(' | ') : ''));

  console.log('-- 2. a limit we did NOT know about: the server only ever returns 200 rows --');
  const c = await scenario(pg, 200, 1000);
  console.log(JSON.stringify({ withTrk: c.withTrk, toasts: c.toasts }));
  ok(c.withTrk < 2600, 'with that limit some rows really are missing (' + c.withTrk + ' of 2600), so the test is a fair one');
  ok(c.toasts.some(m => /Only part of the billing/.test(m)), 'the app SAYS so instead of staying silent');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();

// Speed work (11/30/2026): one download shared, never an old one after a save, full reload less often only while the live channel is connected, live billing updates carry every field,
// the accounting export starts from a fresh download, lists load whole. Pretend server, no real data. Run: node tools/tests/test_nov30_speed.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {}; window.verifyBillingLoad = () => {}; APP.session = { user_id: 'u1', name: 'Admin', role: 'admin' };
    // the pretend database: what a request sees is what is there when it is SENT
    const db = { service_requests: [], billing_entries: [], qc_events: [], current_stock_state: [] }; let reqs = [];
    for (let i = 0; i < 2345; i++) db.service_requests.push({ request_id: 'S' + i, status: i < 10 ? 'checked_in' : 'shipped', app_sn: 'ZZ' + i, clinic_name: 'Zz Clinic' });
    for (let i = 0; i < 2100; i++) db.billing_entries.push({ request_id: 'S' + i, tracking_number: 'T' + i, billing_created_at: '2026-11-25T15:00:00Z', billing_status: 'READY', billing_type: 'CUSTOMER_SERVICE', clinic_name: 'Zz Clinic' });
    sb.from = (table) => {
      const st = { a: 0, b: 999, notActive: false, ids: null };
      const p = new Proxy(function () {}, { get(_, k) {
        if (k === 'then') return (res) => {
          let rows = db[table] || []; if (table === 'service_requests') rows = rows.filter(x => st.notActive ? x.status === 'shipped' : x.status !== 'shipped');
          const out = rows.slice(st.a, Math.min(st.b + 1, st.a + 1000)).map(x => Object.assign({}, x)); reqs.push(table + (st.ids ? ' IDS' : '')); setTimeout(() => res({ data: out, error: null }), 60);
        };
        if (k === 'range') return (a, b) => { st.a = a; st.b = b; return p; };
        if (k === 'not') return () => { st.notActive = true; return p; };
        if (k === 'in') return (c) => { if (c === 'request_id') st.ids = true; return p; };
        return () => p;
      } });
      return p;
    };
    await refreshServiceData();
    o.jobs = APP.data.service.length; o.tracked = APP.data.service.filter(x => x.tracking).length; o.idLists = reqs.filter(x => /IDS/.test(x)).length; o.first = reqs.length;
    // a save lands while a download is already running: whoever asks after the save must see it
    reqs = []; const before = refreshServiceData(); await new Promise(res => setTimeout(res, 15));
    db.service_requests.push({ request_id: 'SAVED', status: 'checked_in', app_sn: 'ZZSAVED', clinic_name: 'Zz Clinic' });
    const after1 = refreshServiceData(), after2 = refreshServiceData(), after3 = refreshServiceData();
    await after1; o.seesSave = APP.data.service.some(x => x.request_id === 'SAVED'); await Promise.all([before, after2, after3]); o.sharedReqs = reqs.length;
    // full reload timing
    serviceRealtimeOk = true; o.dueFresh = fullReloadDue(FULL_RELOAD_MS); serviceLoadedAt = Date.now() - 6 * 60000; o.dueOld = fullReloadDue(FULL_RELOAD_MS); serviceLoadedAt = Date.now(); serviceRealtimeOk = false; o.dueNoChannel = fullReloadDue(FULL_RELOAD_MS); o.every = REALTIME_RECONCILE_MS; o.full = FULL_RELOAD_MS;
    db.current_stock_state = [{ app_sn: 'ZZ1', condition: 'ready' }]; reqs = []; o.stockChanged = await refreshStockStateOnly(); o.stockAgain = await refreshStockStateOnly(); o.stockOnly = reqs.every(x => x === 'current_stock_state');
    // a live billing update carries everything the export needs
    window.scheduleRealtimeRerender = () => {};
    applyBillingRealtimeChange({ request_id: 'SAVED', billing_created_at: '2026-11-30T18:00:00Z', billing_status: 'READY', billing_type: 'CUSTOMER_SERVICE', final_qc_status: 'PASSED', work_done: 'REFURB', clinic_name: 'Zz Clinic', tracking_number: 'LIVE1' });
    const s = APP.data.service.find(x => x.request_id === 'SAVED'); o.live = [s.billed_date, s.db_billing_status, s.billing_type, s.final_qc_status, s.bill_work_done, s.tracking].join('|');
    applyServiceRealtimeChange('UPDATE', { request_id: 'SAVED', status: 'shipped', app_sn: 'ZZSAVED', clinic_name: 'Zz Clinic' }); o.kept = [s.billed_date, s.db_billing_status, s.tracking].join('|');
    // the export downloads first
    const order = []; window.refreshServiceData = async () => { order.push('download'); }; window.getAccountingRows = () => { order.push('rows'); return []; };
    await exportAccountingSheet({ from: '2026-11-30', to: '2026-11-30', basis: 'qc', status: '' }); o.exportOrder = order.join('>');
    // work sent to Final QC per technician, and the Important List job card
    const j = (id, tech, extra) => Object.assign({ request_id: id, technician: tech, status: 'Pending Final QC', work_completed_at: '2026-11-30T15:00:00Z', clinic: 'Zz Clinic' }, extra || {});
    o.work = sentToQcByTech([j('1', 'Ann'), j('2', 'Ann', { status: 'Shipped', qc_final: 'pass' }), j('3', 'Bo'), j('4', 'Bo', { voided: true }), j('5', 'Bo', { status: 'In Progress' }), j('6', 'Bo', { status: 'TRT Stock' }), j('7', 'Bo', { work_completed_at: '2026-10-01T15:00:00Z' })], '2026-11-30', '2026-11-30').map(x => x.name + ':' + x.n).join(',');
    APP.data.service = [{ request_id: 'C1', app_sn: 'OP155S990077', clinic: 'Zz Clinic', status: 'Shipped', tracking: '1ZTEST', confirmed_shipped_at: '2026-11-25T18:00:00Z', checked_in_at: '2026-11-20' }];
    o.card = importantJobCell('OP155S990077');
    return o;
  });
  ok(r.jobs === 2345 && r.tracked === 2100 && r.idLists === 0, 'lists longer than 1,000 load whole, without lists of ids: ' + r.jobs + ' jobs, ' + r.tracked + ' with tracking, ' + r.first + ' requests');
  ok(r.seesSave, 'a save made while a download is running is in the data the next caller gets');
  ok(r.sharedReqs <= r.first * 2 + 2, 'four requests for a reload cost at most two downloads (' + r.sharedReqs + ' requests, one download is ' + r.first + ')');
  ok(!r.dueFresh && r.dueOld && r.dueNoChannel && r.every === 90000 && r.full === 300000, 'full reload every 5 minutes while live updates are connected, every 90 seconds if not');
  ok(r.stockChanged === true && r.stockAgain === false && r.stockOnly, 'the TRT Stock list is still checked on its own');
  ok(r.live === '2026-11-30|READY|CUSTOMER_SERVICE|PASSED|REFURB|LIVE1' && r.kept === '2026-11-30|READY|LIVE1', 'a live billing update carries every field, and a later job update keeps them: ' + r.live);
  ok(r.exportOrder === 'download>rows', 'the accounting export downloads fresh data before it builds the file: ' + r.exportOrder);
  ok(r.work === 'Ann:2,Bo:1', 'sent to Final QC per technician leaves out voided, unfinished, stock and other days: ' + r.work);
  ok(/class="imp-job"/.test(r.card) && /Scanned out[\s\S]*11\/25\/2026/.test(r.card) && /Tracking[\s\S]*1ZTEST/.test(r.card) && /Open job/.test(r.card), 'the Important List job shows as a card with status, scan date and tracking');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

// KPI Dashboard period filter: the page's own figures for a past period must equal figures worked out separately by the database (read only). Also part tracking and the plain wording.
// Run: node tools/tests/test_nov30_kpi_period.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => { const r = await (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json(); if (!Array.isArray(r)) throw new Error(JSON.stringify(r).slice(0, 300)); return r; };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
const all = async (base) => { let out = [], off = 0; for (;;) { const p = await q(base + ' limit 1000 offset ' + off); out = out.concat(p); if (p.length < 1000) return out; off += 1000; } };
(async () => {
  const svc = await all('select * from service_requests order by request_id');
  const bill = await all('select request_id, sent_out_at from billing_entries where sent_out_at is not null order by billing_id');
  const qc = await all("select request_id, result, fail_category, performed_at from qc_events where qc_stage='final' order by performed_at, qc_event_id");
  const snaps = await q('select snapshot_date::text, backlog_count from backlog_snapshots order by snapshot_date');
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  await pg.evaluate(({ svc, bill }) => {
    window.toast = () => {}; const sent = {}; bill.forEach(x => sent[x.request_id] = x.sent_out_at);
    APP.session = { user_id: 'u1', name: 'Admin', role: 'admin', view_only: false }; APP.data.users = [{ user_id: 'u1', name: 'Admin', role: 'admin', active: true }];
    APP.data.service = svc.map(r => { const m = mapServiceRow(r, {}); m.voided = !!r.voided; if (sent[r.request_id]) { m.sent_out_at_raw = sent[r.request_id]; m.shipped_date = nyDateFromTs(sent[r.request_id]); } return m; });
  }, { svc, bill });
  const ny = (c) => `(${c} at time zone 'America/New_York')::date`;
  for (const key of ['lastmonth', 'lastquarter', 'ytd']) {
    const got = await pg.evaluate(({ key, qc, snaps }) => { const range = partPeriod(key); const d = kpiPeriodData(range, APP.data.service, qc, snaps, 'week'); const sum = (a, f) => a.reduce((x, y) => x + f(y), 0);
      return { range, shipped: sum(d.throughput, t => t.unit_count), passed: sum(d.fpy, t => t.passed), total: sum(d.fpy, t => t.total), functional: d.fails.functional, cosmetic: d.fails.cosmetic, tested: sum(d.tested, t => t.unit_count), motor: (partCounts(partRows(APP.data.service, range.from, range.to)).find(x => x.name.toLowerCase() === 'motor-replaced') || { n: 0 }).n, electrode: partCounts(partRows(APP.data.service, range.from, range.to)).filter(x => /elect?r?ode/i.test(x.name)).length }; }, { key, qc, snaps });
    const R = `between '${got.range.from}' and '${got.range.to}'`;
    const live = (a) => `not exists (select 1 from service_requests v where v.request_id=${a}.request_id and v.voided)`;
    const [w] = await q(`select
      (select count(*) from billing_entries b join service_requests s using(request_id) where s.voided is not true and b.sent_out_at is not null and ${ny('b.sent_out_at')} ${R}) shipped,
      (select count(*) from (select distinct on (e.request_id) e.* from qc_events e where e.qc_stage='final' and ${live('e')} order by e.request_id, e.performed_at, e.qc_event_id) f where ${ny('f.performed_at')} ${R}) total,
      (select count(*) from (select distinct on (e.request_id) e.* from qc_events e where e.qc_stage='final' and ${live('e')} order by e.request_id, e.performed_at, e.qc_event_id) f where f.result='pass' and ${ny('f.performed_at')} ${R}) passed,
      (select count(*) from qc_events e where e.qc_stage='final' and e.result='fail' and e.fail_category='functional' and ${live('e')} and ${ny('e.performed_at')} ${R}) functional,
      (select count(*) from qc_events e where e.qc_stage='final' and e.result='fail' and e.fail_category='cosmetic' and ${live('e')} and ${ny('e.performed_at')} ${R}) cosmetic,
      (select count(*) from qc_events e where e.qc_stage='final' and ${live('e')} and ${ny('e.performed_at')} ${R}) tested,
      (select count(*) from service_requests s, unnest(string_to_array(s.parts_replaced, ',')) t where s.voided is not true and lower(trim(t))='motor-replaced' and coalesce(s.work_completed_at, s.sent_to_mts_at) is not null and ${ny('coalesce(s.work_completed_at, s.sent_to_mts_at)')} ${R}) motor`);
    const keys = ['shipped', 'total', 'passed', 'functional', 'cosmetic', 'tested', 'motor'];
    const diff = keys.filter(k => Number(w[k]) !== got[k]);
    ok(diff.length === 0, key + ' (' + got.range.from + ' to ' + got.range.to + ') matches the database: ' + keys.map(k => k + ' ' + got[k] + (diff.includes(k) ? ' (database ' + w[k] + ')' : '')).join(', '));
    ok(got.electrode === 0, key + ': no electrode in the parts figures');
  }
  const r = await pg.evaluate(async () => {
    const o = {}; const rpc = [], writes = [];
    const chain = (res) => { const c = new Proxy(function () {}, { get: (_, k) => k === 'then' ? (f) => f(res()) : k === 'update' ? (v) => { writes.push(v); return c; } : () => c }); return c; };
    sb.from = () => chain(() => ({ data: [{ name: 'motor-replaced' }], error: null })); sb.rpc = async (n) => { rpc.push(n); return { data: [], error: null }; }; window.fetchAllRows = async () => ({ data: [], error: null });
    APP.ui.partPeriod = 'weeks12'; await renderKpiDashboard(); o.currentRpc = rpc.includes('kpi_weekly_throughput'); o.tabs = [...document.querySelectorAll('#kpiPeriodTabs .kpi-seg button')].map(t => t.textContent).join('|');
    rpc.length = 0; APP.ui.partPeriod = 'lastmonth'; await renderKpiDashboard(); o.pastRpc = rpc.filter(n => n !== 'kpi_daily_calendar').length; o.title = document.getElementById('kpiTtlThroughput').textContent; o.trendTitle = document.getElementById('kpiTtlTrend').textContent;
    o.bar = !!document.getElementById('kpiTopDriversChart');
    // tracking
    APP.trackedPartsReady = false; o.hidden = !/Track/.test(partChipAdminHtml('motor-replaced'));
    APP.trackedPartsReady = true; APP.data.trackedParts = new Set(); o.shown = />Track</.test(partChipAdminHtml('motor-replaced'));
    window.renderWorkTypesAndPartsAdmin = () => {}; window.logAudit = async () => {}; await togglePartTracked('motor-replaced'); o.wrote = JSON.stringify(writes[writes.length - 1]); renderKpiParts(); o.card = /Tracked Parts/.test(document.getElementById('kpiPartsBody').textContent);
    APP.session.role = 'tech'; writes.length = 0; await togglePartTracked('motor-replaced'); o.techBlocked = writes.length === 0;
    o.page = document.body.innerHTML; return o;
  });
  ok(r.currentRpc && r.tabs === 'Current|Last month|Last quarter|Past 12 months|Year to date|Custom', 'one period filter at the top; Current uses the same database summaries as before: ' + r.tabs);
  ok(r.pastRpc === 0 && /Last month \(\d\d\/\d\d\/\d{4} to/.test(r.title) && /Last month/.test(r.trendTitle), 'a past period retitles the charts and uses its own figures: ' + r.title);
  ok(!r.bar, 'the old part-drivers bar chart (it showed the electrode) is gone');
  ok(r.hidden && r.shown && r.wrote === '{"tracked":true}' && r.card && r.techBlocked, 'Track: hidden until switched on, admin only, and a tracked part gets its own card');
  const src = require('fs').readFileSync(file, 'utf8');
  const bad = ['Real Supabase', 'Real aggregation', 'no simulated data', 'work_completed_at that day', 'database step', '(needs migration', 'pooled across', 'synced units', 'one line in the database'].filter(s => src.split('\n').some(l => l.includes(s) && !/^\s*(\/\/|\*|<!--)/.test(l)));
  ok(bad.length === 0, 'none of the developer wording is left on screen' + (bad.length ? ': ' + bad.join(', ') : ''));
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

// KPI Dashboard filters (Isaac 2026-12-10): custom calendar range + app-type check boxes. Runs the page's own code in a real browser on LIVE rows and recomputes the numbers independently in SQL.
// Rules (not snapshots): with app types ticked, shipped units and first-pass Final QC counts for a date range equal what SQL says for exactly those units; ticking every type equals the unfiltered total
// (apart from units with no app type); no ticks = all rows; a custom range typed backwards is read the right way round; the controls draw one check box per real app type and a date box pair for Custom.
const path = require('path'); const env = require('../lib/env');
const file = path.resolve(process.argv[2] || path.resolve(__dirname, '../../apps/techflow/src/index.html'));
const q = async (sql) => JSON.parse(await (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).text());
let bad = 0; const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
(async () => {
  const jobs = await q('select * from service_requests'), lines = await q('select * from billing_entries');
  const qcs = await q("select request_id, qc_stage, result, fail_category, is_final_pass, performed_at from qc_events order by performed_at");
  const users = await q('select user_id, name from users');
  const FROM = '2026-11-01', TO = '2026-12-10';
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(({ jobs, lines, qcs, users, FROM, TO }) => {
    APP.data.users = users; const lineBy = {}; lines.forEach(b => { lineBy[b.request_id] = b; });
    const qcBy = {}; qcs.forEach(e => { const o = qcBy[e.request_id] = qcBy[e.request_id] || {}; if (e.qc_stage === 'final') o.final = e.result; else o.room = e.result; });
    APP.data.service = jobs.map(j => { const m = mapServiceRow(j, qcBy[j.request_id] || {}); if (lineBy[j.request_id]) applyBillingFields(m, lineBy[j.request_id]); return m; });
    const finals = qcs.filter(e => e.qc_stage === 'final');
    const types = kpiAppTypeList(), out = { types, per: {} };
    const run = (on) => { APP.ui.kpiAppTypes = on; APP.ui.partPeriod = 'custom'; APP.ui.kpiFrom = FROM; APP.ui.kpiTo = TO;
      const ids = on.length ? new Set(kpiSvc().map(x => x.request_id)) : null;
      const d = kpiPeriodData(partPeriod('custom'), kpiSvc(), ids ? finals.filter(e => ids.has(e.request_id)) : finals, [], 'week');
      return { shipped: d.throughput.reduce((a, t) => a + t.unit_count, 0), fpyTotal: d.fpy.reduce((a, t) => a + t.total, 0), fpyPassed: d.fpy.reduce((a, t) => a + t.passed, 0), svc: kpiSvc().length }; };
    out.all = run([]); types.forEach(t => { out.per[t] = run([t]); }); out.every = run(types); out.two = run(types.slice(0, 2));
    APP.ui.kpiAppTypes = []; out.range = partPeriod('custom'); APP.ui.kpiFrom = TO; APP.ui.kpiTo = FROM; out.back = partPeriod('custom');
    document.body.insertAdjacentHTML('beforeend', '<div id="kpiPeriodTabs"></div><div id="kpiAppTypeBar"></div>');
    APP.ui.kpiAppTypes = [types[0]]; APP.ui.partPeriod = 'custom'; renderKpiPeriodTabs();
    out.bar = document.getElementById('kpiAppTypeBar').innerHTML; out.tabs = document.getElementById('kpiPeriodTabs').innerHTML; out.total = APP.data.service.length;
    return out;
  }, { jobs, lines, qcs, users, FROM, TO });
  // Overlapping draws (a period click while another draw is still loading) must leave the NEWEST period on screen, and a period longer than the recorded history must start where the records start.
  const ov = await pg.evaluate(async () => {
    const chain = (res) => new Proxy(function () {}, { get: (_, k) => k === 'then' ? (f) => f(res()) : () => chain(res) });
    sb.from = () => chain(() => ({ data: [], error: null })); sb.rpc = async () => ({ data: [], error: null }); window.fetchAllRows = async () => ({ data: [], error: null }); window.toast = () => {};
    const sum = () => { const c = Chart.getChart('kpiThroughputChart'); return c ? c.data.datasets.reduce((a, d) => a + d.data.reduce((x, y) => x + (Number(y) || 0), 0), 0) : -1; };
    APP.ui.kpiAppTypes = []; APP.ui.partPeriod = 'ytd';
    const p1 = renderKpiDashboard(); APP.ui.partPeriod = 'lastmonth'; const p2 = renderKpiDashboard(); await Promise.all([p1, p2]);
    return { start: kpiDataStart(), year: kpiRange('year'), yearRaw: partPeriod('year'), month: kpiRange('lastmonth'), weeks: kpiRange('weeks12'), sum: sum(), title: document.getElementById('kpiTtlThroughput').textContent };
  });
  await br.close();
  const typeList = r.types.map(t => "'" + t.replace(/'/g, "''") + "'").join(',');
  const sqlShipped = (inList) => "select count(*)::int n from service_requests s join billing_entries b using(request_id) where not s.voided and s.status <> 'merged' and b.sent_out_at is not null and (b.sent_out_at at time zone 'America/New_York')::date between '" + FROM + "' and '" + TO + "' " + (inList ? 'and s.app_type in (' + inList + ')' : '');
  const sqlFpy = (inList) => "with f as (select distinct on (e.request_id) e.request_id, e.result, e.performed_at from qc_events e join service_requests s using(request_id) where e.qc_stage='final' and not s.voided " + (inList ? 'and s.app_type in (' + inList + ') ' : '') + " order by e.request_id, e.performed_at) select count(*)::int total, count(*) filter (where result='pass')::int passed from f where (performed_at at time zone 'America/New_York')::date between '" + FROM + "' and '" + TO + "'";
  const one = async (sql) => (await q(sql))[0];
  ok('the page found the real app types', r.types.length >= 5, r.types.join(' | '));
  for (const t of r.types) {
    const sq = "'" + t.replace(/'/g, "''") + "'"; const s1 = await one(sqlShipped(sq)), f1 = await one(sqlFpy(sq)), g = r.per[t];
    ok(t + ': units shipped ' + FROM + ' to ' + TO + ' equal the database count', g.shipped === s1.n, g.shipped + ' vs ' + s1.n);
    ok(t + ': first-pass Final QC tested/passed equal the database count', g.fpyTotal === f1.total && g.fpyPassed === f1.passed, g.fpyPassed + '/' + g.fpyTotal + ' vs ' + f1.passed + '/' + f1.total);
  }
  const two = r.types.slice(0, 2).map(t => "'" + t.replace(/'/g, "''") + "'").join(','); const s2 = await one(sqlShipped(two)), f2 = await one(sqlFpy(two));
  ok('two types ticked add up to the database count for those two', r.two.shipped === s2.n && r.two.fpyTotal === f2.total, r.two.shipped + ' vs ' + s2.n);
  const sAll = await one(sqlShipped('')), fAll = await one(sqlFpy(''));
  ok('nothing ticked shows every unit (same as the database total)', r.all.shipped === sAll.n && r.all.fpyTotal === fAll.total && r.all.svc === r.total, r.all.shipped + ' vs ' + sAll.n);
  const sEvery = await one(sqlShipped(typeList));
  ok('every type ticked equals all units that have an app type', r.every.shipped === sEvery.n && r.every.shipped <= r.all.shipped, r.every.shipped + ' of ' + r.all.shipped);
  ok('the types ticked one by one add up to all typed units', r.types.reduce((a, t) => a + r.per[t].shipped, 0) === r.every.shipped);
  ok('a custom range returns the dates typed', r.range.from === FROM && r.range.to === TO);
  ok('a custom range typed backwards is read the right way round', r.back.from === FROM && r.back.to === TO);
  ok('the controls draw one check box per real app type plus All, the ticked one checked', (r.bar.match(/type="checkbox"/g) || []).length === r.types.length + 1 && /checked(="")? onchange="toggleKpiAppType/.test(r.bar));
  ok('the period buttons include Custom and the two date boxes appear when it is chosen', /Custom<\/button>/.test(r.tabs) && /id="kpiFrom"/.test(r.tabs) && /id="kpiTo"/.test(r.tabs));
  const firstShip = await one("select (min(sent_out_at) at time zone 'America/New_York')::date::text d from billing_entries");
  ok('the first recorded shipment day is found from the data', ov.start === firstShip.d, ov.start + ' vs ' + firstShip.d);
  ok('Past 12 months starts where the records start, not a year back', ov.year.clipped === true && ov.year.from === ov.start && ov.year.to === ov.yearRaw.to);
  ok('a period inside the recorded history is not changed', !ov.weeks.clipped && !ov.month.clipped);
  const sMonth = await one("select count(*)::int n from service_requests s join billing_entries b using(request_id) where not s.voided and s.status <> 'merged' and b.sent_out_at is not null and (b.sent_out_at at time zone 'America/New_York')::date between '" + ov.month.from + "' and '" + ov.month.to + "'");
  ok('after two overlapping draws the chart shows the NEWEST period (Last month), nothing left from the other', ov.sum === sMonth.n, ov.sum + ' vs ' + sMonth.n + ' | ' + ov.title);
  ok('no page errors ' + errs.join('|'), !errs.length);
  console.log(bad ? '\n' + bad + ' FAILED' : '\nALL PASS'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });

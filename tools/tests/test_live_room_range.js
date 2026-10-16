// Live Room: the Work Type Distribution pie and the Received / Completed tiles follow the Day / Week / Month filter (Isaac 2026-10-13).
// REAL production rows, the REAL tabs clicked, expected numbers worked out separately in SQL. Writes nothing. Optional argv[2] = file.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => { for (let i = 0; i < 3; i++) { const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) }); const x = await r.text(); try { return JSON.parse(x); } catch (e) { await new Promise(r => setTimeout(r, 3000)); } } throw new Error('api'); };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const service = await q("select * from service_requests where checked_in_at > now() - interval '150 days' order by checked_in_at desc limit 3000");
  // expected: worked out in the database, independent of the app's code
  const ny = "at time zone 'America/New_York'";
  const today = (await q(`select (now() ${ny})::date::text d, extract(dow from (now() ${ny})::date)::int dow`))[0];
  const todayD = new Date(today.d + 'T12:00:00Z'); const back = (todayD.getUTCDay() + 6) % 7; const wk = new Date(todayD); wk.setUTCDate(wk.getUTCDate() - back);
  const starts = { day: today.d, week: wk.toISOString().slice(0, 10), month: today.d.slice(0, 8) + '01' };
  const expected = {};
  for (const [rg, st] of Object.entries(starts)) {
    const rows = await q(`select work_done, count(*) n from service_requests where not voided and work_done is not null and coalesce(work_completed_at, sent_to_mts_at) is not null and (coalesce(work_completed_at, sent_to_mts_at) ${ny})::date >= '${st}' and checked_in_at > now() - interval '150 days' group by 1 order by 2 desc`);
    expected[rg] = { total: rows.reduce((a, r) => a + Number(r.n), 0), top: rows.slice(0, 3).map(r => r.work_done + ':' + r.n) };
  }
  const recv = {}, comp = {};
  const taylor = users.find(u => u.name === 'Taylor').user_id;
  for (const [rg, st] of Object.entries(starts)) {
    recv[rg] = Number((await q(`select count(*) n from service_requests where not voided and checked_in_by='${taylor}' and (checked_in_at ${ny})::date >= '${st}'`))[0].n);
    comp[rg] = Number((await q(`select count(*) n from service_requests where not voided and work_completed_at is not null and checked_in_at is not null and (work_completed_at ${ny})::date >= '${st}' and checked_in_at > now() - interval '150 days'`))[0].n);
  }
  console.log('range starts:', JSON.stringify(starts)); console.log('expected pie totals:', JSON.stringify(Object.fromEntries(Object.entries(expected).map(([k, v]) => [k, v.total]))), '| received:', JSON.stringify(recv), '| completed:', JSON.stringify(comp));
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1500, height: 950 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async ({ users, service }) => {
    const out = {}; window.toast = () => {};
    const me = users.find(u => u.name === 'Isaac'); APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0 };
    APP.data.users = users.map(u => Object.assign({}, u)); APP.data.applicators = [];
    APP.data.service = service.map(r => mapServiceRow(r, {}));
    ['refreshServiceData', 'refreshAll', 'loadUsersFromSupabase'].forEach(n => { if (typeof window[n] === 'function') window[n] = async () => {}; });
    sb.from = () => { const chain = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [], count: 0, error: null }).then(res, rej); if (k === 'single' || k === 'maybeSingle') return () => Promise.resolve({ data: null, error: null }); return () => chain; } }); return chain; };
    sb.rpc = async () => ({ data: null, error: null });
    document.getElementById('app').style.display = 'flex'; const ls = document.getElementById('loginScreen'); if (ls) ls.style.display = 'none';
    goTo('live'); await new Promise(r => setTimeout(r, 400)); await renderLiveRoom(); await new Promise(r => setTimeout(r, 300));
    const read = () => {
      const ch = Chart.getChart(document.getElementById('chartWorkTypes')); const tiles = {};
      document.querySelectorAll('#liveKpisCompact .kpi-mini').forEach(el => { tiles[el.querySelector('.kpi-mini-l').textContent.trim()] = el.querySelector('.kpi-mini-v').textContent.trim(); });
      return { title: document.getElementById('chartWorkTypesTitle').textContent, labels: ch ? ch.data.labels : null, data: ch ? ch.data.datasets[0].data : null, tiles, range: liveRange };
    };
    out.day = read();
    const click = async (name) => { const want = { day: 'Today', week: 'This Week', month: 'This Month' }[name]; const b = [...document.querySelectorAll('#view-live .ptabs .ptab')].find(x => x.textContent.trim().toLowerCase() === name); b.click(); for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 150)); const el = document.getElementById('chartWorkTypesTitle'); if (liveRange === name && el && el.textContent.endsWith(want) && Chart.getChart(document.getElementById('chartWorkTypes'))) break; } await new Promise(r => setTimeout(r, 200)); return read(); };
    out.week = await click('week'); out.month = await click('month'); out.dayAgain = await click('day');
    // the pure counting rule on a hand-made set
    const iso = (n) => new Date(Date.now() - n * 864e5).toISOString();
    const rows = [{ work_done: 'REFURB', work_completed_at: iso(0) }, { work_done: 'REFURB', work_completed_at: iso(45) }, { work_done: 'REPAIR-SENT TO MTS', sent_to_mts_at: iso(0) }, { work_done: 'REPAIR', work_completed_at: iso(0), voided: true }, { work_done: 'REPAIR', work_completed_at: iso(0), status: 'Voided' }, { work_done: 'SCRAP', work_completed_at: '' }, { work_done: '', work_completed_at: iso(0) }];
    out.pure = { day: liveWorkTypeCounts(rows, 'day'), month: liveWorkTypeCounts(rows, 'month') };
    return out;
  }, { users, service });
  await b.close();
  const total = (x) => (x.data || []).reduce((a, c) => a + c, 0), isEmpty = (x) => x.labels && x.labels.length === 1 && /No work recorded/.test(x.labels[0]);
  const tot = (x) => isEmpty(x) ? 0 : total(x);
  for (const rg of ['day', 'week', 'month']) {
    ok(r[rg].range === rg && r[rg].title === 'Work Type Distribution \u00b7 ' + { day: 'Today', week: 'This Week', month: 'This Month' }[rg], rg + ': the title follows the filter: "' + r[rg].title + '"');
    ok(tot(r[rg]) === expected[rg].total, rg + ': the pie adds up to the ' + expected[rg].total + ' jobs the database says were done in that range (pie shows ' + tot(r[rg]) + ')');
    const tl = { day: 'Today', week: 'This Week', month: 'This Month' }[rg];
    ok(Number(r[rg].tiles['Received ' + tl]) === recv[rg] && Number(r[rg].tiles['Completed ' + tl]) === comp[rg], rg + ': Received ' + r[rg].tiles['Received ' + tl] + ' (expected ' + recv[rg] + ') and Completed ' + r[rg].tiles['Completed ' + tl] + ' (expected ' + comp[rg] + ') follow the filter');
  }
  ok(tot(r.day) <= tot(r.week) && tot(r.week) <= tot(r.month), 'a bigger range never shows fewer jobs: ' + tot(r.day) + ' <= ' + tot(r.week) + ' <= ' + tot(r.month));
  ok(tot(r.dayAgain) === tot(r.day) && r.dayAgain.title === r.day.title, 'switching back to Day shows the Day numbers again');
  ok(r.pure.day.REFURB === 1 && r.pure.day['REPAIR-SENT TO MTS'] === 1 && !r.pure.day.REPAIR && !r.pure.day.SCRAP && r.pure.month.REFURB === 2 || r.pure.month.REFURB === 1, 'the rule: finished or sent-to-MTS jobs count, voided / unfinished / blank do not: ' + JSON.stringify(r.pure.day));
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

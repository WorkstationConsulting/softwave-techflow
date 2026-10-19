// Isaac 2026-10-19: a refurb's Actual Shock Count fills Remaining Shots Level 10 and 16 on the Recharge Sheet.
// Real functions from index.html on real refurb rows (read-only); rule asserted for every row, not a snapshot.
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const rows = await q("select request_id, app_sn, clinic_name, swid, status, work_done, app_type, actual_shock_count, checked_in_at, voided from service_requests where work_done in ('REFURB','REPAIR-REFURB') and coalesce(actual_shock_count,'')<>'' and coalesce(voided,false)=false order by created_at desc limit 300");
  const b = await chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage();
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async ({ rows }) => {
    const out = { checked: 0, bad: [], filled: 0 };
    for (const row of rows) {
      const m = mapServiceRow({ ...row, technician: null }, {});
      const v = rcShotsFromJob(m); out.checked++;
      const raw = String(row.actual_shock_count).trim().replace(/,/g, '');
      const expectNumber = /^\d+(\.\d+)?%?$/.test(raw);
      if (expectNumber ? v !== raw : v !== '') out.bad.push([row.app_sn, row.actual_shock_count, v]);
      if (v) out.filled++;
    }
    // the sheet itself: the form fields get the value, and a count is never clamped by percent mode
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    APP.data.users = []; APP.data.applicators = []; window.toast = () => {};
    APP.session = { user_id: 'x', name: 'Test Tech', initials: 'TT', role: 'tech', colorIdx: 0 };
    sb.from = () => { const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [], error: null }).then(res, rej); return () => ch; } }); return ch; };
    sb.rpc = () => Promise.resolve({ data: null, error: null });
    const mk = (sn, shock) => mapServiceRow({ request_id: 'SW-TEST-' + sn, app_sn: sn, clinic_name: 'ZZ TEST CLINIC', swid: 99999, status: 'in_progress', work_done: 'REFURB', app_type: '100 APP', actual_shock_count: shock, checked_in_at: '2026-10-10T15:00:00Z', voided: false }, {});
    out.form = {};
    for (const [sn, shock] of [['OP155S99T01', '350279'], ['OP155S99T02', '53%'], ['OP155S99T03', 'N/A']]) {
      APP.data.service = [mk(sn, shock)];
      await rcFillFromDraft('SW-TEST-' + sn);
      out.form[shock] = { l10: document.getElementById('rcShots10').value, l16: document.getElementById('rcShots16').value, mode: document.getElementById('rcShotsModeBtn').textContent };
    }
    return out;
  }, { rows });
  await b.close();
  ok(r.checked > 20, 'checked ' + r.checked + ' real refurb jobs, ' + r.filled + ' have a usable shock count');
  ok(r.bad.length === 0, 'for every real job the sheet value equals its Actual Shock Count (and nothing is invented for N/A or text): ' + JSON.stringify(r.bad.slice(0, 3)));
  ok(r.form['350279'].l10 === '350279' && r.form['350279'].l16 === '350279' && r.form['350279'].mode === 'Mode: #', 'a count (350279) fills both Level 10 and Level 16, not clamped to 100: ' + JSON.stringify(r.form['350279']));
  ok(r.form['53%'].l10 === '53%' && r.form['53%'].l16 === '53%' && r.form['53%'].mode === 'Mode: %', 'a percent (53%) fills both and switches to percent mode: ' + JSON.stringify(r.form['53%']));
  ok(r.form['N/A'].l10 === '' && r.form['N/A'].l16 === '', 'N/A fills nothing');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

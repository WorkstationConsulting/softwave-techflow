// Scan to Ship: Confirmed Shipments is one dropdown per day. Fake rows only; writes nothing. Optional argv[2] = file.
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async () => {
    const out = {};
    const nowIso = new Date().toISOString();
    const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();
    const mk = (id, sn, at) => Object.assign(mapServiceRow({ request_id: id, app_sn: sn, clinic_name: 'ZZ SHIP CLINIC', swid: 99999, status: 'shipped', technician: null, work_done: 'REFURB', app_type: '100 S APP', checked_in_at: '2026-09-01T15:00:00Z', voided: false, priority: 'regular' }, {}), { tracking: '1Z' + id, confirmed_shipped_at: at, confirmed_shipped_by: 'Perry' });
    // 3 today, 2 three days ago, 1 six days ago, plus 300 old ones so the old 200 cap would have cut the oldest days
    const rows = [mk('A1', 'OP155S990301', nowIso), mk('A2', 'OP155S990302', nowIso), mk('A3', 'OP155S990303', nowIso), mk('B1', 'OP155S990304', daysAgo(3)), mk('B2', 'OP155S990305', daysAgo(3)), mk('C1', 'OP155S990306', daysAgo(6))];
    for (let i = 0; i < 300; i++) rows.push(mk('Z' + i, 'OP155S9904' + String(i).padStart(2, '0'), daysAgo(20 + (i % 10))));
    APP.data.service = rows; APP.ui.shipDayState = undefined;
    renderScanShipConfirmed();
    const el = document.getElementById('scanShipConfirmedList');
    const days = () => [...el.querySelectorAll('details.fqc-fold')].map(d => ({ day: d.getAttribute('data-day'), open: d.open, n: Number(d.querySelector('.fqc-day-n').textContent), rows: d.querySelectorAll('.ready-row').length, today: d.classList.contains('fqc-day-today') }));
    out.first = days();
    out.todayOpenOnly = out.first.filter(d => d.open).length;
    // open an older day by clicking its header, then simulate what a scan does: re-render
    const old = el.querySelectorAll('details.fqc-fold')[1]; old.querySelector('summary').click(); await new Promise(r => setTimeout(r, 100));
    const oldDay = old.getAttribute('data-day');
    renderScanShipConfirmed(); await new Promise(r => setTimeout(r, 100));
    out.afterRerender = days();
    out.oldDay = oldDay;
    // close today by clicking, re-render: stays closed
    const today = el.querySelector('details.fqc-day-today'); today.querySelector('summary').click(); await new Promise(r => setTimeout(r, 100));
    renderScanShipConfirmed(); await new Promise(r => setTimeout(r, 100));
    out.afterClose = days().find(d => d.today);
    out.total = el.querySelectorAll('.ready-row').length;
    // the Final QC list helper is untouched: no details, plain section divs
    const plain = finalQcGroupedHtml([{ x: 1 }], () => '<i></i>', () => nowIso);
    out.finalQcPlain = !/<details/.test(plain) && /class="fqc-day/.test(plain);
    out.count = document.getElementById('scanShipConfirmedCount').textContent;
    // the row content is the same as before: serial, clinic, tracking, who
    out.rowText = el.querySelector('.ready-row').innerText.replace(/\s+/g, ' ').trim();
    return out;
  });
  ok(r.first.length >= 4 && r.first.every(d => d.rows === d.n), 'one dropdown per day, each listing exactly the shipments of that day: ' + r.first.slice(0, 3).map(d => d.n).join('/') + '/...');
  ok(r.first[0].today && r.first[0].open && r.todayOpenOnly === 1, 'today is open and every older day is closed');
  ok(r.afterRerender.find(d => d.day === r.oldDay).open, 'a day the person opened stays open after the list refreshes (a scan refreshes it)');
  ok(r.afterRerender.find(d => d.today).open, 'today is still open after the refresh');
  ok(r.afterClose && !r.afterClose.open, 'a day the person closed stays closed after a refresh, even today');
  ok(r.total > 200, 'more than the old 200 rows are reachable (' + r.total + ')');
  ok(r.finalQcPlain, 'the Final QC list helper still draws plain day sections (unchanged)');
  ok(/ZZ SHIP CLINIC/.test(r.rowText) && /OP155S99/.test(r.rowText) && /Perry/.test(r.rowText), 'each row still shows serial, clinic, tracking and who confirmed: ' + r.rowText.slice(0, 90));
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

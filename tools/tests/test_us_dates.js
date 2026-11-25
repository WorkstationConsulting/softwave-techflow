// Tobiloba 2026-11-25: dates people read are MM/DD/YYYY everywhere. The data keeps ISO dates (sorting, filters, shop-day rules, exports are untouched); only the page text is rewritten.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {};
    const host = document.createElement('div'); document.body.appendChild(host);
    host.innerHTML = '<div id="d1">Served last on 2026-10-13 (CHECKED/CLEANED)</div><div id="d2">2026-11-25 · 3:45 PM</div><input id="i1" value="2026-11-25"><textarea id="t1">2026-11-25</textarea><select id="s1"><option value="2026-11-25">2026-11-25</option></select><div id="d3">OP155S2026-13-45 and version 2026-1-5</div><div id="d4" data-keep-iso>2026-11-25</div><div id="d5">Tue 2026-12-31, 2027-01-02</div>';
    await new Promise(res => setTimeout(res, 50));
    const g = id => document.getElementById(id);
    o.d1 = g('d1').textContent; o.d2 = g('d2').textContent; o.i1 = g('i1').value; o.t1 = g('t1').value; o.s1 = g('s1').options[0].text + '|' + g('s1').value; o.d3 = g('d3').textContent; o.d4 = g('d4').textContent; o.d5 = g('d5').textContent;
    // later renders are converted too (the observer), and the data is not touched
    const row = mapServiceRow({ request_id: 'SW-T', app_sn: 'OP155S990001', clinic_name: 'TRT Stock', swid: 0, status: 'stocked', work_done: 'REFURB', app_type: '100 APP', checked_in_at: '2026-05-11T20:40:13Z', created_at: '2026-10-07T20:39:32Z', voided: false }, {});
    o.dataDate = row.date; o.since = stockSinceDate(row);
    const row2 = mapServiceRow({ request_id: 'SW-T2', app_sn: 'OP155S990002', clinic_name: 'TRT Stock', swid: 0, status: 'stocked', work_done: 'REFURB', app_type: '100 APP', checked_in_at: '2026-11-20T20:40:13Z', created_at: '2026-11-21T20:39:32Z', voided: false }, {});
    o.since2 = stockSinceDate(row2);
    APP.session = { user_id: 'u1', name: 'Isaac', role: 'admin', view_only: false }; APP.data.users = [{ user_id: 'u1', name: 'Isaac', role: 'admin', active: true }];
    APP.data.service = [row2]; APP.data.stockState = {};
    try { renderTrtStockTab(); } catch (e) { o.err = e.message; }
    await new Promise(res => setTimeout(res, 50)); const l = g('trtStockList'); o.pile = l ? l.innerText.replace(/\s+/g, ' ') : '';
    return o;
  });
  ok(r.d1 === 'Served last on 10/13/2026 (CHECKED/CLEANED)', 'a date in text reads MM/DD/YYYY: ' + r.d1);
  ok(r.d2 === '11/25/2026 · 3:45 PM', 'a date with a time keeps the time: ' + r.d2);
  ok(r.i1 === '2026-11-25' && r.t1 === '2026-11-25' && r.s1 === '2026-11-25|2026-11-25', 'inputs, text areas and select lists are not touched: ' + r.i1 + ' ' + r.s1);
  ok(r.d3 === 'OP155S2026-13-45 and version 2026-1-5', 'things that are not dates are left alone: ' + r.d3);
  ok(r.d4 === '2026-11-25', 'a block marked data-keep-iso is left alone');
  ok(r.d5 === 'Tue 12/31/2026, 01/02/2027', 'several dates in one line: ' + r.d5);
  ok(r.dataDate === '2026-05-11', 'the stored date used for sorting and filters is unchanged (ISO): ' + r.dataDate);
  ok(r.since === '2026-10-07' && r.since2 === '2026-11-20', 'the pile shows the day the record was made when the check-in date is more than a week earlier than it: ' + r.since + ' / ' + r.since2);
  ok(!r.err && /in stock since 11\/20\/2026/.test(r.pile), 'the TRT Stock list shows it as MM/DD/YYYY: ' + (r.err || r.pile.slice(0, 120)));
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

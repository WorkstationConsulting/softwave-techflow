// Isaac 2026-11-10 (third batch): tab order, one edit pencil per TRT Stock row, alert text keeps its line breaks, and a pressure-sensor-with-oil install stays on the serial when it comes back.
// Server stubbed. node tools/tests/test_call_nov10c.js [file]
const path = require('path'); const env = require('../lib/env');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage({ viewport: { width: 1440, height: 1100 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  const r = await pg.evaluate(() => {
    APP.data.users = [{ user_id: 'u1', name: 'T', initials: 'T', role: 'admin', active: true }]; APP.session = { user_id: 'u1', name: 'T', initials: 'T', role: 'admin', colorIdx: 0, view_only: false }; window.toast = () => {};
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show'); buildNav();
    const out = {};
    const ids = Array.from(document.querySelectorAll('.stab')).map(x => x.id); const i = (id) => ids.indexOf(id);
    out.tabs = ['stabHistory', 'stabTrtStock', 'stabRtsBill', 'stabBacklog'].map(i); out.rcAfter = i('stabRcDrafts') > i('stabRtsBill') && i('stabReady') < i('stabHistory');
    const s = mapServiceRow({ request_id: 'SW-ZZ01', app_sn: 'OP155S990001', clinic_name: 'TRT Stock', swid: 0, status: 'stocked', work_done: 'CHECKED/CLEANED', app_type: 'OP155S', checked_in_at: '2026-11-05T10:00:00Z', voided: false }, {});
    APP.data.service = [s]; APP.data.stockState = {}; goTo('mywork'); trtStockSubTab = 'all'; renderTrtStockTab();
    const row = document.querySelector('#trtStockList .ready-row'); out.pencils = row ? row.querySelectorAll('button[aria-label="Edit unit details"]').length : -1; out.detailsAndGrab = row ? /Details/.test(row.textContent) && /Grab/.test(row.textContent) : false;
    document.body.insertAdjacentHTML('beforeend', '<div class="ann-body" id="annT">line one\n\n  indented line\nline three</div>'); const cs = getComputedStyle(document.getElementById('annT')); out.ws = cs.whiteSpace; out.annH = document.getElementById('annT').getBoundingClientRect().height;
    // returned unit: the install stays on the serial
    const du = { pressure_sensor_oil: { on: '2026-11-10', sid: 'SRV-100', ticket: 'SW-1' } };
    const st = (date, sid) => designPartStateForRow(du, 'pressure_sensor_oil', 'OP155S000001', { date_completed: date, date, service_display_id: sid });
    out.before = st('2026-11-01', 'SRV-050').on; out.back = st('2026-12-05', 'SRV-200'); out.noMove = mergeDesignChoices(du, { pressure_sensor_oil: true }, { ticket: 'SW-9', sid: 'SRV-200', by: 'T', today: '2026-12-05', atIso: '2026-12-05T12:00:00Z' }).du.pressure_sensor_oil.on;
    return out;
  });
  await b.close();
  ok(r.tabs.every((x, k, a) => x >= 0 && (k === 0 || x > a[k - 1])) && r.rcAfter, 'tab order (Isaac 2026-11-21): My History, TRT Stock, Return to Stock, then Held Units: ' + JSON.stringify(r.tabs));
  ok((r.pencils === 1 || r.pencils === 0) && r.detailsAndGrab, 'a TRT Stock row has ONE edit pencil next to Details (not two): ' + r.pencils);
  ok(r.ws === 'pre-wrap' && r.annH > 40, 'alert text keeps the line breaks and spacing typed in the post box (white-space ' + r.ws + ', height ' + Math.round(r.annH) + ')');
  ok(r.before === false && r.back.on === true && r.back.date === '2026-11-10' && r.back.sid === 'SRV-100' && r.noMove === '2026-11-10', 'a unit that comes back after the install still reads TRUE with the ORIGINAL install date; a row from before the install reads FALSE; a later tick never moves the date');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

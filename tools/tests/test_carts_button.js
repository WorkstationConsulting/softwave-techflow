// The "Waiting on carts" button on an Active Jobs card: shown for a normal job going to Final QC (as before); NEW: shown on Complete service (Return to Stock / Sent to MTS) only once a replacement serial is typed; never on TRT Stock jobs.
// Real page, real renderActiveJobs, real typing events. Writes nothing. Optional argv[2] = file.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1400, height: 1000 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  await pg.evaluate(() => { window.cartsSendOn = () => true; });   // these tests cover the Waiting on Carts button itself, which is switched off in the app for now (see test_carts_off.js)
  const r = await pg.evaluate(async ({ users }) => {
    window.toast = () => {}; window.refreshServiceData = async () => {};
    const me = users.find(u => u.name === 'Isaac'); APP.data.users = users; APP.data.applicators = []; APP.cartsReady = true;
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0 };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    const mk = (id, o) => Object.assign(mapServiceRow({ request_id: id, app_sn: 'OP155S99' + id.slice(-4), clinic_name: 'ZZ TEST CLINIC', swid: 99999, status: 'in_progress', technician: me.user_id, work_done: 'REFURB', app_type: '100 APP', checked_in_at: '2026-10-15T15:00:00Z', voided: false, priority: 'regular', grabbed_at: '2026-10-15T16:00:00Z' }, {}), o);
    APP.data.service = [mk('SW-C001', {}), mk('SW-C002', { work_done: 'RETURN TO STOCK' }), mk('SW-C003', { work_done: 'REPAIR-SENT TO MTS' }), mk('SW-C004', { clinic: 'TRT Stock', work_done: 'REFURB' }), mk('SW-C005', { work_done: 'RETURN TO STOCK', replacement_sn: 'OP155S991111' })];
    goTo('mywork'); await renderActiveJobs(); await new Promise(r => setTimeout(r, 300));
    const vis = (id) => { const e = document.getElementById('jcarts-' + id); return e ? getComputedStyle(e).display !== 'none' : null; };
    const set = (id, work, serial) => { const w = document.getElementById('jw-' + id), s = document.getElementById('jrsn-' + id); if (![...w.options].some(o => o.value === work)) w.add(new Option(work, work)); w.value = work; if (s) { s.value = serial; s.dispatchEvent(new Event('input', { bubbles: true })); } else w.dispatchEvent(new Event('change', { bubbles: true })); onInlineWorkChange(id); };
    const out = {};
    out.refurb = vis('SW-C001');                                     // normal Transfer to Final QC job
    out.rtsFirstDraw = vis('SW-C002');                               // saved Return to Stock, no serial yet
    out.rtsWithSavedSerialFirstDraw = vis('SW-C005');               // saved serial: shown on first draw
    set('SW-C002', 'RETURN TO STOCK', ''); out.rtsNoSerial = vis('SW-C002');
    set('SW-C002', 'RETURN TO STOCK', 'OP155S991234'); out.rtsSerial = vis('SW-C002');
    set('SW-C002', 'RETURN TO STOCK', ''); out.rtsSerialCleared = vis('SW-C002');
    set('SW-C003', 'REPAIR-SENT TO MTS', ''); out.mtsNoSerial = vis('SW-C003');
    set('SW-C003', 'REPAIR-SENT TO MTS', 'OP155S991235'); out.mtsSerial = vis('SW-C003');
    set('SW-C004', 'REFURB', ''); out.stockRow = vis('SW-C004');
    APP.cartsReady = false; set('SW-C002', 'RETURN TO STOCK', 'OP155S991234'); out.notReady = vis('SW-C002');
    return out;
  }, { users });
  await b.close(); 
  ok(r.refurb === true, 'a normal job going to Final QC still has the Waiting on carts button (unchanged)');
  ok(r.rtsFirstDraw === false && r.rtsNoSerial === false, 'Return to Stock with no replacement serial: no Waiting on carts button');
  ok(r.rtsSerial === true && r.rtsWithSavedSerialFirstDraw === true, 'Return to Stock with a replacement serial typed (or already saved): the button appears');
  ok(r.rtsSerialCleared === false, 'clearing the serial hides it again');
  ok(r.mtsNoSerial === false && r.mtsSerial === true, 'Sent to MTS: appears only once a replacement serial is typed');
  ok(r.stockRow === false, 'a TRT Stock job never shows it');
  ok(r.notReady === false, 'on a database without Waiting on Carts it never shows');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

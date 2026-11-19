// Isaac 2026-11-19: checking in a unit that passed Final QC but was never confirmed shipped asks the person first (they can carry on only by confirming), writes a note on the check-in, and logs it.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1300, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {}; APP.session = { user_id: 'u-t', name: 'Taylor', role: 'admin', view_only: false };
    const mk = (id, sn, status, clinic, db, row) => Object.assign(mapServiceRow(Object.assign({ request_id: id, service_display_id: id, app_sn: sn, clinic_name: clinic, doctor_name: 'Dr', swid: 1, status, app_type: '100 APP', checked_in_at: '2026-11-18T15:00:00Z', voided: false }, db || {}), {}), row || {});
    APP.data.service = [
      mk('SW-4348', 'OP155002112', 'shipped', 'MUV Chiro Boulder', { work_done: 'REPLACEMENT' }, { tracking: '1Z1V30A30207797888', qc_final: 'pass', priority: 'Overnight' }),
      mk('SW-5001', 'OP155005001', 'shipped', 'Clinic Out', { work_done: 'REFURB' }, { tracking: '1Z999', qc_final: 'pass', confirmed_shipped_at: '2026-11-18T20:00:00Z' }),
      mk('SW-5002', 'OP155005002', 'shipped', 'Clinic P', { work_done: 'REFURB' }, { tracking: '1Z998', qc_final: 'pass' }),
      mk('SW-5003', 'OP155005002', 'stocked', 'TRT Stock', { work_done: 'RETURN TO STOCK', checked_in_at: '2026-11-19T15:00:00Z' }, {}),
      mk('SW-5004', 'OP155005004', 'in_progress', 'Clinic Q', {}, {}),
    ];
    o.info1 = passedNotShippedInfo('OP155002112') && passedNotShippedInfo('OP155002112').clinic; o.infoConfirmed = passedNotShippedInfo('OP155005001'); o.infoAlreadyBack = passedNotShippedInfo('OP155005002'); o.infoOpen = passedNotShippedInfo('OP155005004');
    // the form
    const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
    const fill = (sn) => { set('ciSn', sn); set('ciType', '100 APP'); set('ciDoctor', 'Dr X'); set('ciEmail', 'x@y.com'); set('ciClinic', 'MUV Chiro Boulder'); set('ciNotes', 'came back by courier'); };
    const calls = [], logs = []; let asked = [], answer = false;
    window.confirm = (m) => { asked.push(m); return answer; };
    window.api = async (action, p) => { calls.push({ action, p }); return { request_id: 'SW-NEW', ok: true }; };
    window.logAudit = async (...a) => { logs.push(a); return true; }; window.logClinicReplacedStock = async () => {}; window.renderAdmin = () => {}; window.refreshHistoryCatalogIfLoaded = () => {};
    window.checkInClinicConflict = () => null; window.confirmSerialType = () => true; window.appSnLooksValid = () => true;
    fill('OP155002112'); answer = false; await submitCheckIn('needs_sorting', true);
    o.cancel = { asked: asked.length, api: calls.length, msg: asked[0] || '' };
    fill('OP155002112'); answer = true; asked = []; await submitCheckIn('needs_sorting', true);
    o.carry = { asked: asked.length, api: calls.length, notes: calls[0] && calls[0].p.notes, logged: logs.map(l => l[1]).join('|') };
    calls.length = 0; asked = []; logs.length = 0; fill('OP155005001'); await submitCheckIn('needs_sorting', true);
    o.shipped = { asked: asked.length, api: calls.length, notes: calls[0] && calls[0].p.notes, logged: logs.length };
    return o;
  });
  ok(/MUV Chiro Boulder/.test(r.info1 || '') && r.infoConfirmed === null && r.infoAlreadyBack === null && r.infoOpen === null, 'only a unit whose newest record passed Final QC and was never confirmed shipped is flagged (not a confirmed one, not one already checked in again, not an open job)');
  ok(r.cancel.asked === 1 && r.cancel.api === 0 && /passed Final QC for MUV Chiro Boulder/.test(r.cancel.msg) && /never confirmed shipped/.test(r.cancel.msg), 'the person is told, and cancelling checks nothing in: ' + r.cancel.msg.split('\n')[0]);
  ok(r.carry.asked === 1 && r.carry.api === 1 && /came back by courier/.test(r.carry.notes) && /Internal unit: it passed Final QC for MUV Chiro Boulder \(SW-4348\) but never went out/.test(r.carry.notes), 'confirming carries on, keeps what the person typed, and adds the internal-unit note: ' + r.carry.notes);
  ok(/Checked in a unit that passed Final QC but never went out/.test(r.carry.logged), 'it is written to the audit log');
  ok(r.shipped.asked === 0 && r.shipped.api === 1 && r.shipped.notes === 'came back by courier' && r.shipped.logged === 0, 'a unit that really shipped is checked in with no question and no extra note');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

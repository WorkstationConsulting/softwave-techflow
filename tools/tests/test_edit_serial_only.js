// Active Jobs pencil (Isaac 2026-11-12): only the serial number can be corrected. The clinic name is never changed from there.
//  - the edit row has no clinic input;
//  - saving sends the serial only, and the database update carries no clinic_name;
//  - a serial that is already on another OPEN job is refused and says where it is;
//  - a serial last seen on a closed job asks first and changes nothing if declined.
// node tools/tests/test_edit_serial_only.js [file]
const fs = require('fs'), path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async () => {
    const out = {}; const toasts = []; window.toast = (m) => toasts.push(String(m)); const origApi = window.api; const calls = []; window.api = async (n, p) => { calls.push([n, p]); return {}; };
    const mk = (id, sn, clinic, status) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: clinic, swid: 99999, status, work_done: 'REPAIR', app_type: 'OP155S', checked_in_at: '2026-11-10T10:00:00Z', voided: false }, {});
    APP.session = { user_id: 'u-t', name: 'Tech', initials: 'T', role: 'tech', colorIdx: 0, view_only: false }; APP.data.users = [{ user_id: 'u-t', name: 'Tech', role: 'tech', active: true }];
    APP.data.service = [mk('SW-J1', 'OP155S990301', 'Clinic A', 'in_progress'), mk('SW-J2', 'OP155S990302', 'Clinic B', 'checked_in'), mk('SW-J3', 'OP155S990303', 'Clinic C', 'shipped')];
    const host = document.createElement('div'); host.innerHTML = '<input id="snEditSn-SW-J1">'; document.body.appendChild(host); const inp = document.getElementById('snEditSn-SW-J1');
    const run = async (sn, conf) => { inp.value = sn; calls.length = 0; toasts.length = 0; let asked = ''; window.confirm = (m) => { asked = m; return conf; }; await saveSnClinicEdit('SW-J1'); return { calls: calls.map(c => c[0] + ':' + JSON.stringify(c[1])), toast: toasts[toasts.length - 1] || '', asked }; };
    out.openElsewhere = await run('OP155S990302', true);
    out.closedDeclined = await run('OP155S990303', false);
    out.closedAccepted = await run('OP155S990303', true);
    out.fresh = await run('OP155S990304', false);
    // the api case itself: the database update must carry the serial only
    const updates = []; sb.from = (t) => { const q = new Proxy({}, { get: (_, k) => { if (k === 'then') return (res) => res({ data: [{ request_id: 'SW-J1' }], error: null }); if (k === 'update') return (o) => { updates.push([t, o]); return q; }; if (k === 'insert' || k === 'upsert') return () => q; return () => q; } }); return q; };
    await origApi('edit_check_in', { request_id: 'SW-J1', app_sn: 'OP155S990305', clinic: 'Some Other Clinic' });
    out.updates = updates.filter(u => u[0] === 'service_requests').map(u => Object.keys(u[1]));
    // the edit row in the Active Jobs template
    out.template = String(renderActiveJobs).indexOf('snEditClinic') >= 0 ? String(renderActiveJobs).slice(String(renderActiveJobs).indexOf('snEditClinic') - 40, String(renderActiveJobs).indexOf('snEditClinic') + 60) : '';
    return out;
  });
  ok(r.openElsewhere.calls.length === 0 && /already on SW-J2/.test(r.openElsewhere.toast) && /Clinic B/.test(r.openElsewhere.toast), 'a serial already on another open job is refused and says where: ' + r.openElsewhere.toast);
  ok(r.closedDeclined.calls.length === 0 && /was last seen at Clinic C/.test(r.closedDeclined.asked), 'a serial last seen on a closed job asks first, and saying no changes nothing: ' + r.closedDeclined.asked.split(String.fromCharCode(10))[0]);
  ok(r.closedAccepted.calls.length === 1 && /"app_sn":"OP155S990303"/.test(r.closedAccepted.calls[0]) && !/clinic/.test(r.closedAccepted.calls[0]), 'accepting saves the serial only: ' + r.closedAccepted.calls[0]);
  ok(r.fresh.calls.length === 1 && !/clinic/.test(r.fresh.calls[0]) && r.fresh.asked === '', 'a serial seen nowhere else saves straight away, serial only: ' + r.fresh.calls[0]);
  ok(r.updates.length === 1 && r.updates[0].length === 1 && r.updates[0][0] === 'app_sn', 'the database update carries the serial only, never the clinic (even when one is sent): ' + JSON.stringify(r.updates));
  ok(!/<input[^>]*snEditClinic/.test(r.template), 'the edit row has no clinic input: ' + r.template.replace(/\s+/g, ' ').slice(0, 90));
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

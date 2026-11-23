// Isaac 2026-11-22: the job pop-up says where the unit that WENT OUT is, and where the clinic's own unit is; never just the old unit.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    APP.session = { user_id: 'u1', name: 'Admin', role: 'admin', view_only: false }; APP.data.users = []; APP.data.applicators = [];
    const mk = (id, sn, status, day) => mapServiceRow({ request_id: id, service_display_id: 'SRV-' + id, app_sn: sn, clinic_name: 'Vitale Clinic', doctor_name: 'Dr', swid: 1, status, work_done: 'REFURB', app_type: '100 APP', checked_in_at: day + 'T15:00:00Z', technician_name: 'Danny', voided: false }, {});
    const orig = mk('SW-8', 'OP155S000777', 'stocked', '2026-10-28'); orig.clinic = 'TRT Stock';
    const rpl = mk('SW-3', 'OP155S000777', 'shipped', '2026-10-28'); rpl.replacement_sn = 'OP155S000919'; rpl.tracking = '1Z9'; rpl.confirmed_shipped_at = '2026-10-28T20:00:00Z';
    const out = mk('SW-9', 'OP155S000919', 'shipped', '2026-10-20'); out.tracking = '1Z9'; out.confirmed_shipped_at = '2026-10-28T20:00:00Z';
    APP.data.service = [rpl, orig, out];
    const t = document.createElement('div'); t.innerHTML = buildWorkDoneHtml(rpl); return t.innerText.replace(/\s+/g, ' ');
  });
  ok(/Sent out OP155S000919 is now/.test(r) && /Their unit OP155S000777 is now/.test(r), 'pop-up names both units: ' + r.slice(r.indexOf('Sent out'), r.indexOf('Sent out') + 260));
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

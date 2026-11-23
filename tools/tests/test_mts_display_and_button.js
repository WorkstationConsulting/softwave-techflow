// Isaac 2026-11-23: a unit back from MTS with no clinic reads TRT Stock with "Repaired app from MTS"; Add to active jobs is hidden once the job has moved past the Ready Queue.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    window.toast = () => {}; APP.session = { user_id: 'u-rob', name: 'Robert', role: 'tech', view_only: false }; APP.data.users = []; APP.data.applicators = [];
    const mk = (id, sn, clinic, status, notes, day) => { const x = mapServiceRow({ request_id: id, service_display_id: 'SRV-' + id, app_sn: sn, clinic_name: clinic, doctor_name: 'Dr', swid: 1, status, work_done: '', app_type: '100 APP', checked_in_at: (day || '2026-11-23') + 'T15:00:00Z', technician_name: 'Danny', voided: false, check_in_notes: notes }, {}); x.check_in_notes = notes || ''; return x; };
    const unk = mk('SW-1', 'OP155S001111', 'Unknown', 'returned_from_mts', ''), mtsC = mk('SW-2', 'OP155S002222', 'MTS', 'needs_sorting', 'New app from MTS'), withClinic = mk('SW-3', 'OP155S003333', 'Acme Clinic', 'returned_from_mts', ''), plain = mk('SW-4', 'OP155S004444', 'Unknown', 'checked_in', '');
    APP.data.service = [unk, mtsC, withClinic, plain];
    const ix = historyIndex(APP.data.service), f = x => historyFields(x, APP.data.service, ix);
    const o = { unk: [f(unk).clinic, f(unk).mtsKind], mtsC: [f(mtsC).clinic, f(mtsC).mtsKind], withClinic: [f(withClinic).clinic, f(withClinic).mtsKind], plain: [f(plain).clinic, f(plain).mtsKind] };
    const pop = document.createElement('div'); pop.innerHTML = buildWorkDoneHtml(unk); o.pop = pop.innerText.replace(/\s+/g, ' ');
    const al = { alert_id: 'ALT-9', timestamp: '2026-11-23T14:00:00Z', created_by: 'T', clinic: 'Hastings Chiropractic Center', app_sn: 'OE03500135', app_type: '100 APP', priority_set: 'x', reason: 'HERE', resolved: false, picked_up_by_id: 'u-rob', picked_up_by: 'Robert' };
    APP.data.priorityAlerts = [al];
    const show = status => { APP.data.service = status ? [mk('SW-9', 'OE03500135', 'Hastings Chiropractic Center', status, '')] : []; return importantRowHtml(al).includes('Add to active jobs'); };
    o.btn = { none: show(null), ready: show('checked_in'), active: show('in_progress'), qc: show('pending_final_qc'), shipped: show('shipped') };
    return o;
  });
  ok(r.unk[0] === 'TRT Stock' && r.unk[1] === 'Repaired app from MTS', 'Unknown + Returned from MTS reads TRT Stock, repaired app from MTS: ' + r.unk);
  ok(r.mtsC[0] === 'TRT Stock' && r.mtsC[1] === 'New app from MTS', 'clinic MTS New App reads TRT Stock, new app from MTS: ' + r.mtsC);
  ok(r.withClinic[0] === 'Acme Clinic' && r.withClinic[1] === 'Repaired app from MTS', 'a unit that keeps its clinic name is not renamed: ' + r.withClinic);
  ok(r.plain[0] === 'Unknown' && !r.plain[1], 'an ordinary Unknown job is untouched: ' + r.plain);
  ok(/ClinicTRT Stock/.test(r.pop) && /Came fromRepaired app from MTS/.test(r.pop), 'details say TRT Stock and Repaired app from MTS');
  ok(r.btn.none && r.btn.ready && !r.btn.active && !r.btn.qc && !r.btn.shipped, 'Add to active jobs only before work starts: ' + JSON.stringify(r.btn));
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

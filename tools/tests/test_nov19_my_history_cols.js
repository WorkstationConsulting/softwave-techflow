// Isaac 2026-11-19: My History shows App SN next to the clinic, then Replacement SN when there is one; a passed-but-not-scanned unit reads Passed Final QC, never Shipped.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1300, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    window.toast = () => {}; APP.session = { user_id: 'u1', name: 'Tech', role: 'tech', view_only: false };
    const mk = (id, sn, status, clinic, db, row) => Object.assign(mapServiceRow(Object.assign({ request_id: id, app_sn: sn, clinic_name: clinic, doctor_name: 'Dr', swid: 1, status, app_type: '100 S APP', checked_in_at: '2026-11-17T15:00:00Z', voided: false }, db || {}), {}), Object.assign({ technician: 'Tech' }, row || {}));
    APP.data.service = [mk('A1', 'OP155000001', 'shipped', 'Phase XIV Advisors', { work_done: 'REPAIR-REPLACEMENT', replacement_sn: 'OP155001323' }, { tracking: '1Z999AA10123456784' }),
      mk('A3', 'OP155002046', 'shipped', 'Active Life Chiropractic', { work_done: 'REFURB', replacement_sn: 'OP155002117' }, { tracking: '' }),
      mk('A4', '', 'pending_final_qc', 'Active Life Chiropractic', { work_done: 'REPLACEMENT FOR APP NOT HERE', replacement_sn: 'OP155002046', outgoing_service_job_id: 'A3' }, { technician: 'Other' }),
      mk('A2', 'OP155000002', 'shipped', 'Buhler', { work_done: 'REFURB' }, { tracking: '1Z999AA10123456785', confirmed_shipped_at: '2026-11-18T14:00:00Z' })];
    document.body.insertAdjacentHTML('beforeend', '<input id="myHistorySearch">');
    renderMyHistory();
    const head = [...document.querySelectorAll('#myHistoryBody')[0].closest('table').querySelectorAll('th')].map(x => x.textContent);
    const rows = [...document.querySelectorAll('#myHistoryBody tr')].map(tr => [...tr.children].map(td => td.textContent.trim()));
    const lab = APP.data.service.map(x => { try { return historyRowFacts ? 0 : 0; } catch (e) { return 0; } });
    return { head, rows };
  });
  ok(r.head.slice(0, 4).join('|') === 'Clinic|App SN|Replacement SN|Work', 'columns read Clinic, App SN, Replacement SN, Work: ' + r.head.join('|'));
  const a1 = r.rows.find(x => /OP155000001/.test(x[1])), a2 = r.rows.find(x => /OP155000002/.test(x[1]));
  ok(a1 && a1[2] === 'OP155001323', 'the replacement serial shows when there is one: ' + (a1 && a1[2]));
  ok(a2 && a2[2] === '—', 'a dash when there is none');
  ok(a1 && /PASSED QC/i.test(a1[4]) && !/SHIPPED/i.test(a1[4]), 'passed, not scanned: reads PASSED QC: ' + (a1 && a1[4]));
  ok(a2 && /SHIPPED/i.test(a2[4]), 'scanned out: reads SHIPPED: ' + (a2 && a2[4]));
  const a3 = r.rows.find(x => /OP155002046/.test(x[1]));
  ok(a3 && a3[2] === '—', 'a unit that went out as a replacement shows no old replacement serial on its own stock job: ' + (a3 && a3[2]));
  const src = require('fs').readFileSync(file, 'utf8');
  ok(/['"]Passed Final QC['"]\s*:\s*\(?r\.status/.test(src), 'the Client History status label says Passed Final QC until the shipment is confirmed');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

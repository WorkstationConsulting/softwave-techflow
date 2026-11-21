// Isaac 2026-11-18 (second reply): Important List under Operations, Return to Stock tab not last, replacements for apps not here in their own section.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1300, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {};
    o.nav = {}; for (const role of Object.keys(NAV_SECTIONS)) { const where = []; NAV_SECTIONS[role].forEach(sec => sec.items.forEach(i => { if (i.id === 'cs') where.push(sec.section); })); o.nav[role] = where; o.empty = (o.empty || []).concat(NAV_SECTIONS[role].filter(sec => !sec.items.length).map(sec => role + ':' + sec.section)); }
    const tabs = [...document.querySelectorAll('.subtabs .stab')].map(t => t.id); o.rtsIdx = tabs.indexOf('stabRtsBill'); o.total = tabs.length; o.checkIdx = tabs.indexOf('stabCheckIn');
    // section split, with stubbed data
    const mk = (id, sn, work, repl, clinic) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: clinic, doctor_name: 'Dr T', swid: 1, status: 'shipped', work_done: work, replacement_sn: repl, app_type: '100 APP', checked_in_at: '2026-11-17T15:00:00Z', work_completed_at: '2026-11-17T16:00:00Z', voided: false }, {});
    APP.data.service = [mk('SW-N1', 'OP155009001', 'REPLACEMENT FOR APP NOT HERE', 'OP155009101', 'Clinic Alpha'), mk('SW-N2', 'OP155009002', 'REPLACEMENT FOR APP NOT HERE', 'OP155009102', 'Clinic Beta'), mk('SW-N3', 'OP155009003', 'REPLACEMENT', 'OP155009103', 'Clinic Gamma')];
    const rows = [
      { id: 1, request_id: 'SW-N2', received_serial: null, received_from_clinic: 'Clinic Beta', replaced_by_serial: 'OP155009102', replaced_clinic: 'Clinic Beta', created_at: '2026-11-17T16:00:00Z' },   // job row, original still blank -> not-here section
      { id: 2, request_id: 'SW-X', received_serial: 'OP155008888', received_from_clinic: 'Clinic Delta', replaced_by_serial: 'OP155009777', replaced_clinic: 'Clinic Delta', created_at: '2026-11-16T16:00:00Z' }, // Taylor check-in, original received -> stays in Awaiting Original Return
      { id: 3, request_id: 'SW-N3', received_serial: null, received_from_clinic: 'Clinic Gamma', replaced_by_serial: 'OP155009103', replaced_clinic: 'Clinic Gamma', created_at: '2026-11-16T16:00:00Z' }  // plain REPLACEMENT job: not a not-here job
    ];
    sb.from = () => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: rows, error: null }) : () => q }); return q; };
    await renderReplacedStockTab();
    o.nh = document.getElementById('notHereBody').innerText.replace(/\s+/g, ' '); o.rest = document.getElementById('replacedStockBody').innerText.replace(/\s+/g, ' ');
    o.restTitle = document.querySelector('#replacedStockPanel .p-title').textContent; o.nhHidden = document.getElementById('notHerePanel').style.display === 'none'; o.nhCount = (document.getElementById('notHereCount')||{}).textContent; o.restCount = document.getElementById('replacedStockCount').textContent;
    return o;
  });
  ok(r.nav.admin.join() === 'OPERATIONS' && r.nav.billing.join() === 'OPERATIONS' && r.nav.cs.join() === 'OPERATIONS', 'Important List is under Operations for admin, billing and customer service: ' + JSON.stringify(r.nav));
  ok(!(r.empty || []).length, 'no side-menu section is left empty: ' + (r.empty || []).join());
  ok(r.rtsIdx >= 0 && r.rtsIdx < r.total - 3, 'Return to Stock tab is no longer last (position ' + (r.rtsIdx + 1) + ' of ' + r.total + ')');   // 2026-11-21: it now sits right after TRT Stock
  // 2026-11-20 (Isaac): one list again, titled Awaiting Original Return - Replacement for App Not Here, because the original serials are not all known
  ok(/OP155009101/.test(r.rest) && /Clinic Alpha/.test(r.rest) && /OP155009102/.test(r.rest), 'the replacements for apps not here are in the one Awaiting Original Return list (original blank)');
  ok(!/OP155009777/.test(r.rest) && /OP155009103/.test(r.rest), 'Waiting Return (Isaac 2026-11-21) lists the units still waiting (original serial blank), not the one Taylor already received');
  ok(r.restCount === '3', 'the count is the units still waiting: ' + r.restCount);
  ok(/Waiting Return/.test(r.restTitle) && r.nhHidden, 'the list is titled Waiting Return and the separate section is hidden: ' + r.restTitle);
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

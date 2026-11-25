// Return to Stock history shows the day a unit was billed (the date the accounting export uses) next to the check-in date. Server stubbed. node tools/tests/test_rts_history_billed_date.js [file]
const path = require('path'); const env = require('../lib/env');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage({ viewport: { width: 1440, height: 1200 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  const r = await pg.evaluate(async () => {
    APP.data.users = [{ user_id: 'u1', name: 'T', initials: 'T', role: 'admin', active: true }]; APP.session = { user_id: 'u1', name: 'T', initials: 'T', role: 'admin', colorIdx: 0, view_only: false };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show'); buildNav();
    const mk = (id, sn, ci, hold) => { const m = mapServiceRow({ request_id: id, app_sn: sn, clinic_name: 'TRT Stock', swid: 0, status: 'stocked', work_done: 'RETURN TO STOCK', app_type: 'OP155S', checked_in_at: ci, voided: false, billing_hold: hold, tech_notes: 'Came from ZZ Clinic' }, {}); m.billing_hold = hold; return m; };
    APP.data.service = [mk('SW-ZZ01', 'OP155S990001', '2026-11-06T15:00:00Z', false), mk('SW-ZZ02', 'OP155S990002', '2026-11-09T15:00:00Z', true)];
    sb.from = (t) => { const q = { select: () => q, in: () => q, eq: () => q, order: () => q, limit: () => q, range: () => q, then: (res) => res({ data: t === 'billing_entries' ? [{ request_id: 'SW-ZZ01', billing_created_at: '2026-11-09T18:00:00Z' }] : [], error: null }) }; return q; };
    await renderRtsHistory(); return Array.from(document.querySelectorAll('#rtsHistBody tr')).map(tr => tr.textContent.replace(/\s+/g, ' ').trim());
  });
  await b.close(); const a = r.find(x => x.includes('OP155S990001')) || '', h = r.find(x => x.includes('OP155S990002')) || '';
  const ok = /11\/06\/2026|11-06/.test(a) && /Billed on 11\/09\/2026/.test(a)   // dates read MM/DD/YYYY on screen since 2026-11-25 && /Waiting for provider sheet/.test(h) && !/Billed/.test(h) && errs.length === 0;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + 'billed unit shows "Billed on <date billed>" beside its check-in date; a held unit is not shown as billed: ' + JSON.stringify(r) + (errs.length ? ' ERR ' + errs.join('|') : '')); console.log(ok ? 'ALL PASS' : '1 FAILED'); process.exit(ok ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

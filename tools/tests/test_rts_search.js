// Return to Stock tab quick search (Isaac 2026-11-10): one box filters the waiting list, the history and Awaiting Original Return by serial, clinic it came from, or replacement serial. Server stubbed. node tools/tests/test_rts_search.js [file]
const path = require('path'); const env = require('../lib/env');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage({ viewport: { width: 1440, height: 1100 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  const r = await pg.evaluate(async () => {
    APP.data.users = [{ user_id: 'u1', name: 'T', initials: 'T', role: 'admin', active: true }]; APP.session = { user_id: 'u1', name: 'T', initials: 'T', role: 'admin', colorIdx: 0, view_only: false }; window.toast = () => {};
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show'); buildNav();
    const mk = (id, sn, from, hold) => { const m = mapServiceRow({ request_id: id, app_sn: sn, clinic_name: 'TRT Stock', swid: 0, status: 'stocked', work_done: 'RETURN TO STOCK', app_type: 'OP155S', checked_in_at: '2026-11-09T15:00:00Z', voided: false, billing_hold: hold, tech_notes: 'Came from ' + from }, {}); m.billing_hold = hold; return m; };
    APP.data.service = [mk('SW-ZZ01', 'OP155S990001', 'Wellspring Chiropractic', true), mk('SW-ZZ02', 'OP155S990002', 'Alpha Health', true), mk('SW-ZZ03', 'OP155S990003', 'Wellspring Chiropractic', false)];
    sb.from = (t) => { const q = { select: () => q, in: () => q, eq: () => q, order: () => q, limit: () => q, range: () => q, then: (res) => res({ data: t === 'clinic_replaced_stock' ? [{ id: 1, received_from_clinic: 'Wellspring Chiropractic', received_serial: '', replaced_by_serial: 'OP155S777777', replaced_clinic: 'Wellspring Chiropractic', created_by: 'u1', created_at: '2026-11-09T10:00:00Z' }, { id: 2, received_from_clinic: 'Alpha Health', received_serial: '', replaced_by_serial: 'OP155S888888', replaced_clinic: 'Alpha Health', created_by: 'u1', created_at: '2026-11-09T10:00:00Z' }] : [], error: null }) }; return q; };
    const out = {}; const input = document.getElementById('rtsSearch'); out.hasBox = !!input;
    const counts = async () => { await renderRtsBillTab(); await new Promise(r => setTimeout(r, 150)); return { waiting: document.querySelectorAll('#rtsBillBody tr').length, history: document.querySelectorAll('#rtsHistBody tr').length, awaiting: document.querySelectorAll('#replacedStockBody tr').length, waitingText: document.getElementById('rtsBillBody').textContent }; };
    input.value = ''; out.all = await counts();
    input.value = 'wellspring'; out.clinic = await counts();
    input.value = '990002'; out.serial = await counts();
    input.value = 'OP155S888888'; out.replacement = await counts();
    input.value = 'zzzz-nothing'; out.none = await counts();
    return out;
  });
  await b.close();
  ok(r.hasBox, 'the Return to Stock tab has a search box');
  ok(r.all.waiting === 2 && r.all.history === 3 && r.all.awaiting === 2, 'no search: 2 waiting, 3 in history, 2 awaiting original return: ' + JSON.stringify([r.all.waiting, r.all.history, r.all.awaiting]));
  ok(r.clinic.waiting === 1 && r.clinic.history === 2 && r.clinic.awaiting === 1, 'search by the clinic it came from narrows all three lists: ' + JSON.stringify([r.clinic.waiting, r.clinic.history, r.clinic.awaiting]));
  ok(r.serial.waiting === 1 && /990002/.test(r.serial.waitingText) && r.serial.history === 1, 'search by serial finds that one unit');
  ok(r.replacement.awaiting === 1, 'search by a replacement serial finds its Awaiting Original Return row');
  ok(/Nothing is waiting|empty|No units/i.test(r.none.waitingText) || r.none.waiting === 1, 'a search with no match shows the empty message, not stale rows');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

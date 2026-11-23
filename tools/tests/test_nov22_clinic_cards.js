// Isaac 2026-11-22: a clinic search lists every record as a drop-down; the closed line says where the unit is now; the steps inside run newest first; check-in reads "Checked in by <name>".
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 900, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    const o = {}; window.toast = () => {}; APP.session = { user_id: 'u1', name: 'Admin', role: 'admin', view_only: false };
    APP.data.users = [{ user_id: 'u-t', name: 'Taylor', role: 'admin', active: true }, { user_id: 'u-i', name: 'Isaac', role: 'admin', active: true }];
    const audit = [{ created_at: '2026-11-20T16:26:00Z', actor: 'u-t', action: 'Unit checked in', detail: null, request_id: 'SW-1' }, { created_at: '2026-11-20T16:30:00Z', actor: 'u-i', action: 'Job claimed', detail: null, request_id: 'SW-1' }, { created_at: '2026-11-20T18:00:00Z', actor: 'u-i', action: 'Sent to Final QC', detail: null, request_id: 'SW-1' }];
    sb.from = (tb) => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: tb === 'audit_log' ? audit : [], error: null }) : () => q }); return q; };
    const mk = (id, sn, status, day) => mapServiceRow({ request_id: id, service_display_id: 'SRV-' + id, app_sn: sn, clinic_name: 'Lakes Family Chiropractic', doctor_name: 'Dr', swid: 1, status, work_done: 'REFURB', app_type: '100 APP', checked_in_at: day + 'T15:00:00Z', technician_name: 'Danny', voided: false }, {});
    const stk = mk('SW-9', 'OP155S000919', 'shipped', '2026-10-20'); stk.clinic = 'TRT Stock'; const orig = mk('SW-8', 'OP155S000777', 'stocked', '2026-10-28'); orig.clinic = 'TRT Stock'; const rpl = mk('SW-3', '', 'shipped', '2026-10-28'); rpl.replacement_sn = 'OP155S000919'; rpl.tracking = '1Z999'; rpl.confirmed_shipped_at = '2026-10-28T20:00:00Z'; rpl.work_done = 'REPLACEMENT FOR APP NOT HERE';
    APP.data.service = [mk('SW-1', 'OP155S000001', 'pending_final_qc', '2026-11-20'), mk('SW-2', 'OP155S000002', 'in_progress', '2026-11-10')].concat([rpl, stk, orig]); APP.data.applicators = [];
    document.body.insertAdjacentHTML('beforeend', '<div id="serialLookupResult" style="position:fixed;inset:0;z-index:99999;background:#fff;color:#111;padding:16px;overflow:auto"></div>');
    renderSerialLookupResultFor('Lakes Family'); o.rplCard = (() => { const c = [...document.querySelectorAll('#serialLookupResult details.cr-card')].find(x => /SW-3/.test(x.textContent)); if (!c) return null; const b = c.querySelector('.cr-body'); return { strip: c.querySelector('.cr-now').innerText.replace(/\s+/g, ' '), gridBeforeFlow: b.querySelector('.mv-grid').compareDocumentPosition(b.querySelector('.mv-flow')) & 4 }; })(); const cp = document.createElement('div'); cp.id = 'shotCopy'; cp.style.cssText = 'position:fixed;left:0;top:0;width:620px;z-index:999999;background:#e8ecf4;padding:20px'; cp.innerHTML = '<div class="panel pp" style="padding:16px">' + document.getElementById('serialLookupResult').innerHTML + '</div>'; cp.querySelector('details').open = true; document.body.appendChild(cp);
    const cards = [...document.querySelectorAll('#serialLookupResult details.cr-card')]; o.n = cards.length; o.closed = cards.every(c => !c.open);
    o.preview = cards.map(c => c.querySelector('summary').innerText.replace(/\s+/g, ' '));
    cards[0].open = true;
    return new Promise(res => setTimeout(() => { o.flow = cards[0].querySelector('.mv-flow').innerText.replace(/\s+/g, ' '); o.nums = [...cards[0].querySelectorAll('.mv-step')].map(e => '"' + e.style.getPropertyValue('--n') + '"'); res(o); }, 300));
  });
  ok(r.n === 3 && r.closed, 'each record is a closed drop-down: ' + r.n);
  ok(r.preview.every(p => /Status|Sent out/.test(p) && !/Right now/.test(p)), 'the closed line is labelled Status and shows where the unit is now: ' + JSON.stringify(r.preview));
  ok(/Sent to Final QC|sent it to Final QC.*grabbed the job.*Checked in by Taylor/.test(r.flow) && !/at the desk/.test(r.flow), 'steps newest first, check-in says Checked in by Taylor: ' + r.flow);
  ok(JSON.stringify(r.nums) === JSON.stringify(['"3"', '"2"', '"1"']), 'numbers follow when it happened: ' + JSON.stringify(r.nums));
  ok(r.rplCard && /Sent out OP155S000919/.test(r.rplCard.strip) && !/In TRT Stock/.test(r.rplCard.strip), 'a replacement record says where the unit that went out is, not the old unit: ' + JSON.stringify(r.rplCard));
  ok(r.rplCard && r.rplCard.gridBeforeFlow, 'details come first, step by step below them');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  console.log('LEN', await pg.evaluate(() => (document.getElementById('serialLookupResult')||{innerHTML:''}).innerHTML.length)); await pg.waitForTimeout(500); await pg.locator('#shotCopy').screenshot({ path: 'c:/tmp/clinic_cards.png' }).catch(() => {});
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

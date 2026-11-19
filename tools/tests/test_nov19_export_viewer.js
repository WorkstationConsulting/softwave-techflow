// Isaac 2026-11-19: admins see a read-only list of Amanda's accounting exports on the Billing Log, and can read the lines of any one. Nothing is written or downloaded.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {}; const writes = []; let downloads = 0; HTMLAnchorElement.prototype.click = () => { downloads++; };
    APP.data.users = [{ user_id: 'u-am', name: 'Amanda', role: 'billing', active: true }, { user_id: 'u-is', name: 'Isaac', role: 'admin', active: true }];
    const mk = (id, sn, clinic, wc) => Object.assign(mapServiceRow({ request_id: id, app_sn: sn, clinic_name: clinic, doctor_name: 'Dr', swid: 1, status: 'shipped', app_type: '100 APP', checked_in_at: '2026-11-12T15:00:00Z', work_completed_at: wc, work_done: 'REFURB', voided: false }, {}), { billed_date: wc.slice(0, 10), billing_status: 'READY', db_billing_status: 'READY', tracking: '1Z999' });
    APP.data.service = [mk('A', 'OP155000001', 'Clinic A', '2026-11-12T16:00:00Z'), mk('B', 'OP155000002', 'Clinic B', '2026-11-12T17:00:00Z'), mk('C', 'OP155000003', 'Clinic C', '2026-11-20T17:00:00Z')];
    const exp = [{ exported_by: 'u-am', exported_at: '2026-11-13T22:05:00Z', range_start: '2026-11-12', range_end: '2026-11-12' }, { exported_by: 'u-am', exported_at: '2026-11-10T22:05:00Z', range_start: '2026-11-09', range_end: '2026-11-09' }];
    const lines = [{ created_at: '2026-11-13T22:05:30Z', actor: 'u-am', detail: '2 rows · 2026-11-12 to 2026-11-12 · by QC pass · READY · SoftWave_Accounting_x.csv' }];
    sb.from = (t) => { const q = new Proxy({}, { get: (_, k) => { if (k === 'then') return (res) => res({ data: t === 'audit_log_exports' ? exp : lines, error: null }); if (['insert', 'update', 'delete', 'upsert'].includes(k)) return (...a) => { writes.push(t + ':' + k); return q; }; return () => q; } }); return q; };
    document.querySelectorAll('.view').forEach(v => v.classList.remove('on')); const v = document.getElementById('view-billing'); v.classList.add('on'); v.style.display = 'block'; document.body.classList.add('app-on');
    const panel = () => document.getElementById('exportViewerPanel');
    APP.session = { user_id: 'u-am', name: 'Amanda', role: 'billing', view_only: false }; APP.ui.exportViewLoaded = false; renderBillingTable(); o.hiddenForBilling = panel().style.display === 'none';
    APP.session = { user_id: 'u-is', name: 'Isaac', role: 'admin', view_only: false }; APP.ui.exportViewLoaded = false; renderBillingTable(); await new Promise(r => setTimeout(r, 300));
    o.shown = panel().style.display !== 'none'; const tr = [...document.querySelectorAll('#exportViewerBody tbody tr')].map(t => t.innerText.replace(/\s+/g, ' ').trim()); o.tr = tr;
    exportViewerShow(0); const lt = document.getElementById('exportViewerLines'); o.lines0 = lt.querySelectorAll('tbody tr').length; o.said = /the export said 2/.test(lt.innerText); o.cellA = /Clinic A/.test(lt.innerText) && /Clinic B/.test(lt.innerText) && !/Clinic C/.test(lt.innerText);
    o.sameAsExport = getAccountingRows('2026-11-12', '2026-11-12', 'qc').filter(r => r.billing_status === 'READY').length === o.lines0;
    exportViewerShow(1); o.old = /did not record its date basis/.test(document.getElementById('exportViewerLines').innerText); exportViewerShow(1, 'completed', ''); o.changed = /No lines match/.test(document.getElementById('exportViewerLines').innerText) ? 0 : 1;
    o.writes = writes.length; o.downloads = downloads; return o;
  });
  ok(r.hiddenForBilling, 'the panel is hidden for a non-admin');
  ok(r.shown && r.tr.length === 2 && /Amanda/.test(r.tr[0]) && /Final QC pass/.test(r.tr[0]) && /READY/.test(r.tr[0]) && /SoftWave_Accounting_x\.csv/.test(r.tr[0]), 'an admin sees who exported, the range, and the richer line joined on when there is one: ' + (r.tr || []).join(' | '));
  ok(/not recorded/.test(r.tr[1]), 'an older export that recorded no basis says so');
  ok(r.lines0 === 2 && r.cellA && r.said && r.sameAsExport, 'View lines rebuilds the lines for that range with the export\'s own row builder (' + r.lines0 + ' lines, the export said 2)');
  ok(r.old && r.changed === 0, 'an older export lets the date basis and status be chosen (no lines match that day with those settings)');
  ok(r.writes === 0 && r.downloads === 0, 'nothing is written and nothing is downloaded');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

// Isaac 2026-11-20: with the pressure sensor with oil part chosen, the work cannot be saved as a plain REFURB (it must be Repair + Refurb). Nothing is written.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1300, height: 900 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; const toasts = []; window.toast = (m) => toasts.push(String(m)); let apiCalls = 0; window.api = async () => { apiCalls++; return { ok: true }; };
    APP.session = { user_id: 'u1', name: 'Tech', role: 'tech', view_only: false };
    const sr = mapServiceRow({ request_id: 'SW-T1', app_sn: 'OP155000001', clinic_name: 'Clinic', swid: 1, status: 'in_progress', work_done: 'REFURB', app_type: '100 APP', checked_in_at: '2026-11-18T15:00:00Z', voided: false }, {}); sr.technician = 'Tech'; APP.data.service = [sr];
    const mkInput = (id, v) => { const e = document.createElement('input'); e.id = id; e.value = v; document.body.appendChild(e); return e; };
    mkInput('jw-SW-T1', 'REFURB'); mkInput('jt-SW-T1', '100 APP'); mkInput('jpl-SW-T1', 'https://x.example/sheet');
    let parts = 'pressure sensor w/ oil, electode-replaced'; window.getRepairTags = () => parts;
    await saveInlineUpdate('SW-T1', true, true); o.refurbOil = { toast: toasts.slice(-1)[0] || '', api: apiCalls };
    document.getElementById('jw-SW-T1').value = 'REPAIR-REFURB'; toasts.length = 0; apiCalls = 0; await saveInlineUpdate('SW-T1', true, true); o.repairRefurb = { blocked: toasts.some(t => /Repair \+ Refurb, not Refurb/.test(t)) };
    document.getElementById('jw-SW-T1').value = 'REFURB'; parts = 'electode-replaced'; toasts.length = 0; await saveInlineUpdate('SW-T1', true, true); o.plainRefurb = { blocked: toasts.some(t => /Repair \+ Refurb, not Refurb/.test(t)) };
    return o;
  });
  ok(/Repair \+ Refurb, not Refurb/.test(r.refurbOil.toast) && r.refurbOil.api === 0, 'REFURB with the pressure sensor with oil part is refused before anything is saved: ' + r.refurbOil.toast);
  ok(r.repairRefurb.blocked === false, 'Repair + Refurb with that part is not stopped by this rule');
  ok(r.plainRefurb.blocked === false, 'a plain REFURB with only an electrode is not stopped by this rule');
  const src = require('fs').readFileSync(file, 'utf8').replace(/\s+/g, '');
  ok(/OIL_SENSOR_TAG\.test\(getRepairTags\(["']quPartsTags["']\)\)/.test(src), 'Quick Update has the same rule');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

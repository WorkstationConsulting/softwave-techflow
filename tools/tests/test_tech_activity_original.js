// Isaac 2026-10-21: Tech Activity said "No serial" and "REPLACEMENT FOR APP NOT HERE" for a replacement sent for a unit that WAS here (The Spine Work Chiro: OP15500971 went to MTS, OP155004113 went out).
// Rules on EVERY real replacement fulfillment record: the clinic's own unit is named only when the data records it (a live job for the same clinic with the same replacement serial), never invented;
// a fulfillment with no such unit stays exactly as before; nothing else's label changes; the stored work type is never touched (billing and Final QC route on it). Writes nothing.
// Optional argv[2] = page to test.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const raw = await q("select * from service_requests where coalesce(voided,false)=false order by checked_in_at desc limit 5000");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1400, height: 1100 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(async ({ users, raw }) => {
    const out = {}; window.toast = () => {};
    APP.data.users = users; APP.data.applicators = []; APP.data.customers = [];
    APP.session = { user_id: users[0].user_id, name: users[0].name, initials: users[0].initials, role: 'admin', colorIdx: 0 };
    APP.data.service = raw.map(x => mapServiceRow(x, {}));
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    const fulfil = APP.data.service.filter(isFulfillmentRecord);
    out.n = fulfil.length; out.bad = []; out.named = 0; out.unnamed = 0;
    for (const r of fulfil) {
      const rsn = String(r.replacement_sn || '').trim().toUpperCase();
      const cands = raw.filter(x => x.request_id !== r.request_id && x.app_sn && String(x.replacement_sn || '').trim().toUpperCase() === rsn && x.clinic_name === raw.find(y => y.request_id === r.request_id).clinic_name && !(/REPLACEMENT FOR APP NOT HERE/i.test(x.work_done || '') && /replacement sent with the (returned|MTS) unit/i.test(x.tech_notes || '')) ).map(x => x.app_sn);
      const o = fulfillmentOriginal(r);
      if (cands.length) { out.named++; if (!o || !cands.includes(o.app_sn)) out.bad.push([r.request_id, 'wrong or missing', o && o.app_sn, cands]); }
      else { out.unnamed++; if (o) out.bad.push([r.request_id, 'invented', o.app_sn]); }
    }
    // nothing that is not a fulfillment record changes
    const others = APP.data.service.filter(x => !isFulfillmentRecord(x)).slice(0, 600);
    out.othersTouched = others.filter(x => fulfillmentOriginal(x) !== null || /original was here/.test(techActivityWorkLabel(x))).length;
    // the stored work type is never changed
    out.workDoneIntact = fulfil.every(r => /REPLACEMENT FOR APP NOT HERE/i.test(r.work_done));
    // the Spine Work Chiro case
    const sp = APP.data.service.find(x => x.request_id === 'SW-3580');
    if (sp) {
      const o = fulfillmentOriginal(sp); out.spine = { original: o && o.app_sn, label: techActivityWorkLabel(sp), text: o ? replacementForText(sp, o) : '' };
      const day = shopDayFromTs(sp.work_completed_at); document.getElementById('techActivityDate').value = day; renderTechActivity();
      const gi = techActivityGroups.indexOf(sp.technician); showTechActivityDetail(gi);
      const rows = Array.from(document.querySelectorAll('#techActivityBody .ready-row')).map(x => x.textContent.replace(/\s+/g, ' '));
      out.spine.row = rows.find(t => t.includes('SW-3580')) || '(row not found)';
      out.spine.popup = buildWorkDoneHtml(sp).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    }
    // a fulfillment with no unit on file stays as before (synthetic)
    const lone = mapServiceRow({ request_id: 'SW-Z900', app_sn: null, replacement_sn: 'OP155S99900', clinic_name: 'Nowhere Clinic', swid: 5, status: 'pending_final_qc', work_done: 'REPLACEMENT FOR APP NOT HERE', tech_notes: 'replacement sent with the returned unit', checked_in_at: '2026-10-21T14:00:00Z', work_completed_at: '2026-10-21T14:00:00Z', voided: false, technician: users[0].user_id }, {});
    APP.data.service.push(lone); out.lone = { original: fulfillmentOriginal(lone), label: techActivityWorkLabel(lone) };
    return out;
  }, { users, raw });
  await b.close();
  ok(r.n >= 1 && r.bad.length === 0, 'checked ' + r.n + ' real fulfillment records: ' + r.named + ' name the clinic\'s own unit (only where the data records it), ' + r.unnamed + ' have none and stay as before ' + JSON.stringify(r.bad.slice(0, 3)));
  ok(r.othersTouched === 0, 'no other job (600 checked) is affected');
  ok(r.workDoneIntact, 'the stored work type stays "REPLACEMENT FOR APP NOT HERE" (billing and Final QC still route on it)');
  ok(r.spine && r.spine.original === 'OP15500971', 'Spine Work Chiro: the original unit is OP15500971: ' + (r.spine && r.spine.original));
  ok(r.spine && r.spine.label === 'REPLACEMENT (original was here)', 'Tech Activity label: "' + (r.spine && r.spine.label) + '"');
  ok(r.spine && /OP15500971/.test(r.spine.row) && !/No serial/.test(r.spine.row) && /original sent to MTS/.test(r.spine.row) && /OP155004113/.test(r.spine.row), 'the Tech Activity row names OP15500971, says it went to MTS and shows OP155004113 as the replacement: "' + (r.spine && r.spine.row) + '"');
  ok(r.spine && /Replacing/.test(r.spine.popup) && /OP15500971/.test(r.spine.popup) && !/APP NOT HERE/i.test(r.spine.popup), 'the Work Done popup says "Replacing OP15500971", not "app not here"');
  ok(r.lone.original === null && /^REPLACEMENT FOR APP NOT HERE/.test(r.lone.label), 'a fulfillment with no unit on file still reads as before: "' + r.lone.label + '"');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

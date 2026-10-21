// Isaac 2026-10-21: "REPLACEMENT FOR APP NOT HERE" is only for a unit that is not in the building at all. His five terms on the export:
//   Replacement for unit here | Replacement for app not here | Sent to MTS waiting for replacement | Sent to MTS replaced | Sent to MTS doesn't need replacement.
// Rules asserted on EVERY real row, with the expected wording recomputed here from the raw database rows (independent of the code under test):
//  (1) a replacement record whose clinic's own unit is on file: "REPLACEMENT FOR UNIT HERE (original <serial>)", Outcome "Replacement for unit here", and the words "APP NOT HERE" are gone;
//  (2) a replacement record with no such unit on file reads exactly as before ("app not here");
//  (3) a "REPAIR-SENT TO MTS" row: "... · REPLACED (replacement <serial>)" when one is recorded; "... · WAITING FOR REPLACEMENT" at status Waiting for Replacement / Backlog with none;
//      "... · DOES NOT NEED REPLACEMENT" for a TRT Stock unit at MTS with none; a clinic unit at MTS with none cannot be told apart from the data and is left exactly as it was;
//  (4) no other row's What was done or Outcome changes, and nothing stored is touched. Writes nothing. Optional argv[2] = page to test.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const raw = await q("select * from service_requests where coalesce(voided,false)=false order by checked_in_at desc limit 5000");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1300, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(async ({ users, raw }) => {
    const out = { bad: [], replaced: 0, waiting: 0, noNeed: 0, mtsPlain: 0, fulfilNamed: 0, fulfilPlain: 0, other: 0, otherChanged: [], plainList: [] };
    APP.data.users = users; APP.data.applicators = []; APP.data.customers = [];
    APP.session = { user_id: users[0].user_id, name: users[0].name, initials: users[0].initials, role: 'admin', colorIdx: 0 };
    const rawBy = Object.fromEntries(raw.map(x => [x.request_id, x]));
    APP.data.service = raw.map(x => mapServiceRow(x, {}));
    const isFul = (x) => /REPLACEMENT FOR APP NOT HERE/i.test(x.work_done || '') && String(x.replacement_sn || '').trim() && /replacement sent with the (returned|MTS) unit/i.test(x.tech_notes || '');
    for (const m of APP.data.service) {
      const x = rawBy[m.request_id]; const ex = accountingRowFields(m);
      const rsn = String(x.replacement_sn || '').trim().toUpperCase();
      let expectWd = x.work_done || '', expectOut = null, kind = 'other';
      if (isFul(x)) {
        const orig = raw.filter(y => y.request_id !== x.request_id && y.app_sn && String(y.replacement_sn || '').trim().toUpperCase() === rsn && y.clinic_name === x.clinic_name && !isFul(y)).sort((a, b) => String(b.checked_in_at || '').localeCompare(String(a.checked_in_at || '')))[0];
        if (orig) { kind = 'fulfilNamed'; expectWd = 'REPLACEMENT FOR UNIT HERE (original ' + orig.app_sn + ')'; expectOut = 'Replacement for unit here'; }
        else kind = 'fulfilPlain';
      } else if (/SENT TO MTS/i.test(x.work_done || '')) {
        if (rsn) { kind = 'replaced'; expectWd = x.work_done + ' · REPLACED (replacement ' + String(x.replacement_sn).trim() + ')'; }
        else if (x.status === 'waiting_replacement' || x.status === 'backlog') { kind = 'waiting'; expectWd = x.work_done + ' · WAITING FOR REPLACEMENT'; }
        else if (x.status === 'to_mts' && /^trt stock$/i.test((x.clinic_name || '').trim())) { kind = 'noNeed'; expectWd = x.work_done + ' · DOES NOT NEED REPLACEMENT'; }
        else { kind = 'mtsPlain'; out.plainList.push((x.app_sn || 'no serial') + ' · ' + x.clinic_name + ' · ' + x.status); }
      }
      out[kind]++;
      if (ex.work_done !== expectWd) out.bad.push([x.request_id, kind, ex.work_done, expectWd]);
      if (expectOut !== null && ex.outcome !== expectOut) out.bad.push([x.request_id, kind, 'outcome', ex.outcome]);
      if (kind === 'fulfilPlain' && !/Replacement For App Not Here/i.test(ex.outcome)) out.bad.push([x.request_id, 'plain outcome changed', ex.outcome]);
      if (kind === 'other' && ex.work_done !== (x.work_done || '')) out.otherChanged.push(x.request_id);
      if (/APP NOT HERE/i.test(ex.work_done) && kind === 'fulfilNamed') out.bad.push([x.request_id, 'still says app not here']);
      if (m.work_done !== (x.work_done || '')) out.bad.push([x.request_id, 'stored work type changed', m.work_done]);
    }
    return out;
  }, { users, raw });
  await b.close();
  const total = r.replaced + r.waiting + r.noNeed + r.mtsPlain + r.fulfilNamed + r.fulfilPlain + r.other;
  ok(total > 1000 && r.bad.length === 0, 'checked ' + total + ' real rows; every What was done / Outcome matches the rules ' + JSON.stringify(r.bad.slice(0, 3)));
  console.log('      Replacement for unit here: ' + r.fulfilNamed + ' | Replacement for app not here (unchanged): ' + r.fulfilPlain + ' | Sent to MTS replaced: ' + r.replaced + ' | waiting for replacement: ' + r.waiting + ' | does not need replacement (TRT Stock units): ' + r.noNeed + ' | clinic units at MTS, left as they were: ' + r.mtsPlain);
  if (r.plainList.length) console.log('      left as they were: ' + r.plainList.join(' ; '));
  ok(r.fulfilNamed > 0 && r.replaced > 0 && r.waiting > 0 && r.noNeed > 0, 'there are real rows of every kind, so every rule is really exercised');
  ok(r.otherChanged.length === 0, 'no other row changed (' + r.other + ' unchanged)');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

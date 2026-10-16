// Serial correction reaches the billing line (serial only, only if it still holds the old serial); Ready Queue sort-back is unclaimed unless work was completed.
// Real production users/rows for context, server stubbed, writes recorded not sent. Optional argv[2] = file.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => { for (let i = 0; i < 3; i++) { const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) }); const x = await r.text(); try { return JSON.parse(x); } catch (e) { await new Promise(r => setTimeout(r, 3000)); } } throw new Error('api'); };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async ({ users }) => {
    const out = {}; window.toast = () => {}; window.confirm = () => true;
    const who = (n) => { const u = users.find(x => x.name === n); APP.session = { user_id: u.user_id, name: u.name, initials: u.initials, role: u.role, colorIdx: 0 }; return u; };
    APP.data.users = users.map(u => Object.assign({}, u)); APP.data.applicators = [];
    const writes = []; const refresh = window.refreshServiceData; window.refreshServiceData = async () => {};
    sb.from = (tb) => { const rec = { tb, op: null, payload: null, eqs: [] }; writes.push(rec); const chain = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [{ request_id: 'x' }], error: null }).then(res, rej); if (k === 'single' || k === 'maybeSingle') return () => Promise.resolve({ data: {}, error: null }); return (...a) => { if (['update', 'insert', 'upsert', 'delete'].includes(k)) { rec.op = k; rec.payload = a[0]; } if (k === 'eq') rec.eqs.push(a); return chain; }; } }); return chain; };
    const mk = (id, o) => Object.assign(mapServiceRow({ request_id: id, app_sn: 'OP155S990001', clinic_name: 'ZZ TEST CLINIC', swid: 1, status: 'needs_sorting', work_done: '', app_type: '100 S APP', checked_in_at: '2026-10-09T15:00:00Z', voided: false, priority: 'regular' }, {}), o);
    const upd = (tb) => writes.filter(w => w.tb === tb && w.op === 'update');
    // --- Ready Queue sort-back
    const cornelia = users.find(u => u.name === 'Cornelia');
    const rows = () => { APP.data.service = [mk('SW-T1', { technician: 'Cornelia' }), mk('SW-T2', { technician: 'Cornelia', work_completed_at: '2026-10-09T16:00:00Z' }), mk('SW-T3', {})]; };
    out.sort = {};
    for (const [who_, dest] of [['Taylor', 'WORK'], ['Taylor', 'READY'], ['Taylor', 'REFURB'], ['Isaac', 'READY']]) {
      who(who_); for (const id of ['SW-T1', 'SW-T2', 'SW-T3']) { rows(); writes.length = 0; try { await sortTriageRow(id, dest); } catch (e) { out.err = String(e); } const u = upd('service_requests')[0]; out.sort[who_ + ':' + dest + ':' + id] = u ? u.payload : null; }
    }
    // tech claims on WORK, unchanged
    who('Cornelia'); rows(); writes.length = 0; await sortTriageRow('SW-T3', 'WORK'); out.claim = (upd('service_requests')[0] || {}).payload;
    // --- edit_check_in
    who('Magen');
    const edit = async (sn, clinic) => { APP.data.service = [mk('SW-T4', { status: 'In Progress' })]; writes.length = 0; await api('edit_check_in', { request_id: 'SW-T4', app_sn: sn, clinic }); return { bill: upd('billing_entries').map(w => ({ p: w.payload, eqs: w.eqs })), svc: upd('service_requests').length }; };
    out.editSerial = await edit('OP155S990002', 'ZZ TEST CLINIC');
    out.editSame = await edit('OP155S990001', 'ZZ TEST CLINIC');
    out.editClinic = await edit('OP155S990001', 'ZZ OTHER CLINIC');
    return out;
  }, { users });
  await b.close();
  const S = r.sort;
  ok(!r.err, 'no error ' + (r.err || ''));
  for (const k of ['Taylor:WORK', 'Taylor:READY', 'Taylor:REFURB', 'Isaac:READY']) {
    const a = S[k + ':SW-T1'], c = S[k + ':SW-T2'], d = S[k + ':SW-T3'];
    ok(a && a.status === 'checked_in' && a.technician === null && a.grabbed_at === null, k + ': a unit with a technician and no completed work comes back UNCLAIMED');
    ok(c && c.status === 'checked_in' && !('technician' in c) && !('grabbed_at' in c), k + ': a unit with completed work keeps its technician (nothing about technician is written)');
    ok(d && d.status === 'checked_in', k + ': a unit with no technician still just goes to the Ready Queue');
  }
  ok(r.claim && r.claim.status === 'in_progress' && r.claim.technician && r.claim.grabbed_at, 'a tech sorting into WORK still claims it for themselves, as before');
  ok(r.editSerial.svc === 1 && r.editSerial.bill.length === 1 && r.editSerial.bill[0].p.app_sn === 'OP155S990002' && Object.keys(r.editSerial.bill[0].p).join() === 'app_sn' && JSON.stringify(r.editSerial.bill[0].eqs).includes('OP155S990001'), 'a serial correction fixes the billing line: serial ONLY, and only a line that still holds the old serial ' + JSON.stringify(r.editSerial.bill));
  ok(r.editSame.bill.length === 0, 'same serial: billing is not touched');
  ok(r.editClinic.bill.length === 0 && r.editClinic.svc === 1, 'a clinic-only correction never touches the billing line');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

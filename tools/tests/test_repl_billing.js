// A changed replacement serial reaches the billing line (only a line still holding the old one); an unchanged one writes nothing. Server stubbed, writes recorded. Optional argv[2] = file.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async ({ users }) => {
    window.toast = () => {}; window.confirm = () => true; window.refreshServiceData = async () => {};
    const u = users.find(x => x.name === 'Isaac'); APP.session = { user_id: u.user_id, name: u.name, initials: u.initials, role: u.role, colorIdx: 0 }; APP.data.users = users; APP.data.applicators = [];
    const writes = []; sb.from = (tb) => { const rec = { tb, op: null, payload: null, eqs: [] }; writes.push(rec); const chain = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [{ request_id: 'x', app_sn: 'OP155S990001' }], error: null }).then(res, rej); if (k === 'single' || k === 'maybeSingle') return () => Promise.resolve({ data: {}, error: null }); return (...a) => { if (['update', 'insert', 'upsert', 'delete'].includes(k)) { rec.op = k; rec.payload = a[0]; } if (k === 'eq') rec.eqs.push(a); return chain; }; } }); return chain; };
    const mk = () => Object.assign(mapServiceRow({ request_id: 'SW-T9', app_sn: 'OP155S990001', clinic_name: 'ZZ TEST CLINIC', swid: 1, status: 'in_progress', work_done: 'REPLACEMENT', app_type: '100 S APP', checked_in_at: '2026-10-09T15:00:00Z', voided: false, priority: 'regular', replacement_sn: 'OP155S990011' }, {}), { technician: u.name });
    const run = async (repl) => { APP.data.service = [mk()]; writes.length = 0; await api('update_status', { request_id: 'SW-T9', replacement_sn: repl }); return writes.filter(w => w.tb === 'billing_entries' && w.op === 'update').map(w => ({ p: w.payload, eqs: w.eqs })); };
    return { changed: await run('OP155S990022'), same: await run('OP155S990011'), sameLower: await run('op155s990011') };
  }, { users });
  await b.close();
  ok(r.changed.length === 1 && JSON.stringify(r.changed[0].p) === '{"replacement_sn":"OP155S990022"}' && JSON.stringify(r.changed[0].eqs).includes('OP155S990011'), 'changed replacement serial: billing line gets ONLY the new serial, and only if it still holds the old one ' + JSON.stringify(r.changed));
  ok(r.same.length === 0 && r.sameLower.length === 0, 'unchanged serial (even in different case): billing is not touched');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

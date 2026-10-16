// Every database call the app can make (mirror + Replacements buttons) must match a REAL function in migration 83:
// same function name, no argument the function doesn't have, every required argument present. A stubbed test can't
// see this; a typo here would only show up as a silent "could not find the function" in production.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const { PGlite } = require(path.resolve(__dirname, '../../apps/techflow/supabase/tests/ledger/node_modules/@electric-sql/pglite'));
const EXE = require('../lib/env').chromiumExe;
const file = path.resolve(__dirname, '../../apps/techflow/src/index.html');
const MIG = fs.readFileSync(path.resolve(__dirname, '../../apps/techflow/supabase/migrations/20260701000083_serial_ledger_and_replacement_obligations.sql'), 'utf8');
const MIG84 = fs.readFileSync(path.resolve(__dirname, '../../apps/techflow/supabase/migrations/20260701000084_ledger_flow_switches.sql'), 'utf8'); // migration 84
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
(async () => {
  const db = new PGlite();
  await db.exec(`CREATE FUNCTION is_softwavetrt_user() RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
    CREATE TABLE service_requests (request_id text PRIMARY KEY, clinic_name text, app_sn text, replacement_sn text, status text, work_done text, voided boolean DEFAULT false, outgoing_service_job_id text, technician text, work_completed_at timestamptz);
    CREATE TABLE stock_records (app_sn text, condition text, entered_at timestamptz DEFAULT now(), exited_at timestamptz);
    CREATE VIEW current_stock_state AS SELECT DISTINCT ON (app_sn) app_sn, condition, entered_at FROM stock_records WHERE exited_at IS NULL ORDER BY app_sn, entered_at DESC;`);
  await db.exec(`CREATE TABLE customers (swid integer, clinic_name text, customer_id_stacey text); CREATE TABLE users (user_id uuid, name text, role text, active boolean, view_only boolean, can_final_qc boolean, can_room_qc boolean, can_stage_ship boolean);
    CREATE TABLE billing_entries (request_id text, confirmed_shipped_at timestamptz, voided boolean); CREATE TABLE recharge_generations (app_sn text); CREATE FUNCTION check_tech_pin(u uuid, p text) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;`);
  await db.exec(MIG);
  await db.exec(MIG84);
  const sigs = {};
  for (const r of (await db.query(`SELECT proname, proargnames, pronargs, pronargdefaults FROM pg_proc WHERE pronamespace='public'::regnamespace`)).rows)
    sigs[r.proname] = { names: r.proargnames || [], required: (r.proargnames || []).slice(0, r.pronargs - r.pronargdefaults) };

  const browser = await chromium.launch({ executablePath: EXE });
  const pg = await browser.newPage();
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' });
  await pg.waitForTimeout(3000);
  const calls = await pg.evaluate(async () => {
    const out = [];
    APP.session = Object.assign({}, APP.session, { user_id: '00000000-0000-0000-0000-0000000000a1', role: 'admin' });
    localStorage.setItem('tf_feature_ledger', '1');
    sb.rpc = (fn, args) => { out.push({ fn, args }); return Promise.resolve({ data: {}, error: null }); };
    // 1. the mirror, every action it handles, with rows that hit every branch
    const row = (o) => Object.assign({ request_id: 'SW-1', app_sn: 'OP155000111', clinic: 'Acme', status: 'Checked In', work_done: '', replacement_sn: '', tracking: '1ZX' }, o);
    const cases = [
      ['check_in', { status: 'Checked In' }], ['check_in', { status: 'TRT Stock', clinic: 'TRT Stock' }], ['grab_order', { status: 'In Progress' }], ['grab_from_stock', { status: 'In Progress', clinic: 'TRT Stock' }],
      ['reclaim', { status: 'In Progress' }], ['sort_triage', { status: 'TRT Stock' }, { dest: 'RTS' }],
      ['update_status', { status: 'Pending Final QC', work_done: 'REFURB' }], ['update_status', { status: 'To MTS' }], ['update_status', { status: 'Returned from MTS' }], ['update_status', { status: 'TRT Stock' }],
      ['update_status', { status: 'Waiting for Replacement', work_done: 'REPLACEMENT FOR APP NOT HERE' }], ['update_status', { status: 'Pending Final QC', work_done: 'REPLACEMENT', replacement_sn: 'OP155S000999' }],
      ['final_qc', { status: 'Shipped' }], ['final_qc', { status: 'TRT Stock', clinic: 'TRT Stock' }], ['final_qc', { status: 'Failed QC' }],
      ['complete_internal_stock', { status: 'Shipped', clinic: 'TRT Stock' }], ['add_tracking', { status: 'Shipped' }, { tracking: '1ZX' }], ['scan_ship', { status: 'Shipped' }, { tracking: '1ZX' }, { ok: true }],
    ];
    for (const [action, r, p, res] of cases) {
      APP.data.service = [row(r)];
      ledgerMirror(action, Object.assign({ request_id: 'SW-1' }, p || {}), row({ clinic: 'Before Clinic' }), res || { request_id: 'SW-1' });
      await LEDGER_CHAIN;
    }
    // 2. every button on the Replacements screen
    REPL_ROWS = [{ id: 'ob', clinic_name: 'C', original_sn: 'A', original_presence: 'RECEIVED', original_disposition: 'PENDING', outgoing_sn: 'B', status: 'QC_PENDING', version: 1, origin_request_id: 'SW-1' }];
    REPL_STOCK = [{ app_sn: 'B', readiness: 'READY', reserved_for: null }];
    const item = { id: 'it', app_sn: 'B', destination_clinic: 'C' };
    REPL_QUAR = [{ id: 'q1', app_sn: 'OP1553944', legacy_id: 'Q1', reason: 'NEAR_DUPLICATE_SERIAL' }];
    await ledgerStartSession('00000000-0000-0000-0000-0000000000a1', 'pw');
    for (const kind of ['create', 'toStock', 'assign', 'swap', 'release', 'cancel', 'test', 'ship', 'deliver', 'qSame', 'qSep', 'qIgnore']) {
      const spec = replSpec(kind, REPL_ROWS[0], kind[0] === 'q' ? REPL_QUAR[0] : item);
      if (kind[0] === 'q') REPL_FORM = { id: 'q1' };
      const vals = {}; spec.fields.forEach(f => { vals[f[0]] = f[2] === 'check' ? true : (f[3] && f[3].options && f[3].options[0] ? f[3].options[0][0] : 'x'); });
      const c = spec.run(vals, 'key-' + kind, { cycle: 'cy', ver: 1 });
      out.push({ fn: c.fn, args: c.args });
    }
    return out;
  });
  await browser.close();
  console.log('calls captured:', calls.length, '| distinct functions:', [...new Set(calls.map(c => c.fn))].sort().join(', '));
  const problems = [];
  for (const c of calls) {
    const sig = sigs[c.fn];
    if (!sig) { problems.push(c.fn + ': no such function in the migration'); continue; }
    const unknown = Object.keys(c.args).filter(k => sig.names.indexOf(k) < 0);
    const missing = sig.required.filter(k => !(k in c.args));
    if (unknown.length) problems.push(c.fn + ': unknown argument(s) ' + unknown.join(', '));
    if (missing.length) problems.push(c.fn + ': missing required argument(s) ' + missing.join(', '));
  }
  ok('every call names a real function', !problems.some(p => /no such function/.test(p)), problems.filter(p => /no such function/.test(p)).join(' | '));
  ok('no call sends an argument the function does not have', !problems.some(p => /unknown/.test(p)), problems.filter(p => /unknown/.test(p)).join(' | '));
  ok('no call leaves out a required argument', !problems.some(p => /missing/.test(p)), problems.filter(p => /missing/.test(p)).join(' | '));
  ok('together they exercise the whole set the app uses (14+ functions)', new Set(calls.map(c => c.fn)).size >= 14, String(new Set(calls.map(c => c.fn)).size));
  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

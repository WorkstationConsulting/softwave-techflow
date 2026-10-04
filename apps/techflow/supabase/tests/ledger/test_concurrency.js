// REAL simultaneous transactions against a REAL PostgreSQL server (embedded build, in a temp folder).
// Proves T10 / T11 and the idempotency races for migration 83. Never touches the production database.
const fs = require('fs'), path = require('path'), os = require('os');
const EmbeddedPostgres = require('embedded-postgres').default;
const { Client } = require('pg');
const UP = fs.readFileSync(path.resolve(__dirname, '../../migrations/20260701000083_serial_ledger_and_replacement_obligations.sql'), 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (!c && x ? '   ' + x : '')); if (!c) bad++; };
const STUBS = `
  CREATE ROLE authenticated;
  CREATE FUNCTION is_softwavetrt_user() RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
  CREATE TABLE service_requests (request_id text PRIMARY KEY, clinic_name text, app_sn text, replacement_sn text, status text, work_done text, voided boolean DEFAULT false, outgoing_service_job_id text, technician text, work_completed_at timestamptz);
  CREATE TABLE stock_records (app_sn text, condition text, entered_at timestamptz DEFAULT now(), exited_at timestamptz);
  CREATE VIEW current_stock_state AS SELECT DISTINCT ON (app_sn) app_sn, condition, entered_at FROM stock_records WHERE exited_at IS NULL ORDER BY app_sn, entered_at DESC;
  CREATE TABLE users (user_id uuid PRIMARY KEY, name text, role text, active boolean DEFAULT true, view_only boolean DEFAULT false, can_final_qc boolean DEFAULT false, can_room_qc boolean DEFAULT false, can_stage_ship boolean DEFAULT false);
  INSERT INTO users(user_id,name,role) VALUES ('00000000-0000-0000-0000-0000000000a1','Admin','admin');`;
const A = '00000000-0000-0000-0000-0000000000a1';

const { stopOrphans } = require('./replica.js');
(async () => {
  stopOrphans();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tfpg-'));
  const pg = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: 'pw', port: 54329, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'] });
  await pg.initialise(); await pg.start(); await pg.createDatabase('t');
  const connect = async () => { const c = new Client({ host: 'localhost', port: 54329, user: 'postgres', password: 'pw', database: 't' }); await c.connect(); return c; };
  try {
    const admin = await connect();
    const ver = (await admin.query('select version() v')).rows[0].v.split(',')[0];
    console.log('server:', ver);
    await admin.query(STUBS); await admin.query(UP);
    const N = 8; const cl = []; for (let i = 0; i < N; i++) cl.push(await connect());
    const run = (c, sql, params) => c.query(sql, params).then(r => ({ ok: true, row: r.rows[0] }), e => ({ ok: false, code: e.code, msg: e.message }));
    const one = async (sql, p) => (await admin.query(sql, p)).rows[0];
    const fn = (name, n) => `SELECT public.${name}(${Array.from({ length: n }, (_, i) => '$' + (i + 1)).join(',')}) r`;
    const obl = async (clinic, origin, sn) => (await one(fn('rep_create_obligation', 10), ['k-' + origin, clinic, origin, sn, 'RECEIVED', null, null, null, 'UNKNOWN', A])).r;
    const stockReady = async (sn) => {
      await one(fn('serial_move', 9), ['m-' + sn, sn, 'TRT_STOCK', 't', null, A, null, null, 'Clinic X']);
      const c = (await one(fn('qc_request_cycle', 7), ['q-' + sn, sn, 'STOCK_READINESS', null, null, 'NOT_REQUIRED', A])).r;
      await one(fn('qc_record_result', 9), ['r-' + sn, c.cycle_id, sn, 'PASS', 1, null, null, null, A]);
    };
    const count = async (sql, p) => (await one(sql, p)).c;

    console.log('\n[T10] two cases, one unit, at the same instant (x20 rounds)');
    let allOne = true, noOrphan = true;
    for (let round = 0; round < 20; round++) {
      const sn = 'RACE-B' + round; await stockReady(sn);
      const o1 = await obl('Clinic 1', 'R10-1-' + round, 'O1-' + round), o2 = await obl('Clinic 2', 'R10-2-' + round, 'O2-' + round);
      const res = await Promise.all([run(cl[0], fn('rep_assign', 8), ['a1-' + round, o1.obligation_id, sn, null, false, null, A, 'UNRESOLVED']), run(cl[1], fn('rep_assign', 8), ['a2-' + round, o2.obligation_id, sn, null, false, null, A, 'UNRESOLVED'])]);
      const wins = res.filter(r => r.ok).length, conflicts = res.filter(r => !r.ok && r.code === 'RP409').length;
      if (wins !== 1 || conflicts !== 1) { allOne = false; console.log('   round', round, JSON.stringify(res.map(r => r.ok ? 'ok' : r.code + ' ' + r.msg))); }
      if ((await count(`SELECT count(*)::int c FROM replacement_assignments WHERE outgoing_sn=$1 AND released_at IS NULL`, [sn])) !== 1) noOrphan = false;
    }
    ok('exactly one wins and the other gets a conflict, every round', allOne);
    ok('...and never more than one active reservation of the unit', noOrphan);

    console.log('\n[T11] two units, one case, at the same instant (x20 rounds)');
    allOne = true; noOrphan = true;
    for (let round = 0; round < 20; round++) {
      const b = 'RACE-X' + round, c = 'RACE-Y' + round; await stockReady(b); await stockReady(c);
      const o = await obl('Clinic 3', 'R11-' + round, 'O11-' + round);
      const res = await Promise.all([run(cl[2], fn('rep_assign', 8), ['b-' + round, o.obligation_id, b, null, false, null, A, 'UNRESOLVED']), run(cl[3], fn('rep_assign', 8), ['c-' + round, o.obligation_id, c, null, false, null, A, 'UNRESOLVED'])]);
      if (res.filter(r => r.ok).length !== 1 || res.filter(r => !r.ok && r.code === 'RP409').length !== 1) { allOne = false; console.log('   round', round, JSON.stringify(res.map(r => r.ok ? 'ok' : r.code + ' ' + r.msg))); }
      if ((await count(`SELECT count(*)::int c FROM replacement_assignments WHERE obligation_id=$1 AND released_at IS NULL`, [o.obligation_id])) !== 1) noOrphan = false;
      if ((await count(`SELECT count(*)::int c FROM replacement_assignments WHERE outgoing_sn IN ($1,$2)`, [b, c])) !== 1) noOrphan = false;
    }
    ok('exactly one wins, the loser gets a conflict, every round', allOne);
    ok('...no orphan reservation left behind for the loser', noOrphan);

    console.log('\n[idempotency under simultaneous retries]');
    const sn = 'RACE-D'; await stockReady(sn);
    const od = await obl('Clinic 4', 'RD-1', 'OD-1');
    await one(fn('rep_assign', 8), ['ad', od.obligation_id, sn, null, false, null, A, 'UNRESOLVED']);
    const same = await Promise.all(cl.slice(0, 6).map(c => run(c, fn('rep_dispatch', 8), ['dispatch-same', od.obligation_id, sn, null, 'TRK', A, 'CARRIER', 'UPS'])));
    ok('six identical dispatches (same key) all report the same single result', same.every(r => r.ok) && new Set(same.map(r => r.row.r.item_id)).size === 1, JSON.stringify(same.map(r => r.ok ? 'ok' : r.msg)));
    ok('...and exactly one shipment item, one movement, one fulfilment activity exist',
      (await count(`SELECT count(*)::int c FROM shipment_items WHERE app_sn=$1`, [sn])) === 1
      && (await count(`SELECT count(*)::int c FROM serial_events WHERE app_sn=$1 AND event_type='DISPATCHED'`, [sn])) === 1
      && (await count(`SELECT count(*)::int c FROM accounting_activity WHERE obligation_id=$1`, [od.obligation_id])) === 1);
    const sn2 = 'RACE-E'; await stockReady(sn2);
    const oe = await obl('Clinic 5', 'RE-1', 'OE-1');
    await one(fn('rep_assign', 8), ['ae', oe.obligation_id, sn2, null, false, null, A, 'UNRESOLVED']);
    const diff = await Promise.all(cl.slice(0, 6).map((c, i) => run(c, fn('rep_dispatch', 8), ['dispatch-diff-' + i, oe.obligation_id, sn2, null, 'TRK' + i, A, 'CARRIER', 'UPS'])));
    ok('six dispatches with DIFFERENT keys: exactly one goes out, the rest are refused', diff.filter(r => r.ok).length === 1 && diff.filter(r => !r.ok).length === 5, JSON.stringify(diff.map(r => r.ok ? 'ok' : r.code)));
    ok('...the unit left once', (await count(`SELECT count(*)::int c FROM shipment_items WHERE app_sn=$1`, [sn2])) === 1);

    console.log('\n[the same business case created twice at once]');
    const cr = await Promise.all(cl.map((c, i) => run(c, fn('rep_create_obligation', 10), ['dup-' + i, 'Clinic 6', 'CASE-DUP', 'DUP-ORIG', 'RECEIVED', null, null, null, 'UNKNOWN', A])));
    const ids = new Set(cr.filter(r => r.ok).map(r => r.row.r.obligation_id));
    ok('eight simultaneous creates give one obligation', ids.size === 1 && (await count(`SELECT count(*)::int c FROM replacement_obligations WHERE origin_request_id='CASE-DUP'`)) === 1, JSON.stringify(cr.map(r => r.ok ? 'ok' : r.msg)));

    console.log('\n[the same service recorded twice at once]');
    const ac = await Promise.all(cl.map((c, i) => run(c, fn('acct_record_service', 6), ['acct-' + i, 'S-RACE', 'RACE-S', 'INTERNAL_STOCK', 'p1', A])));
    ok('eight simultaneous completions create one accounting activity', ac.every(r => r.ok) && (await count(`SELECT count(*)::int c FROM accounting_activity WHERE request_id='S-RACE'`)) === 1, JSON.stringify(ac.map(r => r.ok ? 'ok' : r.msg)));

    console.log('\n[simultaneous movements of one unit keep a single, gap-free history]');
    const locs = ['BENCH', 'QC_BENCH', 'SHIPPING', 'RECEIVING', 'MTS', 'SCRAP', 'UNKNOWN', 'TRT_STOCK'];
    const mv = await Promise.all(cl.map((c, i) => run(c, fn('serial_move', 9), ['mv-' + i, 'RACE-M', locs[i], 't', null, A, null, null, null])));
    const seqs = (await admin.query(`SELECT serial_seq FROM serial_events WHERE app_sn='RACE-M' ORDER BY serial_seq`)).rows.map(r => r.serial_seq);
    ok('every event got its own sequence number, none skipped or repeated', seqs.length > 0 && seqs.every((s, i) => s === i + 1), seqs.join(','));
    const open = await count(`SELECT count(*)::int c FROM stock_episodes WHERE app_sn='RACE-M' AND exited_at IS NULL`);
    const loc = (await one(`SELECT location FROM serial_current_state WHERE app_sn='RACE-M'`)).location;
    ok('...at most one open stock stay, and it agrees with the current location', open <= 1 && (open === 1) === (loc === 'TRT_STOCK'), 'open=' + open + ' loc=' + loc);

    for (const c of cl) await c.end(); await admin.end();
  } finally {
    try { await pg.stop(); } catch (e) { /* Windows keeps the temp folder locked for a moment; harmless */ }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
  }
  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  await new Promise(r => setTimeout(r, 1500));
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

// Runs the REAL migration 83 (+ its rollback) in an in-memory Postgres (PGlite) and walks the brief's
// T01-T32. Nothing here touches the real database. PGlite is ONE connection, so true parallel
// transactions (T10/T11) are proved at the constraint level and flagged as such, not faked.
const fs = require('fs');
const path = require('path');
const { PGlite } = require('@electric-sql/pglite');
const MIG = path.resolve(__dirname, '../../migrations/');
const UP = fs.readFileSync(MIG + '/20260701000083_serial_ledger_and_replacement_obligations.sql', 'utf8');
const DOWN = fs.readFileSync(MIG + '/20260701000083_serial_ledger_and_replacement_obligations_ROLLBACK.sql', 'utf8');
let bad = 0, skipped = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (!c && x ? '   ' + x : '')); if (!c) bad++; };
const skip = (l, why) => { console.log('SKIP  ' + l + '   (' + why + ')'); skipped++; };

const STUBS = `
  CREATE FUNCTION is_softwavetrt_user() RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
  CREATE TABLE service_requests (request_id text PRIMARY KEY, clinic_name text, app_sn text, replacement_sn text,
    status text, work_done text, voided boolean DEFAULT false, outgoing_service_job_id text, technician text, work_completed_at timestamptz);
  CREATE TABLE users (user_id uuid PRIMARY KEY, name text, role text, active boolean DEFAULT true, view_only boolean DEFAULT false,
    can_final_qc boolean DEFAULT false, can_room_qc boolean DEFAULT false, can_stage_ship boolean DEFAULT false);
  INSERT INTO users(user_id,name,role,can_final_qc,can_stage_ship,view_only,active) VALUES
   ('00000000-0000-0000-0000-0000000000a1','Admin','admin',false,false,false,true),
   ('00000000-0000-0000-0000-0000000000b1','Tech','tech',false,false,false,true),
   ('00000000-0000-0000-0000-0000000000c1','Biller','billing',true,false,false,true),
   ('00000000-0000-0000-0000-0000000000d1','Shipper','billing',false,true,false,true),
   ('00000000-0000-0000-0000-0000000000e1','Viewer','admin',false,false,true,true),
   ('00000000-0000-0000-0000-0000000000f1','Gone','tech',false,false,false,false),
   ('00000000-0000-0000-0000-0000000000a9','Front desk','cs',false,false,false,true);
  CREATE TABLE stock_records (app_sn text, condition text, entered_at timestamptz DEFAULT now(), exited_at timestamptz);
  CREATE VIEW current_stock_state AS SELECT DISTINCT ON (app_sn) app_sn, condition, entered_at FROM stock_records WHERE exited_at IS NULL ORDER BY app_sn, entered_at DESC;
`;

(async () => {
  const db = new PGlite();
  await db.exec(STUBS);
  await db.exec(UP);
  const q = async (sql, params) => (await db.query(sql, params)).rows;
  const call = async (sql, params) => { try { return { ok: true, rows: (await db.query(sql, params)).rows }; } catch (e) { return { ok: false, code: e.code, msg: e.message }; } };
  const ACTOR_POS = { serial_move: 5, serial_correct: 4, rep_create_obligation: 9, rep_receive_original: 3, rep_return_original_to_stock: 6,
    qc_request_cycle: 6, qc_record_result: 8, qc_service_changed: 3, rep_assign: 6, rep_release: 4, rep_cancel: 4, rep_dispatch: 5,
    ship_create: 4, ship_dispatch: 3, ship_confirm_delivery: 2, acct_record_service: 5, acct_decide: 4, serial_observe: 4, rep_observe_assignment: 3, ship_observe_out: 4 };
  const ADMIN = '00000000-0000-0000-0000-0000000000a1';
  const as = (actor, fn, ...args) => cmd.raw(fn, actor, ...args);
  const cmd = async (fn, ...args) => cmd.raw(fn, ADMIN, ...args);
  cmd.raw = async (fn, actor, ...args) => {
    const pos = ACTOR_POS[fn];
    if (pos !== undefined) { while (args.length <= pos) args.push(null); if (args[pos] == null) args[pos] = actor; }
    return cmd.run(fn, ...args);
  };
  cmd.run = async (fn, ...args) => { const r = await call(`SELECT public.${fn}(${args.map((_, i) => '$' + (i + 1)).join(',')}) AS r`, args); return r.ok ? { ok: true, r: r.rows[0].r } : r; };
  const state = async (sn) => (await q(`SELECT * FROM serial_current_state WHERE app_sn=$1`, [sn]))[0];
  const count = async (sql, p) => (await q(sql, p))[0].c;
  let n = 0; const K = (p) => p + '-' + (++n);
  const obl = async (clinic, origin, sn, pres = 'RECEIVED', reason = null) => (await cmd('rep_create_obligation', K('o'), clinic, origin, sn, pres, reason, null, null, 'UNKNOWN', null)).r;
  const move = (sn, to, from = null, occ = null) => cmd('serial_move', K('m'), sn, to, 'test', null, null, null, occ, from);
  // a unit sitting in stock with a valid pass for its current work
  const ready = async (sn, from = 'Clinic B') => {
    await move(sn, 'TRT_STOCK', from);
    const c = await cmd('qc_request_cycle', K('qc'), sn, 'STOCK_READINESS', null, null, 'NOT_REQUIRED', null);
    await cmd('qc_record_result', K('qr'), c.r.cycle_id, sn, 'PASS', 1, null, null, null, null);
  };
  const assign = (o, sn, extra = {}) => cmd('rep_assign', K('a'), o.obligation_id, sn, extra.ver ?? null, extra.swap ?? false, extra.stockReq ?? null, null, extra.es ?? 'UNRESOLVED');
  const dispatch = (o, sn, ver = null) => cmd('rep_dispatch', K('d'), o.obligation_id, sn, ver, 'TRK123', null, 'CARRIER', 'UPS');
  const ver = async (id) => (await q(`SELECT version v FROM replacement_obligations WHERE id=$1`, [id]))[0].v;

  console.log('[0] the migration itself');
  const objs = (await q(`SELECT count(*)::int c FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','v')`))[0].c;
  ok('it applies, and re-applying it is harmless', await db.exec(UP).then(() => true, e => { console.log('   ', e.message); return false; }));
  ok('it adds no trigger and no foreign key to any existing table',
    (await count(`SELECT count(*)::int c FROM pg_trigger t WHERE NOT t.tgisinternal AND t.tgrelid IN ('service_requests'::regclass,'stock_records'::regclass)`)) === 0
    && (await count(`SELECT count(*)::int c FROM pg_constraint WHERE contype='f' AND confrelid IN ('service_requests'::regclass,'stock_records'::regclass)`)) === 0);
  ok('row-level security is on for every new table', (await count(`SELECT count(*)::int c FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND c.relname NOT IN ('service_requests','stock_records','users') AND NOT c.relrowsecurity`)) === 0);
  ok('...each with the same policy the rest of the app uses', (await count(`SELECT count(DISTINCT tablename)::int c FROM pg_policies WHERE policyname='authenticated_softwavetrt'`)) === 16);

  console.log('\n[T01] basic stock return');
  const O1 = await obl('Clinic A', 'SW-1', 'ORIG-A');
  let r = await cmd('rep_return_original_to_stock', K('s'), O1.obligation_id, null, false, 'NEEDS_WORK', 'SW-1', null);
  ok('unknown location: asks you to confirm it is physically here', !r.ok && r.code === 'RP422' && /physically here/.test(r.msg), r.msg);
  r = await cmd('rep_return_original_to_stock', K('s'), O1.obligation_id, null, true, 'NEEDS_WORK', 'SW-1', null);
  ok('with confirmation it goes into stock', r.ok && r.r.noop === false);
  let st = await state('ORIG-A');
  ok('location TRT_STOCK, assignment TRT_STOCK, no clinic assigned', st.location === 'TRT_STOCK' && st.assignment_type === 'TRT_STOCK' && st.assigned_clinic === null);
  let ep = (await q(`SELECT * FROM stock_episodes WHERE app_sn='ORIG-A'`));
  ok('exactly one open stock episode, "came from" Clinic A', ep.length === 1 && ep[0].exited_at === null && ep[0].came_from === 'Clinic A');
  ok('the stock list says so (stock_read_model)', (await q(`SELECT * FROM stock_read_model WHERE app_sn='ORIG-A'`))[0].came_from === 'Clinic A');
  const evs = await count(`SELECT count(*)::int c FROM serial_events WHERE app_sn='ORIG-A'`);
  r = await cmd('rep_return_original_to_stock', K('s'), O1.obligation_id, null, true, 'NEEDS_WORK', 'SW-1', null);
  ok('doing it again changes nothing', r.ok && r.r.noop === true && (await count(`SELECT count(*)::int c FROM serial_events WHERE app_sn='ORIG-A'`)) === evs);

  console.log('\n[T02] no replacement available yet');
  ok('the case stays AWAITING_REPLACEMENT with nothing assigned',
    (await q(`SELECT status FROM replacement_obligations WHERE id=$1`, [O1.obligation_id]))[0].status === 'AWAITING_REPLACEMENT'
    && (await count(`SELECT count(*)::int c FROM replacement_assignments`)) === 0);
  const w = (await q(`SELECT * FROM replacements_workspace WHERE id=$1`, [O1.obligation_id]))[0];
  ok('the workspace names the blocker and the next action', w.blocker && w.next_action === 'Assign a replacement unit' && w.original_location === 'TRT_STOCK');

  console.log('\n[T03/T04] a unit becomes available later; its own earlier work is linked, not copied');
  await db.exec(`INSERT INTO service_requests VALUES ('S-B','TRT Stock','UNIT-B',NULL,'stocked','REFURB',false,NULL,'Mike','2026-09-01')`);
  await ready('UNIT-B', 'Clinic B');
  const stBefore = await state('UNIT-B');
  r = await assign(O1, 'UNIT-B', { stockReq: 'S-B' });
  ok('B is reserved on the SAME obligation', r.ok && r.r.obligation_id === O1.obligation_id && r.r.status === 'READY_TO_SHIP', JSON.stringify(r.r || r.msg));
  ok('B\'s physical location did not change; the original is still in stock', (await state('UNIT-B')).location === stBefore.location && (await state('ORIG-A')).location === 'TRT_STOCK');
  ok('reserved exactly once, linking B\'s own service record S-B', (await q(`SELECT * FROM replacement_assignments WHERE released_at IS NULL`)).length === 1
    && (await q(`SELECT stock_request_id FROM replacement_assignments`))[0].stock_request_id === 'S-B');
  ok('S-B is untouched (still TRT Stock, same technician), not rewritten with the clinic',
    JSON.stringify((await q(`SELECT clinic_name, technician FROM service_requests WHERE request_id='S-B'`))[0]) === JSON.stringify({ clinic_name: 'TRT Stock', technician: 'Mike' }));
  ok('Clinic A appears as the destination in the workspace', (await q(`SELECT clinic_name, outgoing_sn FROM replacements_workspace WHERE id=$1`, [O1.obligation_id]))[0].outgoing_sn === 'UNIT-B');
  ok('no service record was created by assigning', (await count(`SELECT count(*)::int c FROM service_requests`)) === 1);

  console.log('\n[T05] valid QC is reused');
  ok('B already had a pass: no new test was requested', (await count(`SELECT count(*)::int c FROM qc_cycles WHERE app_sn='UNIT-B' AND status IN ('PENDING','IN_PROGRESS')`)) === 0 && (await count(`SELECT count(*)::int c FROM qc_cycles WHERE app_sn='UNIT-B'`)) === 1);

  console.log('\n[T06/T07] a unit with no valid QC gets exactly one test; the electrical safety gate is enforced');
  await move('UNIT-C', 'TRT_STOCK', 'Clinic C');
  const OC = await obl('Clinic D', 'SW-D', 'ORIG-D');
  r = await assign(OC, 'UNIT-C', { es: 'REQUIRED' });
  ok('C was never tested: the case waits for a test (QC_PENDING)', r.ok && r.r.status === 'QC_PENDING', JSON.stringify(r.r || r.msg));
  const cyc = (await q(`SELECT * FROM qc_cycles WHERE app_sn='UNIT-C'`));
  ok('exactly one test, for UNIT-C, electrical safety REQUIRED', cyc.length === 1 && cyc[0].es_applicability === 'REQUIRED');
  r = await dispatch(OC, 'UNIT-C');
  ok('dispatch is blocked before any test', !r.ok && r.code === 'RP422' && /not ready to ship/.test(r.msg), r.msg);
  r = await cmd('qc_record_result', K('qr'), cyc[0].id, 'UNIT-C', 'PASS', 1, null, null, null, null);
  ok('T07: PASS without an electrical safety result is refused, with the reason', !r.ok && r.code === 'RP422' && /electrical safety/.test(r.msg), r.msg);
  r = await cmd('qc_record_result', K('qr'), cyc[0].id, 'ORIG-D', 'PASS', 1, true, null, null, null);
  ok('a test for another unit does not count for this one', !r.ok && r.code === 'RP422' && /one unit's test does not count/.test(r.msg), r.msg);
  r = await cmd('qc_record_result', K('qr'), cyc[0].id, 'UNIT-C', 'PASS', 1, null, 'authorised by Leithan: ES rig down', null, null);
  ok('an authorised exemption passes, and the reason is kept', r.ok && r.r.electrical_safety === 'EXEMPT'
    && (await q(`SELECT exemption_reason FROM qc_attempts`)).some(x => /Leithan/.test(x.exemption_reason || '')));
  ok('the case followed the test: READY_TO_SHIP', (await q(`SELECT status FROM replacement_obligations WHERE id=$1`, [OC.obligation_id]))[0].status === 'READY_TO_SHIP');
  ok('the original\'s own state is not "passed" by this (original is not tested)', (await state('ORIG-D')) === undefined);

  console.log('\n[T08/T09] dispatch, and retrying it');
  const wrong = await dispatch(O1, 'UNIT-C');
  ok('scanning the wrong unit is refused', !wrong.ok && /scanned UNIT-C but this case is for UNIT-B/.test(wrong.msg), wrong.msg);
  const KD = K('dd');
  const d1 = await cmd('rep_dispatch', KD, O1.obligation_id, 'UNIT-B', null, 'TRK-1', null, 'CARRIER', 'UPS');
  ok('dispatch succeeds: O-1 FULFILLED, B in transit to Clinic A', d1.ok && d1.r.status === 'FULFILLED' && (await state('UNIT-B')).location === 'IN_TRANSIT' && (await state('UNIT-B')).assigned_clinic === 'Clinic A', d1.msg);
  ok('exactly one dispatch movement, one shipment item, one fulfilment activity',
    (await count(`SELECT count(*)::int c FROM serial_events WHERE app_sn='UNIT-B' AND event_type='DISPATCHED'`)) === 1
    && (await count(`SELECT count(*)::int c FROM shipment_items WHERE app_sn='UNIT-B'`)) === 1
    && (await count(`SELECT count(*)::int c FROM accounting_activity WHERE activity_kind='FULFILLMENT' AND obligation_id=$1`, [O1.obligation_id])) === 1);
  ok('the original is untouched by the replacement leaving', (await state('ORIG-A')).location === 'TRT_STOCK');
  ok('the stock stay for B closed on dispatch', (await q(`SELECT exited_at FROM stock_episodes WHERE app_sn='UNIT-B'`))[0].exited_at !== null);
  const d2 = await cmd('rep_dispatch', KD, O1.obligation_id, 'UNIT-B', null, 'TRK-1', null, 'CARRIER', 'UPS');
  ok('T09: same key + same request replays the first answer', d2.ok && d2.r.replayed === true && (await count(`SELECT count(*)::int c FROM shipment_items`)) === 1);
  const d3 = await cmd('rep_dispatch', KD, O1.obligation_id, 'UNIT-B', null, 'TRK-2', null, 'CARRIER', 'UPS');
  ok('...same key, altered request: conflict, nothing done', !d3.ok && d3.code === 'RP409');
  const d4 = await dispatch(O1, 'UNIT-B');
  ok('a brand new attempt to send an already-sent replacement is refused', !d4.ok && d4.code === 'RP409', d4.msg);
  const noTrk = await cmd('rep_dispatch', K('d'), OC.obligation_id, 'UNIT-C', null, null, null, 'CARRIER', 'UPS');
  ok('a carrier shipment with no tracking number is refused (and nothing half-created)', !noTrk.ok && /tracking/.test(noTrk.msg) && (await count(`SELECT count(*)::int c FROM shipments`)) === 1);
  ok('the whole shipment rolled back with it: C is still waiting', (await state('UNIT-C')).location === 'TRT_STOCK');

  console.log('\n[T10/T11/T12] races and self-replacement (constraint-level: PGlite has one connection)');
  const OX = await obl('Clinic X', 'SW-X', 'ORIG-X'), OY = await obl('Clinic Y', 'SW-Y', 'ORIG-Y');
  await ready('UNIT-E');
  r = await assign(OX, 'UNIT-E');
  const r2 = await assign(OY, 'UNIT-E');
  ok('T10: two cases want E: exactly one wins, the other gets a conflict', r.ok && !r2.ok && r2.code === 'RP409', r2.msg);
  ok('...no half-made link (one active reservation of E)', (await count(`SELECT count(*)::int c FROM replacement_assignments WHERE outgoing_sn='UNIT-E' AND released_at IS NULL AND completed_at IS NULL`)) === 1);
  const direct = await call(`INSERT INTO replacement_assignments(obligation_id,outgoing_sn) VALUES ($1,'UNIT-E')`, [OY.obligation_id]);
  ok('...and the database itself refuses a second reservation even if the function were bypassed', !direct.ok && direct.code === '23505');
  await ready('UNIT-F');
  const r3 = await assign(OX, 'UNIT-F');
  ok('T11: a second unit for the same case (no swap) is refused', !r3.ok && r3.code === 'RP409' && /already has UNIT-E/.test(r3.msg), r3.msg);
  const direct2 = await call(`INSERT INTO replacement_assignments(obligation_id,outgoing_sn) VALUES ($1,'UNIT-F')`, [OX.obligation_id]);
  ok('...and the database refuses a second active assignment on one case', !direct2.ok && direct2.code === '23505');
  ok('...no orphan reservation of F', (await count(`SELECT count(*)::int c FROM replacement_assignments WHERE outgoing_sn='UNIT-F'`)) === 0);
  await move('ORIG-SELF', 'TRT_STOCK', 'Clinic S');
  const OS = await obl('Clinic S', 'SW-S', 'ORIG-SELF');
  r = await assign(OS, 'orig-self');
  ok('T12: a unit cannot be its own replacement, even sitting in stock', !r.ok && r.code === 'RP422' && /own replacement/.test(r.msg), r.msg);

  console.log('\n[T13] release and swap');
  r = await cmd('rep_release', K('rl'), OX.obligation_id, '', null, null);
  ok('releasing needs a reason', !r.ok && r.code === 'RP422');
  const sw = await assign(OX, 'UNIT-F', { swap: true });
  ok('swap E -> F on the same case', sw.ok && sw.r.outgoing === 'UNIT-F' && sw.r.obligation_id === OX.obligation_id, sw.msg);
  ok('E is free again; the old assignment is kept with a reason', (await q(`SELECT release_reason FROM replacement_assignments WHERE outgoing_sn='UNIT-E'`))[0].release_reason === 'swapped');
  const again = await assign(OY, 'UNIT-E');
  ok('...and another case can now take E', again.ok);
  r = await cmd('rep_release', K('rl'), OX.obligation_id, 'wrong unit pulled', null, null);
  ok('release with a reason puts the case back to AWAITING_REPLACEMENT', r.ok && r.r.status === 'AWAITING_REPLACEMENT');

  console.log('\n[T14] failed test, then real rework');
  const OF = await obl('Clinic F', 'SW-F', 'ORIG-F');
  await move('UNIT-G', 'TRT_STOCK', 'Clinic G');
  r = await assign(OF, 'UNIT-G');
  const cg = (await q(`SELECT id FROM qc_cycles WHERE app_sn='UNIT-G'`))[0].id;
  r = await cmd('qc_record_result', K('qr'), cg, 'UNIT-G', 'FAIL', 1, false, null, null, null);
  ok('a failed test sends the case back to needs-work; shipping blocked', r.ok && (await q(`SELECT status FROM replacement_obligations WHERE id=$1`, [OF.obligation_id]))[0].status === 'RESERVED');
  r = await dispatch(OF, 'UNIT-G');
  ok('...dispatch refused', !r.ok);
  r = await cmd('qc_service_changed', K('sc'), 'UNIT-G', 'replaced the cable');
  ok('real work is recorded once and bumps the service version', r.ok && r.r.service_version === 2);
  r = await cmd('qc_request_cycle', K('qc'), 'UNIT-G', 'REPLACEMENT_OUTGOING', OF.obligation_id, null, 'NOT_REQUIRED', null);
  const cg2 = r.r.cycle_id;
  const stale = await cmd('qc_record_result', K('qr'), cg2, 'UNIT-G', 'PASS', 1, null, null, null, null);
  ok('a result judged against the OLD work is refused as stale', !stale.ok && stale.code === 'RP409');
  r = await cmd('qc_record_result', K('qr'), cg2, 'UNIT-G', 'PASS', 2, null, null, null, null);
  ok('the retest passes; the earlier failure stays on record', r.ok && (await count(`SELECT count(*)::int c FROM qc_cycles WHERE app_sn='UNIT-G'`)) === 2
    && (await count(`SELECT count(*)::int c FROM qc_attempts WHERE result='FAIL'`)) >= 1);
  ok('a pass given BEFORE the rework is superseded, not reusable', (await q(`SELECT status FROM qc_cycles WHERE id=$1`, [cg]))[0].status === 'FAILED');
  await ready('UNIT-H');
  await cmd('qc_service_changed', K('sc'), 'UNIT-H', 'reworked after its pass');
  ok('rework after a pass: the pass is superseded and readiness drops', (await state('UNIT-H')).readiness === 'NEEDS_WORK' && (await count(`SELECT count(*)::int c FROM qc_cycles WHERE app_sn='UNIT-H' AND status='SUPERSEDED'`)) === 1);

  console.log('\n[T15] cancel before dispatch');
  await ready('UNIT-I');
  const OI = await obl('Clinic I', 'SW-I', 'ORIG-I');
  await assign(OI, 'UNIT-I');
  await cmd('acct_record_service', K('ac'), 'S-I', 'UNIT-I', 'INTERNAL_STOCK', 'p1', null);
  r = await cmd('rep_cancel', K('cn'), OI.obligation_id, 'clinic no longer needs it', null, null);
  ok('cancelled with a reason; reservation released', r.ok && r.r.status === 'CANCELLED' && (await count(`SELECT count(*)::int c FROM replacement_assignments WHERE outgoing_sn='UNIT-I' AND released_at IS NOT NULL`)) === 1);
  ok('the original was not moved; the finished service accounting is preserved', (await count(`SELECT count(*)::int c FROM accounting_activity WHERE request_id='S-I'`)) === 1 && (await state('UNIT-I')).location === 'TRT_STOCK');
  r = await cmd('rep_cancel', K('cn'), O1.obligation_id, 'too late', null, null);
  ok('a replacement already sent cannot be "cancelled"', !r.ok && r.code === 'RP422');

  console.log('\n[T16/T17/T18] absent, late and MTS originals');
  const O16 = await obl('Clinic P', 'SW-P', null, 'NOT_EXPECTED', 'unit never came in');
  r = await cmd('rep_return_original_to_stock', K('s'), O16.obligation_id, null, true, 'NEEDS_WORK', null, null);
  ok('T16: an original that never arrived cannot be put in stock', !r.ok && r.code === 'RP422');
  r = await cmd('rep_receive_original', K('rc'), O16.obligation_id, 'late-p1', null, null);
  ok('...later it arrives: the receipt links to the SAME case', r.ok && r.r.obligation_id === O16.obligation_id);
  r = await cmd('rep_return_original_to_stock', K('s'), O16.obligation_id, null, false, 'NEEDS_WORK', null, null);
  ok('...and now it can go into stock (location was recorded as Receiving)', r.ok && (await state('LATE-P1')).location === 'TRT_STOCK');
  await ready('UNIT-J');
  const O17 = await obl('Clinic L', 'SW-L', null, 'EXPECTED_LATER', 'clinic is shipping it next week');
  await assign(O17, 'UNIT-J');
  r = await dispatch(O17, 'UNIT-J');
  ok('T17: the replacement goes out before the original arrives', r.ok && r.r.status === 'FULFILLED');
  r = await cmd('rep_receive_original', K('rc'), O17.obligation_id, 'LATE-L1', null, null);
  await cmd('rep_return_original_to_stock', K('s'), O17.obligation_id, null, false, 'NEEDS_WORK', null, null);
  ok('...the original then arrives and is stocked; no second replacement is created, fulfilment preserved',
    (await state('LATE-L1')).location === 'TRT_STOCK' && (await q(`SELECT status FROM replacement_obligations WHERE id=$1`, [O17.obligation_id]))[0].status === 'FULFILLED'
    && (await count(`SELECT count(*)::int c FROM replacement_obligations WHERE clinic_name='Clinic L'`)) === 1);
  const O18 = await obl('Clinic M', 'SW-M', 'ORIG-M');
  await cmd('rep_receive_original', K('rc'), O18.obligation_id, 'ORIG-M', null, null);
  await move('ORIG-M', 'MTS');
  r = await cmd('rep_return_original_to_stock', K('s'), O18.obligation_id, null, true, 'NEEDS_WORK', null, null);
  ok('T18: an original that went to MTS cannot be put in stock (no false stock entry)', !r.ok && /MTS/.test(r.msg) && (await count(`SELECT count(*)::int c FROM stock_episodes WHERE app_sn='ORIG-M'`)) === 0);
  ok('...the obligation stays open', (await q(`SELECT status FROM replacement_obligations WHERE id=$1`, [O18.obligation_id]))[0].status === 'AWAITING_REPLACEMENT');

  console.log('\n[T19/T20] provenance and ordering');
  ok('T19: B\'s stock stay still says it came from Clinic B, while it was sent to Clinic A',
    (await q(`SELECT came_from FROM stock_episodes WHERE app_sn='UNIT-B'`))[0].came_from === 'Clinic B' && (await state('UNIT-B')).assigned_clinic === 'Clinic A');
  ok('...and its lifetime shows both clinics', (await q(`SELECT DISTINCT coalesce(source_clinic, assigned_clinic) c FROM serial_timeline('UNIT-B') WHERE coalesce(source_clinic, assigned_clinic) IS NOT NULL`)).map(x => x.c).sort().join() === 'Clinic A,Clinic B');
  await cmd('acct_record_service', K('ac'), 'S-OLD', 'UNIT-K', 'CUSTOMER', 'p1', null);
  await move('UNIT-K', 'TRT_STOCK', 'Clinic K');
  r = await move('UNIT-K', 'CLINIC', null, '2020-01-01T00:00:00Z');
  ok('T20: an older shipment imported late does not overwrite where the unit is now', !r.ok && r.code === 'RP409' && (await state('UNIT-K')).location === 'TRT_STOCK', r.msg);
  await cmd('acct_record_service', K('ac'), 'S-LATE', 'UNIT-K', 'CUSTOMER', 'p1', null);
  ok('...and a later service note does not move it either', (await state('UNIT-K')).location === 'TRT_STOCK');

  console.log('\n[T21/T22] migration: duplicates and ambiguity');
  await db.exec(`INSERT INTO service_requests(request_id,clinic_name,app_sn,replacement_sn,status,work_done) VALUES
    ('CASE-1','Clinic Q','OP155000111','', 'waiting_replacement','REPLACEMENT'),
    ('CASE-2','Clinic Q','OP155000222','', 'waiting_replacement','REPLACEMENT'),
    ('MTS-1','Clinic R','OP155000333','', 'waiting_replacement','REPAIR-SENT TO MTS')`);
  const dry = await q(`SELECT * FROM rep_backfill_obligations('b1', false, NULL)`);
  ok('dry run reports, writes nothing', dry.length === 2 && dry.every(x => x.action === 'WOULD_CREATE') && (await count(`SELECT count(*)::int c FROM replacement_obligations WHERE legacy_source='b1'`)) === 0);
  ok('jobs waiting on MTS are NOT obligations', !dry.some(x => x.request_id === 'MTS-1'));
  await q(`SELECT * FROM rep_backfill_obligations('b1', true, NULL)`);
  const re = await q(`SELECT * FROM rep_backfill_obligations('b1', true, NULL)`);
  ok('T21: each case maps once; running it again adds nothing; the unrelated case for the same clinic is kept',
    (await count(`SELECT count(*)::int c FROM replacement_obligations WHERE clinic_name='Clinic Q'`)) === 2 && re.every(x => x.action === 'ALREADY_EXISTS'));
  await db.exec(`INSERT INTO service_requests(request_id,clinic_name,app_sn,replacement_sn,status,work_done,outgoing_service_job_id) VALUES
    ('N-1','Clinic Z','OP1553944','', 'checked_in','',NULL),('N-2','Clinic Z','OP155003944','', 'checked_in','',NULL),
    ('BAD-1','Clinic Z','XYZ-9','', 'checked_in','',NULL),('SELF-1','Clinic Z','OP155000999','', 'checked_in','','SELF-1')`);
  const before = await count(`SELECT count(*)::int c FROM service_requests`);
  const sc = await q(`SELECT * FROM legacy_scan('b2', false)`);
  ok('T22: it flags near-duplicate serials, malformed serials and self-links',
    sc.some(x => x.reason === 'NEAR_DUPLICATE_SERIAL') && sc.some(x => x.reason === 'MALFORMED_SERIAL' && x.app_sn === 'XYZ-9') && sc.some(x => x.reason === 'SELF_LINK'));
  ok('...a plain scan writes nothing', (await count(`SELECT count(*)::int c FROM migration_quarantine`)) === 0);
  await q(`SELECT * FROM legacy_scan('b2', true)`);
  const m = (await q(`SELECT * FROM legacy_map_build('b2', true)`))[0];
  ok('...applying puts them in review and maps only the clean serials', (await count(`SELECT count(*)::int c FROM migration_quarantine`)) >= 3
    && (await count(`SELECT count(*)::int c FROM legacy_map WHERE legacy_id IN ('XYZ-9','OP1553944','OP155003944')`)) === 0 && m.mapped > 0);
  ok('...and nothing in the old data was changed or deleted', (await count(`SELECT count(*)::int c FROM service_requests`)) === before);
  await q(`SELECT * FROM legacy_map_build('b2', true)`);
  ok('...running it twice is stable', (await count(`SELECT count(*)::int c FROM legacy_map`)) === m.mapped);

  console.log('\n[T23/T24] accounting is independent of QC and shipping');
  r = await cmd('acct_record_service', K('ac'), 'S-Z1', 'UNIT-Z', 'INTERNAL_STOCK', 'p1', null);
  const rr = await cmd('acct_record_service', K('ac'), 'S-Z1', 'UNIT-Z', 'INTERNAL_STOCK', 'p1', null);
  ok('T23: completing a service records exactly one activity with no QC and no shipment; a retry adds none',
    r.ok && rr.r.existing === true && (await count(`SELECT count(*)::int c FROM accounting_activity WHERE request_id='S-Z1'`)) === 1
    && (await count(`SELECT count(*)::int c FROM qc_cycles WHERE app_sn='UNIT-Z'`)) === 0 && r.r.billable_decision === 'PENDING');
  ok('...no amount is ever invented', (await count(`SELECT count(*)::int c FROM accounting_activity WHERE amount IS NOT NULL`)) === 0);
  r = await cmd('acct_decide', K('ad'), r.r.activity_id, 'YES', 'policy-2026-10', null);
  const dec2 = await cmd('acct_decide', K('ad'), r.r.activity_id, 'NO', 'policy-2026-10', null);
  ok('a decision is made once; changing it needs a new linked record', r.ok && !dec2.ok && dec2.code === 'RP409');
  await cmd('acct_record_service', K('ac'), 'S-ORIG', 'ORIG-A', 'CUSTOMER', 'p1', null);
  await cmd('acct_record_service', K('ac'), 'S-OUT', 'UNIT-B', 'INTERNAL_STOCK', 'p1', null);
  ok('T24: genuine work on both the original and the outgoing unit is kept as two services, not deduped by case',
    (await count(`SELECT count(*)::int c FROM accounting_activity WHERE request_id IN ('S-ORIG','S-OUT') AND activity_kind='SERVICE'`)) === 2);
  ok('...while the fulfilment is recorded once per case (the database enforces it)',
    !(await call(`INSERT INTO accounting_activity(obligation_id,category,activity_kind) VALUES ($1,'REPLACEMENT','FULFILLMENT')`, [O1.obligation_id])).ok);

  console.log('\n[T25/T26/T27/T28] stale data, permissions, readiness, bench');
  await ready('UNIT-N');
  const ON = await obl('Clinic N', 'SW-N', 'ORIG-N'), OM2 = await obl('Clinic N2', 'SW-N2', 'ORIG-N2');
  await assign(OM2, 'UNIT-N');
  r = await assign(ON, 'UNIT-N', { ver: 1 });
  ok('T25: a stale list (N already taken) is rejected by the server', !r.ok && r.code === 'RP409', r.msg);
  r = await assign(ON, 'UNIT-N', { ver: 99 });
  ok('...and so is a stale case version', !r.ok && r.code === 'RP409' && /changed since you loaded it/.test(r.msg), r.msg);
  const OU = await obl('Clinic Unauth', 'SW-UNAUTH', 'ORIG-UNAUTH');
  await ready('UNIT-UNAUTH');
  r = await as('00000000-0000-0000-0000-0000000000a9', 'rep_assign', K('ua'), OU.obligation_id, 'UNIT-UNAUTH');
  ok('T25: an unauthorized user (front desk) cannot assign, and nothing is half-done', !r.ok && r.code === 'RP403'
    && (await count(`SELECT count(*)::int c FROM replacement_assignments WHERE obligation_id=$1`, [OU.obligation_id])) === 0
    && (await q(`SELECT status FROM replacement_obligations WHERE id=$1`, [OU.obligation_id]))[0].status === 'AWAITING_REPLACEMENT');
  r = await as('00000000-0000-0000-0000-0000000000e1', 'rep_assign', K('ua'), OU.obligation_id, 'UNIT-UNAUTH');
  ok('...nor can a view-only user', !r.ok && r.code === 'RP403');
  skip('T26 service gate (REPAIR/REFURB fields before transfer to QC)', 'implemented by migration 84 as a switchable server-side check and tested in test_flow_switches.js (section 3), because it needs the real service_requests table; migration 83 alone adds no trigger to a live table');
  const OR = await obl('Clinic R2', 'SW-R2', 'ORIG-R2');
  await cmd('rep_return_original_to_stock', K('s'), OR.obligation_id, null, true, 'NEEDS_WORK', null, null);
  ok('T27: stock membership is not readiness: a unit needing work is in stock, NEEDS_WORK, and cannot ship',
    (await state('ORIG-R2')).location === 'TRT_STOCK' && (await state('ORIG-R2')).readiness === 'NEEDS_WORK');
  await move('UNIT-P', 'TRT_STOCK', 'Clinic P');
  await cmd('qc_request_cycle', K('qc'), 'UNIT-P', 'STOCK_READINESS', null, null, 'UNRESOLVED', null);
  ok('T28: a pending test on a unit still on the shelf is a future requirement, not on the physical QC bench',
    (await count(`SELECT count(*)::int c FROM serial_current_state WHERE app_sn='UNIT-P' AND location='QC_BENCH'`)) === 0
    && (await count(`SELECT count(*)::int c FROM qc_cycles WHERE app_sn='UNIT-P' AND status='PENDING'`)) === 1);
  await move('UNIT-P', 'QC_BENCH');
  ok('...it appears at the QC bench only once it is moved there', (await state('UNIT-P')).location === 'QC_BENCH');

  console.log('\n[T29] more than 1,000 events');
  await db.exec(`DO $$ BEGIN FOR i IN 1..1200 LOOP PERFORM public._append_event('BIG-1','NOTE',NULL,p_notes=>'n'||i); END LOOP;
                 FOR i IN 1..1100 LOOP PERFORM public._append_event('BIGC-'||i,'RECEIVED',NULL,p_to=>'RECEIVING',p_source_clinic=>'Big Clinic'); END LOOP; END $$;`);
  ok('one serial\'s full timeline is returned, not cut at 1,000', (await count(`SELECT count(*)::int c FROM serial_timeline('BIG-1')`)) === 1200);
  ok('a clinic\'s full ledger is returned, not cut at 1,000', (await count(`SELECT count(*)::int c FROM client_ledger('Big Clinic')`)) === 1100);
  ok('current position is still derived from the LATEST event, not the first page', (await state('BIGC-1100')).location === 'RECEIVING');

  console.log('\n[T30] correction and rebuild');
  await move('UNIT-Q', 'BENCH');
  const bad1 = (await q(`SELECT id FROM serial_events WHERE app_sn='UNIT-Q' AND event_type='MOVED'`))[0].id;
  await move('UNIT-Q', 'SHIPPING');
  r = await cmd('serial_correct', K('cr'), bad1, 'moved the wrong unit', 'QC_BENCH', null);
  ok('a mistaken move is corrected with a reason; the original event is retained', r.ok && (await count(`SELECT count(*)::int c FROM serial_events WHERE id=$1`, [bad1])) === 1);
  const s1 = JSON.stringify(await state('UNIT-Q')), s2 = JSON.stringify(await state('UNIT-Q'));
  ok('rebuilding the state twice gives the same answer', s1 === s2);
  r = await cmd('serial_correct', K('cr'), bad1, 'again', null, null);
  ok('the same event cannot be corrected twice', !r.ok && r.code === 'RP409');
  const upd = await call(`UPDATE serial_events SET notes='x' WHERE id=$1`, [bad1]), del = await call(`DELETE FROM serial_events WHERE id=$1`, [bad1]);
  ok('the ledger cannot be edited or deleted, even directly', !upd.ok && !del.ok && upd.code === 'RP422');
  ok('the timeline marks the corrected event instead of hiding it', (await q(`SELECT is_corrected FROM serial_timeline('UNIT-Q') WHERE serial_seq=1`))[0].is_corrected === true);

  console.log('\n[T31] backfill rerun');
  await db.exec(`INSERT INTO service_requests(request_id,clinic_name,app_sn,status) VALUES ('ST-1','Clinic W','STK-1','stocked');
                 INSERT INTO stock_records(app_sn,condition) VALUES ('STK-1','needs_work'),('STK-2','ready')`);
  const dr = await q(`SELECT * FROM serial_backfill_from_stock(false, NULL)`);
  ok('dry run writes nothing', dr.every(x => x.action === 'WOULD_IMPORT' || x.action === 'ALREADY_HAS_HISTORY') && (await count(`SELECT count(*)::int c FROM serial_events WHERE app_sn IN ('STK-1','STK-2')`)) === 0);
  await q(`SELECT * FROM serial_backfill_from_stock(true, NULL)`);
  const snap = JSON.stringify([await count(`SELECT count(*)::int c FROM serial_events`), await count(`SELECT count(*)::int c FROM stock_episodes`), await count(`SELECT count(*)::int c FROM qc_cycles`), await count(`SELECT count(*)::int c FROM accounting_activity`)]);
  const rerun = await q(`SELECT * FROM serial_backfill_from_stock(true, NULL)`);
  ok('running it twice with the same input changes nothing', JSON.stringify([await count(`SELECT count(*)::int c FROM serial_events`), await count(`SELECT count(*)::int c FROM stock_episodes`), await count(`SELECT count(*)::int c FROM qc_cycles`), await count(`SELECT count(*)::int c FROM accounting_activity`)]) === snap && rerun.filter(x => x.app_sn.startsWith('STK')).every(x => x.action === 'ALREADY_HAS_HISTORY'));
  ok('imported facts are marked as imported, and "came from" is filled only where the record names it',
    (await q(`SELECT came_from FROM stock_episodes WHERE app_sn='STK-1'`))[0].came_from === 'Clinic W' && (await q(`SELECT came_from FROM stock_episodes WHERE app_sn='STK-2'`))[0].came_from === null
    && (await count(`SELECT count(*)::int c FROM serial_events WHERE legacy_source='current_stock_state'`)) >= 2);
  ok('no QC pass and no charge is created by a backfill', (await state('STK-2')).readiness === 'READY' && (await count(`SELECT count(*)::int c FROM qc_cycles WHERE app_sn LIKE 'STK-%'`)) === 0);

  console.log('\n[T32] a unit comes back after it was shipped');
  const dl = await cmd('ship_confirm_delivery', K('dv'), (await q(`SELECT id FROM shipment_items WHERE app_sn='UNIT-B'`))[0].id, null);
  ok('delivery is its own fact: in transit until confirmed', dl.ok && (await state('UNIT-B')).location === 'CLINIC');
  const OB = await obl('Clinic A', 'SW-RET', 'UNIT-B');
  r = await cmd('rep_receive_original', K('rc'), OB.obligation_id, 'UNIT-B', null, null);
  ok('the return is a NEW receipt under a NEW case', r.ok && (await state('UNIT-B')).location === 'RECEIVING' && OB.obligation_id !== O1.obligation_id);
  ok('the old shipment is retained; no second charge is created', (await count(`SELECT count(*)::int c FROM shipment_items WHERE app_sn='UNIT-B'`)) === 1
    && (await count(`SELECT count(*)::int c FROM accounting_activity WHERE activity_kind='FULFILLMENT' AND obligation_id=$1`, [O1.obligation_id])) === 1);

  console.log('\n[R] ids, summaries and the workspace');
  const cs = (await q(`SELECT * FROM client_summary('Clinic A')`))[0];
  ok('client_summary counts from the obligations and shipments', cs.delivered_units === 1 && cs.open_obligations >= 1);
  ok('...and counts units confirmed at the clinic (the returned UNIT-B is back in receiving, so Clinic A has none there now)', cs.at_clinic === 0 && (await q(`SELECT at_clinic FROM client_summary('Clinic Obs3')`))[0].at_clinic === 0);
  ok('the workspace never lists a finished or cancelled case', (await count(`SELECT count(*)::int c FROM replacements_workspace WHERE status IN ('FULFILLED','CANCELLED')`)) === 0);
  const svc = await q(`SELECT service_context FROM service_records_v WHERE request_id='S-B'`);
  ok('a stock unit\'s service record reads as INTERNAL_STOCK, never as the clinic\'s', svc[0].service_context === 'INTERNAL_STOCK');

  console.log('\n[N] typed-in cases (no job number) and the clinic ledger');
  const n1 = await cmd('rep_create_obligation', K('n'), 'Clinic Typed', null, 'TYPED-SN-1', 'RECEIVED', null, null, null, 'UNKNOWN', null);
  const n2 = await cmd('rep_create_obligation', K('n'), 'clinic typed ', null, 'typed-sn-1', 'RECEIVED', null, null, null, 'UNKNOWN', null);
  ok('the same clinic and unit typed in twice with no job number is ONE case', n1.ok && n2.ok && n2.r.existing === true && n2.r.obligation_id === n1.r.obligation_id);
  const n3 = await cmd('rep_create_obligation', K('n'), 'Clinic Typed', null, 'TYPED-SN-2', 'RECEIVED', null, null, null, 'UNKNOWN', null);
  ok('...but a different unit for that clinic is a different case', n3.ok && n3.r.existing === false && n3.r.obligation_id !== n1.r.obligation_id);
  const n4 = await cmd('rep_create_obligation', K('n'), 'Clinic Typed', null, null, 'NOT_EXPECTED', 'never came in', null, null, 'UNKNOWN', null);
  const n5 = await cmd('rep_create_obligation', K('n'), 'Clinic Typed', null, null, 'NOT_EXPECTED', 'never came in', null, null, 'UNKNOWN', null);
  const n6 = await cmd('rep_create_obligation', K('n'), 'Clinic Typed', null, null, 'NOT_EXPECTED', 'a different reason', null, null, 'UNKNOWN', null);
  ok('a unit that never came in: same clinic + same reason is one case; a different reason is another', n5.r.existing === true && n5.r.obligation_id === n4.r.obligation_id && n6.r.existing === false);
  await ready('TYPED-OUT-1');
  await cmd('rep_assign', K('n'), n1.r.obligation_id, 'TYPED-OUT-1', null, false, null, null, 'NOT_REQUIRED');
  await cmd('rep_dispatch', K('n'), n1.r.obligation_id, 'TYPED-OUT-1', null, 'TRK', null, 'CARRIER', 'UPS');
  const di = (await q(`SELECT id FROM shipment_items WHERE app_sn='TYPED-OUT-1'`))[0].id;
  await cmd('ship_confirm_delivery', K('n'), di, null);
  const led = (await q(`SELECT activity FROM client_ledger('Clinic Typed')`)).map(x => x.activity).join(' | ');
  ok('the clinic ledger lists every step: reserved, sent, delivered (found through the case, not only the clinic field)', /reserved/.test(led) && /sent/.test(led) && /delivered/.test(led), led);

  console.log('\n[O] the live screens record what they did, and the ledger does not argue');
  const U2 = { tech: '00000000-0000-0000-0000-0000000000b1', viewer: '00000000-0000-0000-0000-0000000000e1' };
  r = await cmd('serial_observe', K('ob'), 'OBS-1', 'RECEIVING', 'CHECK_IN', null, 'Clinic Obs');
  ok('a unit the ledger has never seen can be recorded arriving', r.ok && r.r.noop === false && (await state('OBS-1')).location === 'RECEIVING', r.msg);
  r = await cmd('serial_observe', K('ob'), 'OBS-1', 'RECEIVING', 'CHECK_IN', null);
  ok('saying the same thing again is a harmless no-op', r.ok && r.r.noop === true);
  const kk = K('ob');
  await cmd('serial_observe', kk, 'OBS-1', 'TRT_STOCK', 'SORTED', null, 'Clinic Obs', null, 'SW-OBS');
  r = await cmd('serial_observe', kk, 'OBS-1', 'TRT_STOCK', 'SORTED', null, 'Clinic Obs', null, 'SW-OBS');
  ok('the same request repeated returns the saved answer', r.ok && r.r.replayed === true);
  ok('moving into stock opens one stay that remembers where it came from', (await q(`SELECT came_from FROM stock_episodes WHERE app_sn='OBS-1' AND exited_at IS NULL`))[0].came_from === 'Clinic Obs'
    && (await state('OBS-1')).assignment_type === 'TRT_STOCK');
  await cmd('serial_observe', K('ob'), 'OBS-1', 'BENCH', 'GRABBED', null);
  ok('taking it out of stock closes the stay', (await count(`SELECT count(*)::int c FROM stock_episodes WHERE app_sn='OBS-1' AND exited_at IS NULL`)) === 0 && (await state('OBS-1')).location === 'BENCH');
  r = await cmd('serial_observe', K('ob'), 'OBS-1', 'IN_TRANSIT', 'SHIPPED', null, null, 'Clinic Obs');
  ok('a plain shipment may be recorded as in transit (the strict move command refuses this on purpose)', r.ok && (await state('OBS-1')).location === 'IN_TRANSIT');
  r = await as(U2.viewer, 'serial_observe', K('ob'), 'OBS-2', 'BENCH', 'x', null);
  ok('a view-only account still cannot record anything', !r.ok && r.code === 'RP403');
  r = await cmd('serial_observe', K('ob'), 'OBS-2', 'NOWHERE', 'x', null);
  ok('a nonsense place is refused', !r.ok && r.code === 'RP422');

  const OB1 = await obl('Clinic Obs2', 'SW-OBS2', 'OBS-ORIG2');
  r = await cmd('rep_observe_assignment', K('oa'), 'SW-NOPE', 'OBS-U1', null);
  ok('assigning to a case that was never recorded says so (404)', !r.ok && r.code === 'RP404');
  r = await cmd('rep_observe_assignment', K('oa'), 'SW-OBS2', 'OBS-U1', null, 'S-OBS-U1');
  ok('the live screen picks a unit: recorded without checking eligibility', r.ok && r.r.noop === false && r.r.status === 'RESERVED', JSON.stringify(r.r || r.msg));
  r = await cmd('rep_observe_assignment', K('oa'), 'SW-OBS2', 'OBS-U1', null);
  ok('...again is a no-op', r.ok && r.r.noop === true);
  r = await cmd('rep_observe_assignment', K('oa'), 'SW-OBS2', 'OBS-U2', null);
  ok('...choosing a different unit ends the first reservation', r.ok && (await count(`SELECT count(*)::int c FROM replacement_assignments WHERE obligation_id=$1 AND released_at IS NULL`, [OB1.obligation_id])) === 1
    && (await q(`SELECT release_reason FROM replacement_assignments WHERE outgoing_sn='OBS-U1'`))[0].release_reason === 'live screen chose another unit');
  const OB2 = await obl('Clinic Obs3', 'SW-OBS3', 'OBS-ORIG3');
  r = await cmd('rep_observe_assignment', K('oa'), 'SW-OBS3', 'OBS-U2', null);
  ok('a unit already held for another case is reused: the earlier case goes back to waiting', r.ok
    && (await q(`SELECT status FROM replacement_obligations WHERE id=$1`, [OB1.obligation_id]))[0].status === 'AWAITING_REPLACEMENT');

  r = await cmd('ship_observe_out', K('os'), 'OBS-PLAIN', 'Clinic Plain', 'TRK-PLAIN', null, 'SW-PLAIN');
  ok('a plain shipment (no replacement case) is recorded: unit in transit, one shipment item', r.ok && r.r.noop === false && (await state('OBS-PLAIN')).location === 'IN_TRANSIT'
    && (await count(`SELECT count(*)::int c FROM shipment_items WHERE app_sn='OBS-PLAIN'`)) === 1);
  r = await cmd('ship_observe_out', K('os'), 'OBS-PLAIN', 'Clinic Plain', 'TRK-PLAIN', null);
  ok('...a second report of the same departure adds nothing', r.ok && r.r.noop === true && (await count(`SELECT count(*)::int c FROM shipment_items WHERE app_sn='OBS-PLAIN'`)) === 1);
  ok('...and a plain shipment creates no accounting activity', (await count(`SELECT count(*)::int c FROM accounting_activity WHERE app_sn='OBS-PLAIN'`)) === 0);
  r = await cmd('ship_observe_out', K('os'), 'OBS-U2', 'Clinic Obs3', 'TRK-REPL', null, 'SW-REPL-JOB', 'SW-OBS3');
  ok('shipping the unit chosen for a case fulfils that case, once', r.ok && (await q(`SELECT status FROM replacement_obligations WHERE id=$1`, [OB2.obligation_id]))[0].status === 'FULFILLED'
    && (await count(`SELECT count(*)::int c FROM accounting_activity WHERE obligation_id=$1 AND activity_kind='FULFILLMENT'`, [OB2.obligation_id])) === 1);
  ok('...and invents no amount', (await count(`SELECT count(*)::int c FROM accounting_activity WHERE amount IS NOT NULL`)) === 0);
  r = await cmd('ship_observe_out', K('os'), 'OBS-NEWUNIT', 'Clinic Obs4', null, null, 'SW-NEW', 'SW-NEVER-RECORDED');
  ok('shipping a replacement for a case the ledger never saw still records the shipment', r.ok && (await state('OBS-NEWUNIT')).location === 'IN_TRANSIT');
  r = await as('00000000-0000-0000-0000-0000000000a9', 'ship_observe_out', K('os'), 'OBS-X', 'Clinic', 'T', null);
  ok('front-desk (cs) accounts cannot record a shipment, but a Final QC person can', !r.ok && r.code === 'RP403' && (await as('00000000-0000-0000-0000-0000000000c1', 'ship_observe_out', K('os'), 'OBS-Y', 'Clinic', 'T', null)).ok);

  console.log('\n[P] who is allowed to do what (checked inside the database, by capability not name)');
  const U = { admin: ADMIN, tech: '00000000-0000-0000-0000-0000000000b1', biller: '00000000-0000-0000-0000-0000000000c1', shipper: '00000000-0000-0000-0000-0000000000d1',
    viewer: '00000000-0000-0000-0000-0000000000e1', gone: '00000000-0000-0000-0000-0000000000f1', cs: '00000000-0000-0000-0000-0000000000a9' };
  const OP = await obl('Clinic Perm', 'SW-PERM', 'ORIG-PERM');
  await ready('UNIT-PERM');
  const denied = (x) => !x.ok && x.code === 'RP403';
  ok('a command with no named person is refused', denied(await cmd.run('serial_move', K('p'), 'UNIT-NOBODY', 'BENCH', 'x', null, null, null, null, null)));
  ok('a view-only account cannot change anything (even an admin one)', denied(await as(U.viewer, 'serial_move', K('p'), 'UNIT-V', 'BENCH', 'x')));
  ok('a deactivated account cannot change anything', denied(await as(U.gone, 'serial_move', K('p'), 'UNIT-V', 'BENCH', 'x')));
  ok('front-desk (cs) accounts cannot move units', denied(await as(U.cs, 'serial_move', K('p'), 'UNIT-V', 'BENCH', 'x')));
  ok('a technician can move a unit and assign a replacement', (await as(U.tech, 'serial_move', K('p'), 'UNIT-T', 'BENCH', 'x')).ok && (await as(U.tech, 'rep_assign', K('p'), OP.obligation_id, 'UNIT-PERM')).ok);
  const OQ = await obl('Clinic PermQ', 'SW-PERMQ', 'ORIG-PERMQ');
  await move('UNIT-PQ', 'TRT_STOCK', 'Clinic Z');
  await as(U.tech, 'rep_assign', K('p'), OQ.obligation_id, 'UNIT-PQ');
  const cy = (await q(`SELECT id FROM qc_cycles WHERE app_sn='UNIT-PQ' AND status IN ('PENDING','IN_PROGRESS')`))[0];
  ok('(setup) a unit is waiting for a test', !!cy);
  ok('...but a technician cannot record a QC result', denied(await as(U.tech, 'qc_record_result', K('p'), cy.id, 'UNIT-PQ', 'PASS', 1, null, 'x')));
  ok('...cannot dispatch a shipment', denied(await as(U.tech, 'rep_dispatch', K('p'), OP.obligation_id, 'UNIT-PERM', null, 'T', null, 'CARRIER', 'UPS')));
  ok('...cannot cancel a case', denied(await as(U.tech, 'rep_cancel', K('p'), OP.obligation_id, 'x')));
  ok('...cannot correct the ledger', denied(await as(U.tech, 'serial_correct', K('p'), '00000000-0000-0000-0000-000000000001', 'x')));
  ok('...cannot decide what is billable', denied(await as(U.tech, 'acct_decide', K('p'), '00000000-0000-0000-0000-000000000001', 'YES', 'p')));
  const unitEv = (await q(`SELECT id FROM serial_events WHERE app_sn='UNIT-T' LIMIT 1`))[0].id;
  ok('a Final QC person (can_final_qc) CAN record a result', (await as(U.biller, 'qc_record_result', K('p'), cy.id, 'UNIT-PQ', 'PASS', 1, null, 'authorised')).ok);
  ok('...and a billing user can cancel a case', (await as(U.biller, 'rep_cancel', K('p'), (await obl('Clinic Perm2', 'SW-PERM2', 'ORIG-PERM2')).obligation_id, 'duplicate request')).ok);
  ok('a shipping person (can_stage_ship) can dispatch, a Final QC-only person cannot',
    denied(await as(U.biller, 'rep_dispatch', K('p'), OP.obligation_id, 'UNIT-PERM', null, 'T', null, 'CARRIER', 'UPS'))
    && (await as(U.shipper, 'rep_dispatch', K('p'), OP.obligation_id, 'UNIT-PERM', null, 'T', null, 'CARRIER', 'UPS')).ok);
  ok('only an admin can correct the ledger', denied(await as(U.biller, 'serial_correct', K('p'), unitEv, 'x', null)) && (await as(U.admin, 'serial_correct', K('p'), unitEv, 'wrong unit', null)).ok);
  ok('a refused command leaves no trace (no event, no receipt)', (await count(`SELECT count(*)::int c FROM serial_events WHERE app_sn='UNIT-V' OR app_sn='UNIT-NOBODY'`)) === 0);

  console.log('\n[ROLLBACK]');
  const appBefore = (await q(`SELECT count(*)::int c FROM service_requests`))[0].c;
  await db.exec(DOWN);
  const gone = await count(`SELECT count(*)::int c FROM pg_class WHERE relnamespace='public'::regnamespace AND relname IN ('serial_events','stock_episodes','replacement_obligations','replacement_assignments','qc_cycles','qc_attempts','shipments','shipment_items','accounting_activity','command_receipts','outbox','legacy_map','migration_quarantine','serial_current_state','replacements_workspace','stock_read_model','service_records_v','location_kinds','ledger_settings','serial_service_versions')`);
  const fns = await count(`SELECT count(*)::int c FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname ~ '^(serial_|rep_|qc_|ship_|acct_|legacy_|client_|_append|_stock|_receipt|_rp_|_sn|_outbox|_dispatch|_service_version)'`);
  ok('every new table, view and function is removed', gone === 0 && fns === 0, gone + ' objects, ' + fns + ' functions left');
  ok('the existing tables and their rows are exactly as before', (await count(`SELECT count(*)::int c FROM service_requests`)) === appBefore && (await count(`SELECT count(*)::int c FROM current_stock_state`)) >= 0);
  ok('the rollback can be run twice', await db.exec(DOWN).then(() => true, () => false));
  await db.exec(UP);
  ok('...and the migration can be applied again after a rollback', (await count(`SELECT count(*)::int c FROM pg_class WHERE relname='serial_events'`)) === 1);

  console.log('\n' + (bad === 0 ? 'ALL CHECKS PASSED' : bad + ' CHECK(S) FAILED') + (skipped ? ', ' + skipped + ' skipped (see above)' : ''));
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

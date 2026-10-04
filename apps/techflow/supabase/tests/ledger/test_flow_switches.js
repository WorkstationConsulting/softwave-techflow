// Migration 84 against a replica of the REAL schema and triggers. Proves: with default switches the new database behaves
// exactly like the original; each switch does what it says; and the rollback puts the original functions back.
const fs = require('fs'), path = require('path');
const { start, stopOrphans } = require('./replica.js');
const MIG = path.resolve(__dirname, '../../migrations/');
const rd = (f) => fs.readFileSync(path.join(MIG, f), 'utf8');
const UP83 = rd('20260701000083_serial_ledger_and_replacement_obligations.sql'), DN83 = rd('20260701000083_serial_ledger_and_replacement_obligations_ROLLBACK.sql');
const UP84 = rd('20260701000084_ledger_flow_switches.sql'), DN84 = rd('20260701000084_ledger_flow_switches_ROLLBACK.sql');
let bad = 0, n = 0;
const ok = (l, c, x) => { n++; console.log((c ? 'PASS  ' : 'FAIL  ') + l + (!c && x ? '   ' + x : '')); if (!c) bad++; };
const tryq = async (c, sql, p) => { try { return { ok: true, rows: (await c.query(sql, p)).rows }; } catch (e) { return { ok: false, code: e.code, msg: e.message }; } };

async function seed(c) {
  const u = (await c.query(`SELECT user_id, name, role FROM users ORDER BY name`)).rows;
  const by = (nm) => u.find(x => x.name === nm).user_id;
  const admin = (await c.query(`SELECT user_id FROM users WHERE role='admin' AND active ORDER BY name LIMIT 1`)).rows[0].user_id;
  await c.query(`INSERT INTO customers(swid, clinic_name) VALUES (101,'Acme Chiropractic'),(102,'Beta Wellness & Spine') ON CONFLICT (swid) DO NOTHING`);
  for (const sn of ['OP155000001', 'OP155000002', 'OP155000003', 'OP155000004', 'OP155000005', 'OP155S000006', 'OP155000007', 'OP155000008', 'OP155000009', 'OP155000010', 'OP155000011', 'OP155000012'])
    await c.query(`INSERT INTO applicators(app_sn, app_type, series) VALUES ($1,'Peizo','other') ON CONFLICT DO NOTHING`, [sn]);
  return { admin, tech: (await c.query(`SELECT user_id FROM users WHERE role='tech' AND active ORDER BY name LIMIT 1`)).rows[0].user_id, by };
}
const job = (c, o) => c.query(`INSERT INTO service_requests(request_id, swid, clinic_name, app_type, series, checked_in_by, status, work_done, technician, app_sn, replacement_sn,
    actual_shock_count, outgoing_shock_count, el_pos, ref_drive_110, ref_drive_1116, parts_replaced)
  VALUES ($1,$2,$3,'Peizo','other',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
  [o.id, o.swid ?? 101, o.clinic ?? 'Acme Chiropractic', o.admin, o.status ?? 'in_progress', o.work ?? 'REFURB', o.tech ?? null, o.sn, o.repl ?? null, o.actual ?? null, o.outgoing ?? null, o.elpos ?? null, o.r110 ?? null, o.r1116 ?? null, o.parts ?? null]);
const setStatus = (c, id, st, extra = '') => c.query(`UPDATE service_requests SET status=$2 ${extra} WHERE request_id=$1`, [id, st]);
const pass = (c, id, who, final = true) => c.query(`INSERT INTO qc_events(request_id, qc_stage, result, performed_by, is_final_pass) VALUES ($1,'final',$2,$3,$4)`, [id, final ? 'pass' : 'fail', who, final]);
const billing = async (c) => (await c.query(`SELECT request_id, swid, clinic_name, app_sn, work_done, replacement_sn, billing_status, final_qc_status, billing_type, technician FROM billing_entries ORDER BY request_id`)).rows;

// the same sequence of real-world events, run on any database
async function scenario(c, ctx, tag) {
  const a = ctx.admin, t = ctx.tech;
  await job(c, { id: tag + 'J1', sn: 'OP155000001', admin: a, tech: t, work: 'REFURB', actual: '10', outgoing: '12', elpos: '1', r110: '2', r1116: '3' });
  await setStatus(c, tag + 'J1', 'pending_final_qc', ', work_completed_at = now()');
  await pass(c, tag + 'J1', a);
  await job(c, { id: tag + 'J2', sn: 'OP155000002', admin: a, tech: t, work: 'RETURN TO STOCK', swid: 0, clinic: 'TRT Stock', status: 'stocked' });
  await job(c, { id: tag + 'J3', sn: 'OP155000003', admin: a, tech: t, work: 'REPAIR-SENT TO MTS', status: 'to_mts' });
  await job(c, { id: tag + 'J4', sn: 'OP155000004', admin: a, tech: t, work: 'REPLACEMENT', repl: 'OP155000011' });
  await setStatus(c, tag + 'J4', 'pending_final_qc', ', work_completed_at = now()');
  await pass(c, tag + 'J4', a);
  await job(c, { id: tag + 'J5', sn: 'OP155000005', admin: a, tech: t, work: 'REFURB', actual: '1', outgoing: '1', elpos: '1', r110: '1', r1116: '1' });
  await setStatus(c, tag + 'J5', 'pending_final_qc', ', work_completed_at = now()');
  await pass(c, tag + 'J5', a, false); // a FAILED test: no billing line
  await job(c, { id: tag + 'J6', sn: 'OP155000007', admin: a, tech: t, work: 'NEW APP', status: 'checked_in' });
  await pass(c, tag + 'J6', a); // a pass for a unit that never went through "work done"
}

(async () => {
  const rep = await start();
  try {
    ok('the replica of the real schema built from the repo migrations (every non-rollback migration)', rep.failed.length === 0, rep.failed.join(' | '));
    const orig = await rep.clone('orig'), neu = await rep.clone('neu');
    for (const c of [orig, neu]) await c.query(UP83);
    await neu.query(UP84);
    const co = await seed(orig), cn = await seed(neu);

    console.log('\n[1] with the default switches the new database behaves EXACTLY like the original');
    await scenario(orig, co, 'T'); await scenario(neu, cn, 'T');
    const bo = await billing(orig), bn = await billing(neu);
    ok('the same billing lines are created, with the same contents', JSON.stringify(bo) === JSON.stringify(bn) && bo.length === 5, bo.length + ' vs ' + bn.length + ' :: ' + JSON.stringify(bo.map(r=>r.request_id)) + ' / ' + JSON.stringify(bn.map(r=>r.request_id)) + JSON.stringify(bo[0]) + JSON.stringify(bn[0]));
    ok('...a failed test creates no line, in both', !bn.some(r => r.request_id === 'TJ5'));
    ok('...billing types follow the same rules (stock, MTS, replacement, new app, service)', bn.map(r => r.billing_type).join() === bo.map(r => r.billing_type).join());
    ok('...nothing is created when work is merely completed (billing waits for the QC pass, as today)', (await neu.query(`SELECT count(*)::int c FROM billing_entries WHERE request_id='TJ5'`)).rows[0].c === 0);
    ok('the server-side gate does nothing by default', (await neu.query(`SELECT count(*)::int c FROM service_gate_log`)).rows[0].c === 0);
    ok('every switch starts at the old behaviour', JSON.stringify((await neu.query(`SELECT key, value FROM ledger_settings ORDER BY key`)).rows.map(r => r.key + '=' + r.value)) === JSON.stringify(['billing_source=qc', 'mirror=off', 'service_gate=off', 'verify_identity=off']));

    console.log('\n[2] billing_source = service: the service is recorded when the work is done');
    await neu.query(`UPDATE ledger_settings SET value='service' WHERE key='billing_source'`);
    await job(neu, { id: 'SJ1', sn: 'OP155000008', admin: cn.admin, tech: cn.tech, work: 'REFURB', actual: '1', outgoing: '1', elpos: '1', r110: '1', r1116: '1' });
    await setStatus(neu, 'SJ1', 'pending_final_qc', ', work_completed_at = now()');
    let r = (await neu.query(`SELECT billing_status, final_qc_status, billing_type FROM billing_entries WHERE request_id='SJ1'`)).rows;
    ok('work completed: a line exists straight away, marked waiting for Final QC (not billable yet)', r.length === 1 && r[0].billing_status === 'WAITING_FINAL_QC' && r[0].final_qc_status === 'PENDING', JSON.stringify(r));
    await pass(neu, 'SJ1', cn.admin, false);
    r = (await neu.query(`SELECT billing_status FROM billing_entries WHERE request_id='SJ1'`)).rows;
    ok('a FAILED test leaves it waiting (the service is recorded, the pass is not)', r.length === 1 && r[0].billing_status === 'WAITING_FINAL_QC');
    await pass(neu, 'SJ1', cn.admin, true);
    r = (await neu.query(`SELECT billing_status, final_qc_status FROM billing_entries WHERE request_id='SJ1'`)).rows;
    ok('the pass turns the SAME line billable (READY / PASSED); no second line', r.length === 1 && r[0].billing_status === 'READY' && r[0].final_qc_status === 'PASSED');
    await job(neu, { id: 'SJ2', sn: 'OP155000009', admin: cn.admin, tech: cn.tech, work: 'NEW APP', status: 'checked_in' });
    await pass(neu, 'SJ2', cn.admin);
    r = (await neu.query(`SELECT billing_status, final_qc_status FROM billing_entries WHERE request_id='SJ2'`)).rows;
    ok('a pass with no earlier line still creates one, exactly as before (nothing can be lost)', r.length === 1 && r[0].billing_status === 'READY' && r[0].final_qc_status === 'PASSED');
    await job(neu, { id: 'SJ3', sn: 'OP155000010', admin: cn.admin, tech: cn.tech, work: 'RETURN TO STOCK', swid: 0, clinic: 'TRT Stock', status: 'stocked' });
    r = (await neu.query(`SELECT billing_status, final_qc_status, billing_type FROM billing_entries WHERE request_id='SJ3'`)).rows;
    ok('stock and MTS units are billed as they always were', r.length === 1 && r[0].billing_status === 'READY' && r[0].final_qc_status === 'NOT_REQUIRED' && r[0].billing_type === 'TRT_STOCK_SERVICE');
    await neu.query(`CREATE FUNCTION boom() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'billing broke'; END $$; CREATE TRIGGER trg_boom BEFORE INSERT ON billing_entries FOR EACH ROW EXECUTE FUNCTION boom();`);
    await job(neu, { id: 'SJ4', sn: 'OP155000011', admin: cn.admin, tech: cn.tech, work: 'REFURB', actual: '1', outgoing: '1', elpos: '1', r110: '1', r1116: '1' });
    const sv = await tryq(neu, `UPDATE service_requests SET status='pending_final_qc', work_completed_at=now() WHERE request_id='SJ4'`);
    ok('if recording the line ever fails, the technician\'s save still goes through (the QC pass will create it)', sv.ok && (await neu.query(`SELECT status FROM service_requests WHERE request_id='SJ4'`)).rows[0].status === 'pending_final_qc');
    await neu.query(`DROP TRIGGER trg_boom ON billing_entries; DROP FUNCTION boom();`);
    await pass(neu, 'SJ4', cn.admin);
    ok('...and the QC pass then creates it', (await neu.query(`SELECT billing_status FROM billing_entries WHERE request_id='SJ4'`)).rows[0]?.billing_status === 'READY');
    await neu.query(`UPDATE ledger_settings SET value='qc' WHERE key='billing_source'`);
    await job(neu, { id: 'SJ5', sn: 'OP155000012', admin: cn.admin, tech: cn.tech, work: 'REFURB', actual: '1', outgoing: '1', elpos: '1', r110: '1', r1116: '1' });
    await setStatus(neu, 'SJ5', 'pending_final_qc', ', work_completed_at = now()');
    ok('flipping back to qc restores the old behaviour at once', (await neu.query(`SELECT count(*)::int c FROM billing_entries WHERE request_id='SJ5'`)).rows[0].c === 0);

    console.log('\n[3] service_gate: the server says the same as the app');
    const gate = async (id, sn, work, fields) => { await job(neu, { id, sn, admin: cn.admin, tech: cn.tech, work, ...fields }); return tryq(neu, `UPDATE service_requests SET status='pending_final_qc', work_completed_at=now() WHERE request_id=$1`, [id]); };
    await neu.query(`INSERT INTO applicators(app_sn, app_type, series) SELECT 'GATE'||g, 'Peizo', 'other' FROM generate_series(1,12) g ON CONFLICT DO NOTHING`);
    let g = await gate('GA1', 'GATE1', 'REFURB', {});
    ok('off: an incomplete REFURB goes through and nothing is logged', g.ok && (await neu.query(`SELECT count(*)::int c FROM service_gate_log`)).rows[0].c === 0);
    await neu.query(`UPDATE ledger_settings SET value='log' WHERE key='service_gate'`);
    g = await gate('GA2', 'GATE2', 'REFURB', {});
    const lg = (await neu.query(`SELECT missing FROM service_gate_log WHERE request_id='GA2'`)).rows;
    ok('log: it still goes through, but what it would have refused is recorded, by name', g.ok && lg.length === 1 && lg[0].missing.length === 4 && lg[0].missing.includes('El_Pos'), JSON.stringify(lg));
    await neu.query(`UPDATE ledger_settings SET value='enforce' WHERE key='service_gate'`);
    g = await gate('GA3', 'GATE3', 'REFURB', { actual: '1', outgoing: '1', elpos: '1', r110: '1' });
    ok('enforce: a REFURB missing one reading is refused with a plain reason (RP422)', !g.ok && g.code === 'RP422' && /reference drive/.test(g.msg), g.msg);
    ok('...and the record did not move', (await neu.query(`SELECT status FROM service_requests WHERE request_id='GA3'`)).rows[0].status === 'in_progress');
    g = await gate('GA4', 'GATE4', 'REFURB', { actual: '1', outgoing: '1', elpos: '1', r110: '1', r1116: '1' });
    ok('a complete REFURB goes through', g.ok);
    g = await gate('GA5', 'GATE5', 'REPAIR', { parts: 'electrode' });
    ok('a REPAIR whose only part is the electrode is refused', !g.ok && /part that was replaced/.test(g.msg));
    g = await gate('GA6', 'GATE6', 'REPAIR', { parts: 'no-problem-found' });
    ok('...and so is "no problem found" (a repair means something was replaced)', !g.ok);
    g = await gate('GA7', 'GATE7', 'REPAIR', { parts: 'electrode, cable' });
    ok('a REPAIR with a real part besides the electrode goes through', g.ok);
    g = await gate('GA8', 'GATE8', 'REPAIR-REFURB', { parts: 'cable' });
    ok('REPAIR-REFURB needs both: the readings AND the part', !g.ok && /shock count/.test(g.msg));
    await neu.query(`INSERT INTO recharge_generations(app_sn, generated_by) SELECT 'GATE9', $1 WHERE true`, [cn.admin]).catch(() => {});
    const hasGen = (await neu.query(`SELECT count(*)::int c FROM recharge_generations WHERE app_sn='GATE9'`)).rows[0].c;
    if (hasGen) { g = await gate('GA9', 'GATE9', 'REFURB', {}); ok('a unit that already has a recharge sheet is allowed through (as the app allows)', g.ok); }
    g = await gate('GA10', 'GATE10', 'CHECKED/CLEANED', {});
    ok('other kinds of work are never gated', g.ok);
    g = await tryq(neu, `UPDATE service_requests SET tech_notes='x' WHERE request_id='GA3'`);
    ok('editing a job that is not being sent to Final QC is never blocked', g.ok);
    await neu.query(`UPDATE ledger_settings SET value='off' WHERE key='service_gate'`);
    g = await gate('GA11', 'GATE11', 'REFURB', {});
    ok('off again: back to today instantly', g.ok);

    console.log('\n[4] electrical safety policy is a table, and the policy wins');
    const adm = cn.admin;
    await neu.query(`INSERT INTO users(user_id,name,initials,role,active) VALUES (gen_random_uuid(),'Ledger Tester','LT','admin',true) ON CONFLICT DO NOTHING`);
    const call = (sql, p) => tryq(neu, sql, p);
    await call(`SELECT public.serial_move('es-1','ES-OP155-1','TRT_STOCK','t',NULL,$1,NULL,NULL,'Clinic X')`, [adm]);
    const o1 = (await call(`SELECT public.rep_create_obligation('es-o1','Acme Chiropractic','ES-CASE-1','ES-ORIG-1','RECEIVED',NULL,NULL,NULL,'UNKNOWN',$1) r`, [adm])).rows[0].r;
    let a1 = await call(`SELECT public.rep_assign('es-a1',$1,'ES-OP155-1',NULL,false,NULL,$2,'NOT_REQUIRED') r`, [o1.obligation_id, adm]);
    let cyc = (await neu.query(`SELECT es_applicability FROM qc_cycles WHERE app_sn='ES-OP155-1'`)).rows;
    ok('the policy (every unit tested) overrides a request for "not required"', a1.ok && cyc.length === 1 && cyc[0].es_applicability === 'REQUIRED', JSON.stringify(cyc));
    const cid = (await neu.query(`SELECT id FROM qc_cycles WHERE app_sn='ES-OP155-1'`)).rows[0].id;
    const pr = await call(`SELECT public.qc_record_result('es-r1',$1,'ES-OP155-1','PASS',1,NULL,NULL,NULL,$2) r`, [cid, adm]);
    ok('so a pass with no electrical safety result is refused', !pr.ok && /electrical safety/.test(pr.msg));
    await neu.query(`INSERT INTO qc_requirements(model_prefix, electrical_safety, note) VALUES ('ES-OW','NOT_REQUIRED','test: this model is exempt')`);
    await call(`SELECT public.serial_move('es-2','ES-OW-2','TRT_STOCK','t',NULL,$1,NULL,NULL,'Clinic X')`, [adm]);
    const o2 = (await call(`SELECT public.rep_create_obligation('es-o2','Acme Chiropractic','ES-CASE-2','ES-ORIG-2','RECEIVED',NULL,NULL,NULL,'UNKNOWN',$1) r`, [adm])).rows[0].r;
    await call(`SELECT public.rep_assign('es-a2',$1,'ES-OW-2',NULL,false,NULL,$2,'REQUIRED') r`, [o2.obligation_id, adm]);
    cyc = (await neu.query(`SELECT id, es_applicability FROM qc_cycles WHERE app_sn='ES-OW-2'`)).rows;
    ok('a more specific policy row wins for its models', cyc.length === 1 && cyc[0].es_applicability === 'NOT_REQUIRED');
    const pr2 = await call(`SELECT public.qc_record_result('es-r2',$1,'ES-OW-2','PASS',1,NULL,NULL,NULL,$2) r`, [cyc[0].id, adm]);
    ok('...and those pass without it', pr2.ok && pr2.rows[0].r.electrical_safety === 'NOT_REQUIRED');

    console.log('\n[5] clinic identity');
    const rc = async (nm) => (await neu.query(`SELECT public.resolve_clinic($1) s`, [nm])).rows[0].s;
    ok('an exact name resolves to its SWID', (await rc('Acme Chiropractic')) === 101);
    ok('...ignoring case, spacing and the stray "&amp;" some names carry', (await rc('  beta  wellness &amp; spine ')) === 102);
    ok('a name that is only similar does NOT resolve (no guessing)', (await rc('Acme Chiro')) === null);
    await neu.query(`INSERT INTO clinic_aliases(alias_norm, swid, evidence) VALUES ('acme chiro', 101, 'confirmed by Alexa')`);
    ok('a reviewed alias resolves', (await rc('Acme Chiro')) === 101);
    ok('a new case picks up the SWID by itself', (await neu.query(`SELECT clinic_swid FROM replacement_obligations WHERE origin_request_id='ES-CASE-1'`)).rows[0].clinic_swid === 101);

    console.log('\n[6] reviewing quarantined serials');
    await neu.query(`INSERT INTO migration_quarantine(legacy_table, legacy_id, app_sn, reason, detail, batch) VALUES ('service_requests','Q1','OP1553944','NEAR_DUPLICATE_SERIAL','same unit as OP155003944','b1'), ('service_requests','Q2','XYZ-9','MALFORMED_SERIAL','x','b1')`);
    const qid = (await neu.query(`SELECT id FROM migration_quarantine WHERE legacy_id='Q1'`)).rows[0].id, qid2 = (await neu.query(`SELECT id FROM migration_quarantine WHERE legacy_id='Q2'`)).rows[0].id;
    const tech = cn.tech;
    let qr = await call(`SELECT public.quarantine_resolve('q-1',$1,'ALIAS_OF','OP155003944','typed with a missing zero',$2) r`, [qid, tech]);
    ok('a technician cannot resolve a review item', !qr.ok && qr.code === 'RP403');
    qr = await call(`SELECT public.quarantine_resolve('q-1',$1,'ALIAS_OF',NULL,NULL,$2) r`, [qid, adm]);
    ok('"same unit as" needs the other serial', !qr.ok && qr.code === 'RP422');
    await call(`SELECT public.serial_move('q-m1','OP155003944','BENCH','t',NULL,$1)`, [adm]);
    await call(`SELECT public.serial_move('q-m2','OP1553944','RECEIVING','t',NULL,$1)`, [adm]);
    qr = await call(`SELECT public.quarantine_resolve('q-2',$1,'ALIAS_OF','OP155003944','typed with a missing zero',$2) r`, [qid, adm]);
    ok('a manager confirms the pair is one unit', qr.ok);
    ok('...the story of either spelling now shows all the events together', (await neu.query(`SELECT count(*)::int c FROM serial_timeline('OP1553944')`)).rows[0].c === 2 && (await neu.query(`SELECT count(*)::int c FROM serial_timeline('OP155003944')`)).rows[0].c === 2);
    ok('...and the service records themselves were not touched', (await neu.query(`SELECT count(*)::int c FROM service_requests WHERE app_sn IN ('OP1553944','OP155003944')`)).rows[0].c === 0);
    qr = await call(`SELECT public.quarantine_resolve('q-3',$1,'SEPARATE','x','different units, checked the labels',$2) r`, [qid2, adm]);
    ok('"these are separate" is recorded without any alias', qr.ok && (await neu.query(`SELECT count(*)::int c FROM serial_aliases`)).rows[0].c === 1);
    qr = await call(`SELECT public.quarantine_resolve('q-4',$1,'IGNORE',NULL,NULL,$2) r`, [qid, adm]);
    ok('an item cannot be resolved twice', !qr.ok && qr.code === 'RP409');

    console.log('\n[7] sign-in proof (verify_identity)');
    const someone = (await neu.query(`SELECT user_id FROM users WHERE name='Nick'`)).rows[0].user_id;
    await neu.query(`UPDATE users SET role='tech', active=true, pin=extensions.crypt('secret-99', extensions.gen_salt('bf')) WHERE user_id=$1`, [someone]);
    const asWorkstation = async (sub, sql, p) => { await neu.query(`SELECT set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub, role: 'authenticated' })]); return tryq(neu, sql, p); };
    const W1 = '11111111-1111-1111-1111-111111111111', W2 = '22222222-2222-2222-2222-222222222222';
    let m = await asWorkstation(W1, `SELECT public.serial_move('v-1','VER-1','BENCH','t',NULL,$1) r`, [someone]);
    ok('off (default): a named person is enough, as today', m.ok);
    await neu.query(`UPDATE ledger_settings SET value='on' WHERE key='verify_identity'`);
    m = await asWorkstation(W1, `SELECT public.serial_move('v-2','VER-2','BENCH','t',NULL,$1) r`, [someone]);
    ok('on: a name without a verified sign-in is refused', !m.ok && m.code === 'RP403' && /sign in again/.test(m.msg));
    let s = await asWorkstation(W1, `SELECT public.ledger_session_start($1,'wrong-password') ok`, [someone]);
    ok('a wrong password does not start a session', s.ok && s.rows[0].ok === false);
    s = await asWorkstation(W1, `SELECT public.ledger_session_start($1,'secret-99') ok`, [someone]);
    ok('the person\'s own password starts one (checked by the database)', s.ok && s.rows[0].ok === true, JSON.stringify(s));
    m = await asWorkstation(W1, `SELECT public.serial_move('v-3','VER-3','BENCH','t',NULL,$1) r`, [someone]);
    ok('...then their commands are accepted from that workstation', m.ok);
    m = await asWorkstation(W2, `SELECT public.serial_move('v-4','VER-4','BENCH','t',NULL,$1) r`, [someone]);
    ok('...but not from a different workstation login', !m.ok && m.code === 'RP403');
    await neu.query(`UPDATE ledger_sessions SET expires_at = now() - interval '1 minute'`);
    m = await asWorkstation(W1, `SELECT public.serial_move('v-5','VER-5','BENCH','t',NULL,$1) r`, [someone]);
    ok('...and not after the session has expired', !m.ok && m.code === 'RP403');
    await neu.query(`UPDATE ledger_settings SET value='off' WHERE key='verify_identity'`);

    console.log('\n[8] old screens versus the ledger');
    const sd = (await neu.query(`SELECT kind, count(*)::int n FROM shadow_summary() ks, LATERAL (SELECT ks.kind k) x JOIN LATERAL (SELECT 1) y ON true GROUP BY kind`).catch(() => ({ rows: [] }))).rows;
    await neu.query(`INSERT INTO stock_records(app_sn, condition) VALUES ('OP155000001','ready')`).catch(() => {});
    const diffs = (await neu.query(`SELECT kind, reference FROM shadow_differences()`)).rows;
    ok('a unit the old pile has but the ledger has not seen is reported, with both answers', diffs.some(d => d.kind === 'STOCK_IN_OLD_ONLY' && d.reference === 'OP155000001'), JSON.stringify(diffs.slice(0, 3)));
    ok('the summary counts them by kind', (await neu.query(`SELECT differences FROM shadow_summary() WHERE kind='STOCK_IN_OLD_ONLY'`)).rows[0]?.differences >= 1);
    await call(`SELECT public.serial_observe('sh-1','OP155000001','TRT_STOCK','test',$1)`, [adm]);
    ok('once the ledger catches up the difference disappears', !(await neu.query(`SELECT kind, reference FROM shadow_differences()`)).rows.some(d => d.kind === 'STOCK_IN_OLD_ONLY' && d.reference === 'OP155000001'));

    console.log('\n[8b] the hand-run smoke test for 84');
    const smoke = fs.readFileSync(path.resolve(__dirname, '../../../../../docs/ledger/smoke_test_84_rolls_back.sql'), 'utf8');
    const snapshot = async () => (await neu.query(`SELECT (SELECT count(*) FROM billing_entries)::int b, (SELECT count(*) FROM service_requests)::int s, (SELECT count(*) FROM customers)::int c, (SELECT count(*) FROM applicators)::int a, (SELECT string_agg(key || value, ',' ORDER BY key) FROM ledger_settings) st`)).rows[0];
    const before84 = await snapshot();
    const sm = await tryq(neu, smoke);
    ok('it ends with its own PASSED message (the good result)', !sm.ok && /SMOKE 84 PASSED - everything was rolled back/.test(sm.msg), sm.msg);
    ok('...and it left nothing behind: no records, no billing, switches exactly as before', JSON.stringify(before84) === JSON.stringify(await snapshot()));

    console.log('\n[8c] the hand-run verification for 84');
    const v84 = (await neu.query(fs.readFileSync(path.resolve(__dirname, '../../../../../docs/ledger/verify_after_84.sql'), 'utf8'))).rows;
    ok('every row of verify_after_84.sql says OK', v84.length >= 9 && v84.every(r => r.result === 'OK'), JSON.stringify(v84.filter(r => r.result !== 'OK')));

    console.log('\n[9] rollback of 84 puts the original functions back');
    const defOf = async (c, name) => (await c.query(`SELECT pg_get_functiondef(oid) d FROM pg_proc WHERE proname=$1 AND pronamespace='public'::regnamespace`, [name])).rows[0]?.d;
    ok('(before) the new database has the new billing function', /_setting\('billing_source'/.test(await defOf(neu, 'auto_create_billing')));
    await neu.query(DN84);
    const liveDef = fs.readFileSync(path.resolve(__dirname, 'live_auto_create_billing.sql'), 'utf8').replace(/\r\n/g, '\n').trim();
    ok('the billing function is restored EXACTLY as it was live (character for character)', (await defOf(neu, 'auto_create_billing')).trim() === liveDef);
    ok('...and it is identical to the original database\'s copy', (await defOf(neu, 'auto_create_billing')) === (await defOf(orig, 'auto_create_billing')));
    const trg = (await neu.query(`SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND tgrelid='service_requests'::regclass ORDER BY 1`)).rows.map(r => r.tgname).join();
    ok('the triggers on service_requests are exactly the original four', trg === (await orig.query(`SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND tgrelid='service_requests'::regclass ORDER BY 1`)).rows.map(r => r.tgname).join(), trg);
    ok('every 84 table, function and setting is gone', (await neu.query(`SELECT count(*)::int c FROM pg_class WHERE relnamespace='public'::regnamespace AND relname IN ('service_gate_log','qc_requirements','clinic_aliases','serial_aliases','ledger_sessions')`)).rows[0].c === 0
      && (await neu.query(`SELECT count(*)::int c FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('_setting','_es_policy','resolve_clinic','serial_canonical','quarantine_resolve','ledger_session_start','shadow_differences','shadow_summary','service_gate')`)).rows[0].c === 0);
    ok('83 still works after 84 is rolled back (the ledger functions are back to their 83 versions)', (await tryq(neu, `SELECT public.serial_move('after-1','AFTER-1','BENCH','t',NULL,$1)`, [adm])).ok);
    const bo2 = await billing(orig);
    await job(neu, { id: 'RB1', sn: 'OP155000012', admin: cn.admin, tech: cn.tech, work: 'REFURB', actual: '1', outgoing: '1', elpos: '1', r110: '1', r1116: '1' });
    await setStatus(neu, 'RB1', 'pending_final_qc', ', work_completed_at = now()'); await pass(neu, 'RB1', cn.admin);
    ok('billing after the rollback works exactly as originally', (await neu.query(`SELECT billing_status, final_qc_status FROM billing_entries WHERE request_id='RB1'`)).rows[0].billing_status === 'READY');
    await neu.query(DN84);
    ok('the rollback can be run twice', true);
    await neu.query(DN83);
    ok('then 83 itself rolls back, leaving only the original schema', (await neu.query(`SELECT count(*)::int c FROM pg_class WHERE relnamespace='public'::regnamespace AND relname IN ('serial_events','ledger_settings','replacement_obligations')`)).rows[0].c === 0);
    for (const c of [orig, neu]) await c.end();
  } finally { await rep.stop(); stopOrphans(); }
  console.log('\n' + (bad === 0 ? 'ALL CHECKS PASSED (' + n + ')' : bad + ' CHECK(S) FAILED'));
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

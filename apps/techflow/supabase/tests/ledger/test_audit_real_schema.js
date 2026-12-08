// Migration 101 against a replica of the REAL schema and its triggers: every step of a job's life leaves audit rows, including the
// billing line the database itself creates, and the existing flow still works. node test_audit_real_schema.js
const { start, stopOrphans } = require('./replica.js');
let bad = 0; const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (!c && x ? '   ' + x : '')); if (!c) bad++; };
(async () => {
  const rep = await start();
  ok('every migration, including 101, applies on the real schema', !rep.failed.some(f => /101|audit/.test(f)), rep.failed.join(' | ').slice(0, 300));
  const c = await rep.clone('t_audit');
  const admin = (await c.query(`SELECT user_id FROM users WHERE role='admin' AND active ORDER BY name LIMIT 1`)).rows[0].user_id;
  const tech = (await c.query(`SELECT user_id, name FROM users WHERE role='tech' AND active ORDER BY name LIMIT 1`)).rows[0];
  await c.query(`INSERT INTO customers(swid, clinic_name) VALUES (101,'Acme Chiropractic') ON CONFLICT (swid) DO NOTHING`);
  await c.query(`INSERT INTO applicators(app_sn, app_type, series) VALUES ('OP155S000900','Peizo','other') ON CONFLICT DO NOTHING`);
  await c.query(`SELECT set_config('request.headers', $1, false)`, [JSON.stringify({ 'x-client-info': 'supabase-js-web/2.119.0 person/' + tech.user_id })]);
  const n0 = (await c.query(`SELECT count(*)::int n FROM audit_log WHERE category='record'`)).rows[0].n;
  await c.query(`INSERT INTO service_requests(request_id, swid, clinic_name, app_type, series, checked_in_by, status, work_done, technician, app_sn) VALUES ('ZA1',101,'Acme Chiropractic','Peizo','other',$1,'in_progress','REFURB',$2,'OP155S000900')`, [admin, tech.user_id]);
  await c.query(`UPDATE service_requests SET status='pending_final_qc', work_completed_at=now() WHERE request_id='ZA1'`);
  await c.query(`INSERT INTO qc_events(request_id, qc_stage, result, performed_by, is_final_pass) VALUES ('ZA1','final','pass',$1,true)`, [admin]);
  const q = async (sql) => (await c.query(sql)).rows;
  const sr = await q(`SELECT action, detail, actor, app_sn FROM audit_log WHERE request_id='ZA1' AND entity_type='service_requests' ORDER BY created_at`);
  ok('the job being created and moved to Final QC are both recorded with the person and serial', sr.length >= 2 && sr.every(r => r.actor === tech.user_id && r.app_sn === 'OP155S000900') && sr.some(r => /status: in_progress -> pending_final_qc/.test(r.detail)), JSON.stringify(sr).slice(0, 300));
  ok('the Final QC pass is recorded', (await q(`SELECT 1 FROM audit_log WHERE request_id='ZA1' AND entity_type='qc_events'`)).length === 1);
  const bl = await q(`SELECT action, app_sn, request_id FROM audit_log WHERE entity_type='billing_entries' AND request_id='ZA1'`);
  ok('the billing line the database creates by itself is recorded too', bl.length >= 1 && bl[0].app_sn === 'OP155S000900', JSON.stringify(bl));
  ok('the existing flow still works: the pass created its billing line', (await q(`SELECT 1 FROM billing_entries WHERE request_id='ZA1'`)).length === 1);
  await c.query(`UPDATE service_requests SET voided=true, void_reason='test' WHERE request_id='ZA1'`);
  ok('removing the job is recorded', (await q(`SELECT 1 FROM audit_log WHERE request_id='ZA1' AND detail LIKE '%voided: false -> true%'`)).length === 1);
  ok('rows were added', (await q(`SELECT count(*)::int n FROM audit_log WHERE category='record'`))[0].n > n0);
  await c.end(); await rep.stop(); stopOrphans();
  console.log(bad ? bad + ' FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); stopOrphans(); process.exit(1); });

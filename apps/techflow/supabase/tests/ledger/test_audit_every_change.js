// Migration 101 (the audit log records every change) on PGlite with minimal copies of the tables. node test_audit_every_change.js
const fs = require('fs'), path = require('path');
const { PGlite } = require('@electric-sql/pglite');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const db = new PGlite();
  await db.exec(`CREATE TABLE users (user_id uuid PRIMARY KEY, name text, role text);
    INSERT INTO users VALUES ('11111111-1111-1111-1111-111111111111','Pat','tech');
    CREATE TABLE audit_log (log_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(), actor uuid REFERENCES users(user_id), role_at_time text,
      category text NOT NULL CHECK (category IN ('qc','work','ship','mts','repair','billing','void','system','cart')), action text NOT NULL, detail text, request_id text, app_sn text, swid integer, entity_type text, entity_id uuid);
    CREATE RULE audit_no_update AS ON UPDATE TO audit_log DO INSTEAD NOTHING; CREATE RULE audit_no_delete AS ON DELETE TO audit_log DO INSTEAD NOTHING;
    CREATE TABLE service_requests (request_id text PRIMARY KEY, app_sn text, replacement_sn text, clinic_name text, app_type text, status text, voided boolean DEFAULT false, work_done text, secret_token text, updated_at timestamptz DEFAULT now());
    CREATE TABLE billing_entries (billing_id serial PRIMARY KEY, request_id text, clinic_name text, tracking_number text);
    CREATE TABLE priority_alerts (alert_id text PRIMARY KEY, app_sn text, clinic_name text, picked_up_by uuid);`);
  const mig = fs.readFileSync(path.join(__dirname, '../../migrations/20261208000101_audit_every_change.sql'), 'utf8');
  await db.exec(mig); await db.exec(mig); // twice: re-running must be safe
  const rows = async (where = '1=1') => (await db.query(`select * from audit_log where ${where} order by created_at, log_id`)).rows;
  const count = async (where = '1=1') => (await db.query(`select count(*)::int n from audit_log where ${where}`)).rows[0].n;
  const person = (id) => db.exec(`select set_config('request.headers', '{"x-client-info":"supabase-js-web/2.119.0 person/${id}"}', false)`);

  await db.exec("insert into service_requests (request_id, app_sn, clinic_name, app_type, status, secret_token) values ('SW-1','OP155S000001','Zz Clinic','500 S APP','checked_in','abc')");
  let r = await rows("action like 'Record created%'");
  ok(r.length === 1 && r[0].request_id === 'SW-1' && r[0].app_sn === 'OP155S000001' && /Zz Clinic/.test(r[0].detail) && r[0].category === 'record' && r[0].entity_type === 'service_requests', 'creating a job writes one row with the job, serial and clinic');
  ok(!/abc|secret_token/.test(r[0].detail), 'columns that look like secrets are never copied into the log');
  ok(/\(back end\)/.test(r[0].detail) && r[0].actor === null, 'a change with no signed-in person is marked back end');

  await db.exec("update service_requests set updated_at = now() + interval '1 minute' where request_id='SW-1'");
  ok(await count("action like 'Record changed%'") === 0, 'a save that changes nothing that matters writes nothing');

  await person('11111111-1111-1111-1111-111111111111');
  await db.exec("update service_requests set status='in_progress', work_done='REPAIR-REFURB' where request_id='SW-1'");
  r = await rows("action like 'Record changed%'");
  ok(r.length === 1 && /status: checked_in -> in_progress/.test(r[0].detail) && /work_done: \(blank\) -> REPAIR-REFURB/.test(r[0].detail), 'a change lists each field, old -> new');
  ok(r[0].actor === '11111111-1111-1111-1111-111111111111' && r[0].role_at_time === 'tech' && !/back end/.test(r[0].detail), 'the signed-in person and role are recorded');

  await db.exec("update service_requests set voided=true where request_id='SW-1'");
  ok(await count("detail like '%voided: false -> true%'") === 1, 'removing (voiding) a job is recorded');
  await db.exec("delete from service_requests where request_id='SW-1'");
  r = await rows("action like 'Record deleted%'");
  ok(r.length === 1 && r[0].app_sn === 'OP155S000001' && /Zz Clinic/.test(r[0].detail), 'a hard delete is recorded with what was deleted');

  await db.exec("select set_config('request.headers', '{\"x-client-info\":\"supabase-js-web/2.119.0 person/99999999-9999-9999-9999-999999999999\"}', false)");
  await db.exec("insert into priority_alerts values ('ALT-1','OP155S000009','Zz Clinic', null)");
  r = await rows("entity_type='priority_alerts'");
  ok(r.length === 1 && r[0].actor === null && /back end/.test(r[0].detail), 'a person id that is not a real user is treated as back end, never invented');

  await person('11111111-1111-1111-1111-111111111111');
  await db.exec("insert into service_requests (request_id, app_sn, clinic_name, status) values ('SW-2','OP155S000002','Aa Clinic','checked_in'); insert into billing_entries (request_id, clinic_name, tracking_number) values ('SW-2','Aa Clinic','1Z1')");
  r = await rows("entity_type='billing_entries'");
  ok(r.length === 1 && r[0].request_id === 'SW-2' && r[0].app_sn === 'OP155S000002', 'a billing line is tied to its job and serial');

  // rows the page writes: a missing serial and clinic are filled in from the job
  await db.exec("insert into audit_log (category, action, detail, request_id) values ('work','Job claimed','from Ready Queue','SW-2')");
  r = await rows("action='Job claimed'");
  ok(r[0].app_sn === 'OP155S000002' && /from Ready Queue · Aa Clinic/.test(r[0].detail), 'a page row with no serial gets it from its job, and a bare "Job claimed" gets the clinic');
  await db.exec("insert into audit_log (category, action, detail, request_id) values ('work','Ad-hoc entry created',null,'SW-2')");
  r = await rows("action='Ad-hoc entry created'");
  ok(/Aa Clinic/.test(r[0].detail), 'an "Ad-hoc entry created" with no detail gets the clinic');
  await db.exec("insert into audit_log (category, action, detail, app_sn) values ('work','Something else','keep this','OP155S000777')");
  r = await rows("action='Something else'");
  ok(r[0].detail === 'keep this' && r[0].app_sn === 'OP155S000777', 'a row that is already complete is left exactly as written');

  // the log itself stays append-only
  await db.exec("update audit_log set action='x'; delete from audit_log");
  ok(await count("action='x'") === 0 && await count() > 5, 'the log still cannot be edited or deleted');

  // a failing audit write never blocks a real save
  await db.exec("alter table audit_log add constraint forbid check (action not like 'Record created (service_requests)%') not valid");
  let blocked = false; try { await db.exec("insert into service_requests (request_id, app_sn, clinic_name, status) values ('SW-3','OP155S000003','Bb Clinic','checked_in')"); } catch (e) { blocked = true; }
  ok(!blocked && (await db.query("select count(*)::int n from service_requests where request_id='SW-3'")).rows[0].n === 1, 'if the audit write fails, the job still saves');
  await db.exec("alter table audit_log drop constraint forbid");

  const rb = fs.readFileSync(path.join(__dirname, '../../migrations/20261208000101_audit_every_change_ROLLBACK.sql'), 'utf8'); await db.exec(rb);
  const t = await db.query("select count(*)::int n from pg_trigger where tgname in ('trg_audit_record','trg_audit_fill_context')");
  const before = await count(); await db.exec("insert into service_requests (request_id, app_sn, clinic_name, status) values ('SW-4','OP155S000004','Cc Clinic','checked_in')");
  ok(t.rows[0].n === 0 && await count() === before, 'rollback removes the triggers and nothing is written afterwards');
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

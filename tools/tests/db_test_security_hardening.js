// Proves migration 94 (security hardening) on the REAL database without changing it: the migration is applied inside a transaction, behaviour is checked as a signed-in staff login, an outsider and a signed-out caller,
// and the transaction is ROLLED BACK. Nothing is written for good. Run it before the migration, and again afterwards (it then proves the same things on the already-changed database).
// node tools/tests/db_test_security_hardening.js [--after]      (--after: do not apply the migration first; the database already has it)
const fs = require('fs'), path = require('path'); const env = require('../lib/env');
const after = process.argv.includes('--after');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
const mig = fs.readFileSync(path.join(__dirname, '../../apps/techflow/supabase/migrations/20261114000094_security_hardening.sql'), 'utf8');
const STAFF = `perform set_config('request.jwt.claims', '{"email":"device@softwavetrt.com","role":"authenticated"}', true); set local role authenticated;`;
const OUTSIDER = `perform set_config('request.jwt.claims', '{"email":"outsider@example.com","role":"authenticated"}', true); set local role authenticated;`;
const ANON = `perform set_config('request.jwt.claims', '{"role":"anon"}', true); set local role anon;`;
const blk = (name, body) => `do $t$ declare v_admin uuid; v_tmp uuid; v_n int; v_x int; v_b boolean; v_j jsonb; begin select user_id into v_admin from public.users where role='admin' and active limit 1; select user_id into v_tmp from public.users where name like 'zz-sectest%' limit 1;
  begin ${body} exception when others then insert into res(name, ok, detail) values (${JSON.stringify(name).replace(/"/g, "'")}, false, 'ERROR ' || sqlstate || ' ' || left(sqlerrm, 90)); end; reset role; end $t$;`;
const expectErr = (name, role, call, wanted) => blk(name, `${role} begin ${call}; insert into res values ('${name}', false, 'was allowed'); exception when others then insert into res values ('${name}', (sqlerrm ~* '${wanted}'), left(sqlerrm, 90)); end;`);
const test = [
  `create temp table res(name text, ok boolean, detail text); grant all on res to public;`,
  // set up a throw-away user for the checks (as the database owner; rolled back at the end)
  `insert into public.users (name, initials, role, active) values ('zz-sectest-user','ZZ','tech',true);`,
  `update public.users set pin = extensions.crypt('Correct!1', extensions.gen_salt('bf')) where name='zz-sectest-user';`,
  blk('staff: create a user through admin_upsert_user', `${STAFF} select public.admin_upsert_user(v_admin,'x',null,'zz-sectest-2','tech',true,false,false,false,false,false) into v_tmp; reset role; insert into res values ('staff: create a user through admin_upsert_user', v_tmp is not null, v_tmp::text);`),
  expectErr('outsider cannot use admin_upsert_user', OUTSIDER, `perform public.admin_upsert_user(v_admin,'x',null,'zz-sectest-3','tech',true,false,false,false,false,false)`, 'Not authorized'),
  expectErr('signed-out caller cannot use admin_upsert_user', ANON, `perform public.admin_upsert_user(v_admin,'x',null,'zz-sectest-4','tech',true,false,false,false,false,false)`, 'permission denied'),
  blk('only one admin_upsert_user remains', `select count(*) into v_n from pg_proc where proname='admin_upsert_user'; insert into res values ('only one admin_upsert_user remains', v_n = 1, v_n::text);`),
  expectErr('outsider cannot reset a password with admin_set_user_pin', OUTSIDER, `perform public.admin_set_user_pin(v_admin,'x',v_tmp,'Hacked!99')`, 'Not authorized'),
  blk('staff can still set a password (admin_set_user_pin)', `select user_id into v_tmp from public.users where name='zz-sectest-user'; ${STAFF} perform public.admin_set_user_pin(v_admin,'x',v_tmp,'Correct!1'); reset role; insert into res values ('staff can still set a password (admin_set_user_pin)', true, 'ok');`),
  expectErr('outsider cannot use check_tech_pin', OUTSIDER, `perform public.check_tech_pin(v_admin,'x')`, 'Not authorized'),
  expectErr('signed-out caller cannot use check_tech_pin', ANON, `perform public.check_tech_pin(v_admin,'x')`, 'permission denied'),
  blk('staff: password check works, a correct password is accepted', `select user_id into v_tmp from public.users where name='zz-sectest-user'; ${STAFF} v_b := public.check_tech_pin(v_tmp,'Correct!1'); reset role; insert into res values ('staff: password check works, a correct password is accepted', v_b, v_b::text);`),
  blk('a wrong password is refused', `select user_id into v_tmp from public.users where name='zz-sectest-user'; ${STAFF} v_b := public.check_tech_pin(v_tmp,'nope'); reset role; insert into res values ('a wrong password is refused', v_b = false, v_b::text);`),
  ...(after ? [] : [blk('after 10 wrong tries even the right password is refused for a while', `select user_id into v_tmp from public.users where name='zz-sectest-user'; ${STAFF} for i in 1..10 loop perform public.check_tech_pin(v_tmp,'wrong'||i); end loop; v_b := public.check_tech_pin(v_tmp,'Correct!1'); reset role; select count(*) into v_n from public.pin_attempts where user_id=v_tmp; insert into res values ('after 10 wrong tries even the right password is refused for a while', v_b = false and v_n = 10, 'accepted=' || v_b || ' attempts=' || v_n);`),
    blk('the limit lifts and a correct password clears the count', `select user_id into v_tmp from public.users where name='zz-sectest-user'; delete from public.pin_attempts where user_id=v_tmp; ${STAFF} perform public.check_tech_pin(v_tmp,'bad'); v_b := public.check_tech_pin(v_tmp,'Correct!1'); reset role; select count(*) into v_n from public.pin_attempts where user_id=v_tmp; insert into res values ('the limit lifts and a correct password clears the count', v_b and v_n = 0, 'accepted=' || v_b || ' attempts=' || v_n);`)]),
  blk('staff still read every column the app asks for', `${STAFF} select count(*) into v_n from (select user_id,name,initials,role,active,can_room_qc,can_final_qc,can_stage_ship,can_triage_ready_queue,color_index,view_only from public.users) s; reset role; insert into res values ('staff still read every column the app asks for', v_n > 5, v_n::text);`),
  expectErr('staff can no longer read the password hash', STAFF, `perform pin from public.users limit 1`, 'permission denied'),
  expectErr('select * on users is refused (the hash is not exposed)', STAFF, `perform * from public.users limit 1`, 'permission denied'),
  blk('signed-out caller reads no users', `${ANON} select count(*) into v_n from (select user_id, name from public.users) s; reset role; insert into res values ('signed-out caller reads no users', v_n = 0, v_n::text);`),
  blk('billing triggers still run for staff (a status change that bills)', `${STAFF} update public.service_requests set status='stocked' where request_id = (select request_id from public.service_requests where status='in_progress' and not voided limit 1); reset role; insert into res values ('billing triggers still run for staff (a status change that bills)', true, 'ok');`),
  blk('stock view: staff count equals owner count', `select count(*) into v_n from public.current_stock_state; ${STAFF} select count(*) into v_x from public.current_stock_state; reset role; insert into res values ('stock view: staff count equals owner count', v_x = v_n, 'staff=' || v_x || ' owner=' || v_n);`),
  blk('stock view: an outsider sees nothing', `${OUTSIDER} select count(*) into v_n from public.current_stock_state; reset role; insert into res values ('stock view: an outsider sees nothing', v_n = 0, v_n::text);`),
  blk('billing-sync secret is blank', `select count(*) into v_n from public.billing_sync_config where shared_secret is not null or webhook_url is not null; insert into res values ('billing-sync secret is blank', v_n = 0, v_n::text);`),
  expectErr('staff cannot TRUNCATE a table', STAFF, `truncate public.important_items`, 'permission denied'),
  blk('staff can still insert, update and delete normal rows', `${STAFF} insert into public.important_items(app_sn, reason, added_by) values ('OP155SECTEST','HERE',v_admin); update public.important_items set note='x' where app_sn='OP155SECTEST'; delete from public.important_items where app_sn='OP155SECTEST'; reset role; insert into res values ('staff can still insert, update and delete normal rows', true, 'ok');`),
  expectErr('signed-out caller cannot write to a table', ANON, `insert into public.audit_log(category, action) values ('work','probe')`, 'permission denied|row-level security'),
  blk('staff: increment_refurb_count still works', `${STAFF} v_j := public.increment_refurb_count('100 APP','OP155SECTEST'); reset role; insert into res values ('staff: increment_refurb_count still works', v_j is not null, v_j::text);`),
  expectErr('outsider cannot use increment_refurb_count', OUTSIDER, `perform public.increment_refurb_count('100 APP','OP155SECTEST2')`, 'Not authorized'),
  blk('staff can still read every table the app loads', `${STAFF} select (select count(*) from public.service_requests) + (select count(*) from public.billing_entries) + (select count(*) from public.qc_events) + (select count(*) from public.applicators) + (select count(*) from public.customers) + (select count(*) from public.audit_log) + (select count(*) from public.announcements) + (select count(*) from public.stock_records) + (select count(*) from public.recharge_generations) + (select count(*) from public.repair_parts) + (select count(*) from public.work_types) + (select count(*) from public.important_items) into v_n; reset role; insert into res values ('staff can still read every table the app loads', v_n > 1000, v_n::text);`),
  blk('staff can still write an audit entry', `${STAFF} insert into public.audit_log(category, action, detail) values ('work','security test','probe'); reset role; insert into res values ('staff can still write an audit entry', true, 'ok');`),
  blk('staff can still change a service record', `${STAFF} update public.service_requests set tech_notes = tech_notes where request_id = (select request_id from public.service_requests where not voided limit 1); reset role; insert into res values ('staff can still change a service record', true, 'ok');`),
  blk('audit log rows still cannot be edited or deleted', `${STAFF} update public.audit_log set detail='x' where category='work' and action='security test'; delete from public.audit_log where action='security test'; reset role; select count(*) into v_n from public.audit_log where action='security test'; insert into res values ('audit log rows still cannot be edited or deleted', v_n = 1, 'rows=' || v_n);`),
  `select name, ok, detail from res order by ok, name;`
];
(async () => {
  const sql = 'begin;\n' + (after ? '' : mig + '\n') + test.join('\n') + '\nrollback;';
  // the last row-producing statement is the result list; the rollback leaves the database exactly as it was
  const r = await q(sql);
  if (!Array.isArray(r)) { console.log('ERR', JSON.stringify(r).slice(0, 600)); process.exit(1); }
  let fails = 0; r.forEach(x => { console.log((x.ok ? 'PASS  ' : 'FAIL  ') + x.name + '  [' + x.detail + ']'); if (!x.ok) fails++; });
  console.log(fails ? fails + ' FAILED' : 'ALL PASS (' + r.length + ' checks). The transaction was rolled back: nothing was changed.');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

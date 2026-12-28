// Proves migration 103 (every admin action checks the admin's password) on the REAL database without changing it.
// The migration is applied inside a transaction, every way in is tried as a signed-in staff login, an outsider and a signed-out caller,
// and the transaction is ROLLED BACK. Nothing is written for good. Throw-away people and sign-in accounts exist only inside the transaction.
// node tools/tests/db_test_admin_password.js [--after]      (--after: the database already has migration 103; do not apply it again)
const fs = require('fs'), path = require('path'); const env = require('../lib/env');
const after = process.argv.includes('--after');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
const mig = fs.readFileSync(path.join(__dirname, '../../apps/techflow/supabase/migrations/20261228000103_admin_password_check.sql'), 'utf8');

const ST1 = '11111111-1111-4111-8111-111111111111', ST2 = '22222222-2222-4222-8222-222222222222';
const STAFF = `perform set_config('request.jwt.claims', '{"email":"zz-station@softwavetrt.com","role":"authenticated","sub":"${ST1}"}', true); set local role authenticated;`;
const OUTSIDER = `perform set_config('request.jwt.claims', '{"email":"outsider@example.com","role":"authenticated","sub":"${ST2}"}', true); set local role authenticated;`;
const ANON = `perform set_config('request.jwt.claims', '{"role":"anon"}', true); set local role anon;`;
const ids = `select user_id into v_admin from public.users where name='zz-pw-admin'; select user_id into v_tech from public.users where name='zz-pw-tech'; select user_id into v_target from public.users where name='zz-pw-target';`;
const pinIs = (pw) => `(select pin = extensions.crypt('${pw}', pin) from public.users where user_id = v_target)`;
const blk = (name, body) => `do $t$ declare v_admin uuid; v_tech uuid; v_target uuid; v_n int; v_b boolean; v_u uuid; begin ${ids}
  begin ${body} exception when others then reset role; insert into res(name, ok, detail) values (${sq(name)}, false, 'ERROR ' || sqlstate || ' ' || left(sqlerrm, 100)); end; reset role; end $t$;`;
const sq = (s) => "'" + s.replace(/'/g, "''") + "'";
const expectErr = (name, role, call, wanted) => blk(name, `begin ${role} ${call}; reset role; insert into res values (${sq(name)}, false, 'was allowed'); exception when others then reset role; insert into res values (${sq(name)}, sqlerrm ~* ${sq(wanted)}, left(sqlerrm, 100)); end;`);
const clear = `delete from public.pin_attempts where user_id = v_admin;`;

const test = [
  `create temp table res(name text, ok boolean, detail text); grant all on res to public;`,
  // throw-away people (rolled back): an admin, a technician, a person whose password gets changed
  `insert into public.users (name, initials, role, active, pin) values
     ('zz-pw-admin','ZA','admin',true, extensions.crypt('Right!123', extensions.gen_salt('bf'))),
     ('zz-pw-tech','ZT','tech',true, extensions.crypt('Tech!1234', extensions.gen_salt('bf'))),
     ('zz-pw-target','ZG','tech',true, extensions.crypt('Old!1234', extensions.gen_salt('bf')));`,
  // throw-away computer sign-in accounts (rolled back): the one this test is "signed in" as, and another one
  `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
     confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, reauthentication_token, phone_change, phone_change_token) values
   ('00000000-0000-0000-0000-000000000000','${ST1}','authenticated','authenticated','zz-station@softwavetrt.com', extensions.crypt('Station!77', extensions.gen_salt('bf',10)), now(), '{}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '', '', '', '', ''),
   ('00000000-0000-0000-0000-000000000000','${ST2}','authenticated','authenticated','zz-other@softwavetrt.com', extensions.crypt('Other!88', extensions.gen_salt('bf',10)), now(), '{}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '', '', '', '', '');`,

  blk('wrong admin password: the password is NOT changed', `${STAFF} perform public.admin_set_user_pin(v_admin,'wrong',v_target,'New!9999'); reset role; insert into res values ('wrong admin password: the password is NOT changed', ${pinIs('Old!1234')}, 'still the old password');`),
  blk('a wrong admin password is counted', `select count(*) into v_n from public.pin_attempts where user_id = v_admin; insert into res values ('a wrong admin password is counted', v_n = 1, v_n::text || ' counted');`),
  blk('the admin\'s own password: the password IS changed (Team screen keeps working)', `${clear} ${STAFF} perform public.admin_set_user_pin(v_admin,'Right!123',v_target,'New!9999'); reset role; insert into res values ('the admin''s own password: the password IS changed (Team screen keeps working)', ${pinIs('New!9999')}, 'changed');`),
  blk('this computer\'s sign-in password also works (the Team screen accepts it too)', `${STAFF} perform public.admin_set_user_pin(v_admin,'Station!77',v_target,'Third!999'); reset role; insert into res values ('this computer''s sign-in password also works (the Team screen accepts it too)', ${pinIs('Third!999')}, 'changed');`),
  blk('another computer\'s password does not work', `${STAFF} perform public.admin_set_user_pin(v_admin,'Other!88',v_target,'Fourth!99'); reset role; insert into res values ('another computer''s password does not work', ${pinIs('Third!999')}, 'unchanged');`),
  blk('an empty password does not work', `${clear} ${STAFF} perform public.admin_set_user_pin(v_admin,'',v_target,'Fifth!999'); reset role; insert into res values ('an empty password does not work', ${pinIs('Third!999')}, 'unchanged');`),
  blk('admin_upsert_user with a wrong password changes nobody\'s role', `${clear} ${STAFF} perform public.admin_upsert_user(v_admin,'wrong',v_target,'zz-pw-target','admin',true,false,false,false,false,false); reset role;
     insert into res values ('admin_upsert_user with a wrong password changes nobody''s role', (select role from public.users where user_id=v_target) = 'tech', (select role from public.users where user_id=v_target));`),
  blk('admin_upsert_user with a wrong password creates nobody', `${STAFF} select public.admin_upsert_user(v_admin,'wrong',null,'zz-pw-new','tech',true,false,false,false,false,false) into v_u; reset role;
     insert into res values ('admin_upsert_user with a wrong password creates nobody', v_u is null and not exists (select 1 from public.users where name='zz-pw-new'), coalesce(v_u::text,'null'));`),
  blk('admin_upsert_user with the right password still saves', `${clear} ${STAFF} perform public.admin_upsert_user(v_admin,'Right!123',v_target,'zz-pw-target','billing',true,false,true,false,false,false); reset role;
     insert into res values ('admin_upsert_user with the right password still saves', (select role='billing' and can_final_qc from public.users where user_id=v_target), 'saved');`),
  blk('admin_upsert_user with the right password still adds a person', `${STAFF} select public.admin_upsert_user(v_admin,'Right!123',null,'zz-pw-new','tech',true,false,false,false,false,false) into v_u; reset role;
     insert into res values ('admin_upsert_user with the right password still adds a person', v_u is not null and exists (select 1 from public.users where user_id=v_u), 'added');`),
  expectErr('a technician\'s id cannot be used as the admin, even with the right password', STAFF, `perform public.admin_set_user_pin(v_tech,'Tech!1234',v_target,'Hacked!99')`, 'Not authorized'),
  blk('after 10 wrong tries even the right password is refused for a while', `${clear} ${STAFF} for i in 1..10 loop perform public.admin_set_user_pin(v_admin,'wrong'||i,v_target,'Locked!99'); end loop;
     begin perform public.admin_set_user_pin(v_admin,'Right!123',v_target,'Locked!99'); reset role; insert into res values ('after 10 wrong tries even the right password is refused for a while', false, 'was allowed');
     exception when others then reset role; insert into res values ('after 10 wrong tries even the right password is refused for a while', sqlerrm ~* 'Too many' and ${pinIs('Third!999')}, left(sqlerrm,80)); end;`),
  blk('the lock also covers the name-picker check for that admin (shared count)', `${STAFF} v_b := public.check_tech_pin(v_admin,'Right!123'); reset role; insert into res values ('the lock also covers the name-picker check for that admin (shared count)', v_b = false, v_b::text);`),
  blk('after the wait the right password works again', `${clear} ${STAFF} perform public.admin_set_user_pin(v_admin,'Right!123',v_target,'Again!999'); reset role; insert into res values ('after the wait the right password works again', ${pinIs('Again!999')}, 'changed');`),
  expectErr('an outsider cannot reset a password', OUTSIDER, `perform public.admin_set_user_pin(v_admin,'Right!123',v_target,'Hacked!99')`, 'Not authorized'),
  expectErr('a signed-out caller cannot reset a password', ANON, `perform public.admin_set_user_pin(v_admin,'Right!123',v_target,'Hacked!99')`, 'permission denied'),
  blk('view-only account with a wrong password is not created', `${clear} ${STAFF} select public.admin_create_viewer(v_admin,'wrong','zz-viewer@example.com','ZZ Viewer','cs','Viewer!123') into v_u; reset role;
     insert into res values ('view-only account with a wrong password is not created', v_u is null and not exists (select 1 from auth.users where email='zz-viewer@example.com'), coalesce(v_u::text,'null'));`),
  blk('view-only account with the right password is created', `${clear} ${STAFF} select public.admin_create_viewer(v_admin,'Right!123','zz-viewer@example.com','ZZ Viewer','cs','Viewer!123') into v_u; reset role;
     insert into res values ('view-only account with the right password is created', v_u is not null and exists (select 1 from public.external_viewers where email='zz-viewer@example.com'), 'created');`),
  blk('view-only password with a wrong admin password is not changed', `${STAFF} perform public.admin_set_viewer_password(v_admin,'wrong','zz-viewer@example.com','Changed!123'); reset role;
     insert into res values ('view-only password with a wrong admin password is not changed', (select encrypted_password = extensions.crypt('Viewer!123', encrypted_password) from auth.users where email='zz-viewer@example.com'), 'unchanged');`),
  blk('view-only account with a wrong admin password is not switched off', `${clear} ${STAFF} perform public.admin_set_viewer_active(v_admin,'wrong','zz-viewer@example.com',false); reset role;
     insert into res values ('view-only account with a wrong admin password is not switched off', (select active from public.external_viewers where email='zz-viewer@example.com'), 'still on');`),
  blk('view-only account with the right password is switched off', `${clear} ${STAFF} perform public.admin_set_viewer_active(v_admin,'Right!123','zz-viewer@example.com',false); reset role;
     insert into res values ('view-only account with the right password is switched off', not (select active from public.external_viewers where email='zz-viewer@example.com'), 'off');`),
  expectErr('the old check cannot be called directly any more (it allowed unlimited guessing)', STAFF, `perform public._viewer_admin_check(v_admin,'Right!123')`, 'permission denied'),
  expectErr('the new check cannot be called directly either', STAFF, `perform public._admin_password_ok(v_admin,'Right!123')`, 'permission denied'),
  blk('the developer address is untouched', `select pg_get_functiondef('public.is_softwavetrt_user()'::regprocedure) ~ 'olujimitoben05@gmail.com' into v_b; insert into res values ('the developer address is untouched', v_b, v_b::text);`),
  blk('the name-picker password check still works for staff', `${STAFF} v_b := public.check_tech_pin(v_tech,'Tech!1234'); reset role; insert into res values ('the name-picker password check still works for staff', v_b, v_b::text);`),
  blk('the signed-out role cannot write to the red-highlight table', `select has_table_privilege('anon','public.row_highlights','insert') or has_table_privilege('anon','public.row_highlights','delete') into v_b; insert into res values ('the signed-out role cannot write to the red-highlight table', not v_b, v_b::text);`),
  `select name, ok, detail from res order by ok, name;`
];
(async () => {
  const sql = 'begin;\n' + (after ? '' : mig + '\n') + test.join('\n') + '\nrollback;';
  const r = await q(sql);
  if (!Array.isArray(r)) { console.log('ERR', JSON.stringify(r).slice(0, 800)); process.exit(1); }
  let fails = 0; r.forEach(x => { console.log((x.ok ? 'PASS  ' : 'FAIL  ') + x.name + '  [' + x.detail + ']'); if (!x.ok) fails++; });
  console.log(fails ? fails + ' FAILED' : 'ALL PASS (' + r.length + ' checks). The transaction was rolled back: nothing was changed.');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

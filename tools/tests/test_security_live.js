// Security rules on the LIVE database (read-only). Part of the release gate since the 2026-12-28 security review.
// It fails, and so stops a release, if any of these comes back:
//  1. a table in the app's schema with row-level security switched off (the 12/15 safety copy was open to the internet this way);
//  2. the signed-out role (anon) allowed to write to any table;
//  3. the database default giving anon rights on tables created later (the cause of 1);
//  4. an admin function that does not check the admin's password (migration 103), or the old unlimited-guessing check callable directly;
//  5. password hashes readable by an app login.
// node tools/tests/test_security_live.js [ignored-file-arg]
const env = require('../lib/env');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
const ADMIN_FUNCS = ['admin_set_user_pin', 'admin_upsert_user', 'admin_create_viewer', 'admin_set_viewer_active', 'admin_set_viewer_password'];
(async () => {
  const r = await q(`select json_build_object(
    'rls_off', (select coalesce(json_agg(c.relname), '[]') from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p') and not c.relrowsecurity),
    'anon_write', (select coalesce(json_agg(c.relname), '[]') from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p')
                   and (has_table_privilege('anon', c.oid, 'insert') or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete'))),
    'default_anon', (select coalesce(json_agg(d.defaclobjtype::text), '[]') from pg_default_acl d join pg_namespace n on n.oid=d.defaclnamespace
                     where n.nspname='public' and pg_get_userbyid(d.defaclrole)='postgres' and d.defaclobjtype in ('r','S') and d.defaclacl::text ~ '(^|[{,])anon='),
    'no_pw_check', (select coalesce(json_agg(p.proname), '[]') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
                    and p.proname in (${ADMIN_FUNCS.map(f => `'${f}'`).join(',')}) and p.prosrc !~ '_admin_password_ok\\(p_admin_id, p_admin_pin\\)'),
    'admin_funcs_found', (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in (${ADMIN_FUNCS.map(f => `'${f}'`).join(',')})),
    'old_check_callable', (select coalesce(bool_or(has_function_privilege('authenticated', p.oid, 'execute')), false) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='_viewer_admin_check'),
    'pin_readable', has_column_privilege('authenticated','public.users','pin','select') or has_column_privilege('anon','public.users','pin','select')
  ) j`);
  if (!Array.isArray(r)) { console.log('ERR', JSON.stringify(r).slice(0, 400)); process.exit(1); }
  const j = r[0].j; const fails = [];
  if (j.rls_off.length) fails.push('tables with row-level security OFF: ' + j.rls_off.join(', '));
  if (j.anon_write.length) fails.push('tables the signed-out role can write to: ' + j.anon_write.join(', '));
  if (j.default_anon.length) fails.push('new tables would start with signed-out rights (default privileges): ' + j.default_anon.join(', '));
  if (j.admin_funcs_found !== ADMIN_FUNCS.length) fails.push('expected ' + ADMIN_FUNCS.length + ' admin functions, found ' + j.admin_funcs_found);
  if (j.no_pw_check.length) fails.push('admin functions that do not check the admin password (migration 103 not applied?): ' + j.no_pw_check.join(', '));
  if (j.old_check_callable) fails.push('_viewer_admin_check can still be called directly (unlimited password guessing)');
  if (j.pin_readable) fails.push('password hashes are readable by an app login');
  if (fails.length) { fails.forEach(f => console.log('FAIL  ' + f)); console.log(fails.length + ' security rule(s) broken'); process.exit(1); }
  console.log('PASS  every table locked, no signed-out writes, new tables start closed, every admin function checks the password, hashes hidden');
  process.exit(0);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

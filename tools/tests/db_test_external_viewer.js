// Isaac 2026-10-27, migration 88. Real database, FAKE data only, cleans up after itself.
// Creates a fake admin (ZZ TEST ADMIN) and, through the real admin_create_viewer function, a fake viewer (zz.viewer.test@example.com), then signs in as that viewer
// over the real REST API and asserts: reads work, the users table / billing / viewer list are closed, writes are refused, a turned-off viewer cannot sign in.
const fs = require('fs'), path = require('path');
const env = require('../lib/env');
const html = fs.readFileSync(path.resolve(__dirname, '../../apps/techflow/src/index.html'), 'utf8');
const URL_ = /const SUPABASE_URL = '([^']*)'/.exec(html)[1], ANON = /const SUPABASE_ANON_KEY = '([^']*)'/.exec(html)[1];
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
async function q(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { return t; }
}
const EMAIL = 'zz.viewer.test@example.com', PW = 'zz-test-password-1';
async function signIn() { const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: PW }) }); return { status: r.status, body: await r.json() }; }
async function rest(tok, method, p, body) { const r = await fetch(URL_ + '/rest/v1/' + p, { method, headers: { apikey: ANON, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { status: r.status, body: j }; }
async function cleanup() {
  await q("delete from public.external_viewers where email='" + EMAIL + "'; delete from public.users where email='" + EMAIL + "' or name='ZZ TEST ADMIN'; delete from auth.identities where user_id in (select id from auth.users where email='" + EMAIL + "'); delete from auth.users where email='" + EMAIL + "'; delete from public.work_types where name='ZZ_viewer_write_test';");
}
(async () => {
  await cleanup();
  const adm = await q("insert into public.users (name, initials, role, active, pin) values ('ZZ TEST ADMIN','ZZ','admin',true, extensions.crypt('zz-admin-test', extensions.gen_salt('bf'))) returning user_id");
  const adminId = adm[0].user_id; console.log('fake admin', adminId);
  try {
    const claims = "select set_config('request.jwt.claims', '{\"email\":\"zz.staff@softwavetrt.com\"}', true); ";
    const bad = await q(claims + "select public.admin_create_viewer('" + adminId + "','WRONG','" + EMAIL + "','ZZ Test Viewer','tech','" + PW + "')");
    ok(/Not authorized/.test(JSON.stringify(bad)), 'a wrong admin password is refused: ' + JSON.stringify(bad).slice(0, 120));
    const mk = await q(claims + "select public.admin_create_viewer('" + adminId + "','zz-admin-test','" + EMAIL + "','ZZ Test Viewer','tech','" + PW + "') as id");
    ok(Array.isArray(mk) && mk.length && mk[mk.length - 1].id, 'admin_create_viewer works: ' + JSON.stringify(mk).slice(0, 160));
    const si = await signIn();
    ok(si.status === 200 && si.body.access_token, 'the viewer can sign in with email + password: ' + si.status + ' ' + (si.body.error_description || si.body.msg || ''));
    const tok = si.body.access_token;
    if (tok) {
      const sr = await rest(tok, 'GET', 'service_requests?select=request_id&limit=3'); ok(sr.status === 200 && Array.isArray(sr.body) && sr.body.length > 0, 'can read service requests: ' + sr.status + ' rows=' + (Array.isArray(sr.body) ? sr.body.length : sr.body));
      for (const t of ['recharge_generations', 'qc_events', 'audit_log', 'void_records']) { const x = await rest(tok, 'GET', t + '?select=*&limit=1'); ok(x.status === 200 && Array.isArray(x.body) && x.body.length > 0, 'can read ' + t + ': ' + x.status); }
      for (const t of ['users', 'billing_entries', 'accounting_activity', 'external_viewers']) { const x = await rest(tok, 'GET', t + '?select=*&limit=1'); ok(x.status === 200 && Array.isArray(x.body) && x.body.length === 0, 'cannot read ' + t + ' (empty answer): ' + x.status + ' rows=' + (Array.isArray(x.body) ? x.body.length : x.body)); }
      const vu = await rest(tok, 'POST', 'rpc/viewer_users', {}); const me = Array.isArray(vu.body) ? vu.body.find(x => x.is_me) : null;
      ok(me && me.name === 'ZZ Test Viewer' && me.view_only === true && !('pin' in me) && !('email' in me), 'viewer_users names this viewer, view_only, no pin/email: ' + JSON.stringify(me));
      const w1 = await rest(tok, 'POST', 'work_types', { name: 'ZZ_viewer_write_test' }); ok(w1.status >= 400, 'an insert is refused: ' + w1.status + ' ' + JSON.stringify(w1.body).slice(0, 90));
      const w2 = await rest(tok, 'POST', 'audit_log', { action: 'zz' }); ok(w2.status >= 400, 'an audit_log insert is refused: ' + w2.status);
      const w3 = await rest(tok, 'PATCH', 'service_requests?request_id=eq.ZZ-NONE', { notes: 'x' }); ok(!(Array.isArray(w3.body) && w3.body.length), 'an update changes nothing: ' + w3.status);
      const w4 = await rest(tok, 'POST', 'rpc/admin_create_viewer', { p_admin_id: adminId, p_admin_pin: 'zz-admin-test', p_email: 'zz.second@example.com', p_name: 'x', p_role: 'tech', p_password: 'zzzzzzzz1' }); ok(w4.status >= 400, 'a viewer cannot create another viewer, even knowing an admin password: ' + w4.status + ' ' + JSON.stringify(w4.body).slice(0, 90));
    }
    const off = await q(claims + "select public.admin_set_viewer_active('" + adminId + "','zz-admin-test','" + EMAIL + "', false)");
    const si2 = await signIn(); ok(si2.status >= 400, 'a turned-off viewer cannot sign in: ' + si2.status + ' ' + (si2.body.msg || si2.body.error_description || ''));
    await q(claims + "select public.admin_set_viewer_active('" + adminId + "','zz-admin-test','" + EMAIL + "', true)");
    const si3 = await signIn(); ok(si3.status === 200, 'turned back on, they can sign in again: ' + si3.status);
    await q(claims + "select public.admin_set_viewer_password('" + adminId + "','zz-admin-test','" + EMAIL + "','zz-test-password-2')");
    const si4 = await signIn(); ok(si4.status >= 400, 'the old password stops working after a password change: ' + si4.status);
  } finally {
    await cleanup();
    const left = await q("select (select count(*) from auth.users where email='" + EMAIL + "') a, (select count(*) from public.users where email='" + EMAIL + "' or name='ZZ TEST ADMIN') b, (select count(*) from public.external_viewers) c, (select count(*) from public.work_types where name='ZZ_viewer_write_test') d");
    console.log('after cleanup (all must be 0):', JSON.stringify(left));
  }
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(async e => { console.log('ERR', e.stack || e.message); try { await cleanup(); } catch (x) {} process.exit(1); });

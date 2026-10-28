// Isaac 2026-10-27: read-only accounts for outside people (migration 88).
// Rules asserted: (1) STAFF sign-in is unchanged: with or without the migration, no viewer is detected, the users table is read as before and the name picker is shown;
// (2) a VIEWER goes straight into the app as view-only, without reading the users table and without the picker;
// (3) the admin screen sends admin_create_viewer / password / on-off with the admin's own password and writes no table directly.
// Real page, server stubbed and recorded (nothing is written). Optional argv[2] = page to test.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1300, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(async () => {
    const out = {}; window.toast = () => {}; window.logAudit = async () => {};
    const STAFF = [{ user_id: 'u1', name: 'Isaac', initials: 'IS', role: 'admin', active: true, view_only: false, color_index: 0 }, { user_id: 'u2', name: 'Tech', initials: 'TE', role: 'tech', active: true, view_only: false, color_index: 1 }];
    const VIEW = [Object.assign({ is_me: false }, STAFF[0]), { user_id: 'v1', name: 'Auditor', initials: 'AU', role: 'admin', active: true, view_only: true, color_index: 2, is_me: true }];
    let calls = []; let rpcMode = 'empty';
    sb.auth.getSession = async () => ({ data: { session: { user: { email: 'x@example.com' } } } });
    sb.auth.signOut = async () => { calls.push('signOut'); };
    sb.rpc = async (name, args) => { calls.push('rpc:' + name); if (name === 'viewer_users') return rpcMode === 'error' ? { data: null, error: { message: 'function does not exist' } } : rpcMode === 'viewer' ? { data: VIEW, error: null } : { data: [], error: null }; return { data: null, error: null }; };
    sb.from = (t) => { calls.push('from:' + t); const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: t === 'users' ? STAFF : [], error: null }).then(res, rej); return () => ch; } }); return ch; };
    const run = async (mode) => { calls = []; rpcMode = mode; APP.data.users = []; APP.session = null; APP.viewerSelf = null; document.body.classList.remove('view-only-mode'); await loadUsersFromSupabase(); await showTechPin(); return { calls: calls.slice(), users: (APP.data.users || []).length, viewer: !!APP.viewerSelf, session: APP.session && APP.session.name, vo: document.body.classList.contains('view-only-mode'), picker: document.getElementById('lsTechView').style.display }; };
    out.staff = await run('empty'); out.staffOld = await run('error'); out.viewer = await run('viewer');
    out.noPinInUsers = !JSON.stringify(out.viewer).includes('"pin"');
    // admin screen
    APP.session = { user_id: 'u1', name: 'Isaac', initials: 'IS', role: 'admin', colorIdx: 0 }; calls = []; const rpcs = [];
    sb.rpc = async (name, args) => { rpcs.push({ name, args }); return { data: null, error: null }; };
    let pinAsked = 0; window.confirmAdminPin = async () => { pinAsked++; return 'adminpw'; };
    await openViewersModal();
    out.modalShown = document.getElementById('viewersModal').classList.contains('show');
    document.getElementById('vwName').value = 'Pat Auditor'; document.getElementById('vwEmail').value = 'pat@example.com'; document.getElementById('vwRole').value = 'tech'; document.getElementById('vwPw').value = 'short';
    await viewerCreate(); out.shortBlocked = rpcs.length === 0 && /8 or more/.test(document.getElementById('vwStatus').textContent);
    document.getElementById('vwPw').value = 'longenough1'; await viewerCreate();
    await viewerResetPassword('pat@example.com'); document.getElementById('vwPw').value = 'newpassword2'; await viewerResetPassword('pat@example.com');
    await viewerToggle('pat@example.com', false);
    out.rpcs = rpcs; out.pinAsked = pinAsked; out.writes = calls.filter(c => /^(insert|update|delete)/.test(c));
    return out;
  });
  await b.close();
  for (const [k, v] of [['staff', r.staff], ['staff before the migration', r.staffOld]]) {
    ok(!v.viewer && v.calls.includes('from:users') && v.users === 2 && v.picker === 'block' && !v.session && !v.vo, k + ' sign-in is unchanged (users read as before, name picker shown, no session started): ' + JSON.stringify(v));
  }
  ok(r.viewer.viewer && !r.viewer.calls.includes('from:users') && r.viewer.session === 'Auditor' && r.viewer.vo && r.viewer.users === 2, 'a viewer goes straight in as view-only, without reading the users table: ' + JSON.stringify(r.viewer));
  ok(r.noPinInUsers, 'nothing resembling a password hash reaches the viewer');
  ok(r.modalShown, 'the View-only access screen opens');
  ok(r.shortBlocked, 'a short password is refused before anything is sent');
  const names = r.rpcs.map(x => x.name).filter(n => n !== 'viewer_users');
  ok(JSON.stringify(names) === JSON.stringify(['admin_create_viewer', 'admin_set_viewer_password', 'admin_set_viewer_active']), 'the right three calls, in order: ' + names.join(', '));
  const c = r.rpcs.find(x => x.name === 'admin_create_viewer');
  ok(c && c.args.p_admin_id === 'u1' && c.args.p_admin_pin === 'adminpw' && c.args.p_email === 'pat@example.com' && c.args.p_role === 'tech' && c.args.p_password === 'longenough1', 'create sends the admin, the admin password, email, role and the password set: ' + JSON.stringify(c && c.args));
  ok(r.pinAsked === 3 && r.rpcs.filter(x => x.name !== 'viewer_users').every(x => x.args.p_admin_pin === 'adminpw'), 'every action asked for the admin password (' + r.pinAsked + ')');
  ok(r.writes.length === 0, 'no table is written to directly from the browser');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

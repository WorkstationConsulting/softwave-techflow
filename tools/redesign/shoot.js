// Screenshots of the main screens, real production data, writes blocked (read-only). Usage: node tools/redesign/shoot.js <outDir> [theme: light|dark|gray] [file]
const fs = require('fs'), path = require('path');
const env = require('../lib/env'); const { chromium } = env.playwright;
const out = path.resolve(process.argv[2] || 'shots'); const theme = process.argv[3] || 'light';
const file = process.argv[4] ? path.resolve(process.argv[4]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
const VIEWS = ['live', 'mywork', 'admin', 'billing', 'history', 'kpidash', 'users'];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const service = await q("select * from service_requests where checked_in_at > now() - interval '60 days' order by checked_in_at desc limit 1500");
  const apps = await q("select * from applicators limit 2000"); const customers = await q("select * from customers limit 300");
  const billing = await q("select * from billing_entries order by billing_created_at desc limit 800");
  const b = await chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1500, height: 950 } });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  await pg.evaluate(({ users, service, apps, customers, billing, theme }) => {
    window.toast = () => {};
    const me = users.find(u => u.name === 'Isaac');
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: me.color_index || 0 };
    APP.data.users = users; APP.data.applicators = apps; APP.data.customers = customers;
    const billBy = {}; billing.forEach(x => billBy[x.request_id] = x);
    APP.data.service = service.map(r => mapServiceRow(r, {}));
    ['refreshServiceData', 'refreshAll', 'loadUsersFromSupabase', 'refreshRechargeGenerations'].forEach(n => { if (typeof window[n] === 'function') window[n] = async () => {}; });
    const chain = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [], error: null }).then(res, rej); return () => chain; } });
    sb.from = () => chain; sb.rpc = async () => ({ data: null, error: null }); window.api = async () => [];
    document.getElementById('app').style.display = 'flex'; const ls = document.getElementById('loginScreen'); if (ls) ls.style.display = 'none';
    if (theme !== 'light') document.documentElement.setAttribute('data-theme', theme);
  }, { users, service, apps, customers, billing, theme });
  for (const v of VIEWS) {
    try { await pg.evaluate((v) => { goTo(v); }, v); await pg.waitForTimeout(600); await pg.screenshot({ path: path.join(out, theme + '_' + v + '.png') }); console.log('shot', v); } catch (e) { console.log('skip', v, e.message.slice(0, 80)); }
  }
  await b.close();
})();

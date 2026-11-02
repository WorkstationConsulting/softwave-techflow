// CPU profile of drawing one screen on real rows: which functions burn the time. Read-only.
// Usage: node tools/audit/profile_screen.js <screen-id> [path-to-index.html]     e.g. live | techkpi | history | mywork | admin
const path = require('path');
const env = require('../lib/env');
const id = process.argv[2] || 'live';
const file = process.argv[3] ? path.resolve(process.argv[3]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
(async () => {
  const users = await q('select user_id, name, initials, role from users');
  const raw = await q("select * from service_requests where coalesce(voided,false)=false order by checked_in_at desc limit 3000");
  const bill = await q('select * from billing_entries where coalesce(voided,false)=false order by billing_created_at desc limit 3000');
  const apps = await q('select * from applicators limit 3000');
  const qc = await q('select * from qc_events order by 1 desc limit 3000').catch(() => []);
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1400, height: 900 } });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  await pg.evaluate(({ users, raw, bill, apps }) => {
    window.toast = () => {};
    const admin = users.find(u => u.role === 'admin') || users[0];
    APP.data.users = users; APP.data.applicators = apps; APP.data.customers = []; APP.cartsReady = true;
    APP.session = { user_id: admin.user_id, name: admin.name, initials: admin.initials, role: 'admin', colorIdx: 0 };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    const trk = Object.fromEntries(bill.map(x => [x.request_id, x.tracking_number]));
    APP.data.service = raw.map(x => { const m = mapServiceRow(x, {}); m.tracking = trk[x.request_id] || ''; return m; });
    const empty = () => { const c = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res) => res({ data: [], error: null, count: 0 }); return c; }, apply() { return c; } }); return c; };
    sb.from = () => empty(); sb.rpc = () => empty(); window.refreshOperationalData = async () => {};
  }, { users, raw, bill, apps });
  const cdp = await pg.context().newCDPSession(pg);
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  await pg.evaluate((id) => goTo(id), id); // warm
  await cdp.send('Profiler.start');
  const ms = await pg.evaluate(async (id) => { const t = performance.now(); await goTo(id); return Math.round(performance.now() - t); }, id);
  const { profile } = await cdp.send('Profiler.stop');
  await b.close();
  const self = new Map(); const byId = new Map(profile.nodes.map(n => [n.id, n]));
  const dt = profile.timeDeltas; profile.samples.forEach((nid, i) => { const n = byId.get(nid); const key = n.callFrame.functionName + ' (' + (n.callFrame.url ? 'page' : 'native') + ':' + n.callFrame.lineNumber + ')'; self.set(key, (self.get(key) || 0) + (dt[i] || 0)); });
  const total = [...self.values()].reduce((a, b) => a + b, 0);
  console.log('screen', id, ':', ms, 'ms to draw once.  self time by function (top 14):');
  [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).forEach(([k, v]) => console.log(String(Math.round(v / 1000)).padStart(6) + ' ms  ' + String(Math.round(100 * v / total)).padStart(3) + '%  ' + (k || '(anonymous)')));
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });

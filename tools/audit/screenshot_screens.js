// Screenshots of real screens on real rows (read-only, network stubbed). Usage: node tools/audit/screenshot_screens.js <outdir> [screen ids...] [--file=path-to-index.html]
const path = require('path'), fs = require('fs');
const env = require('../lib/env');
const args = process.argv.slice(2); const fileArg = args.find(a => a.startsWith('--file=')); const rest = args.filter(a => !a.startsWith('--file='));
const outDir = path.resolve(rest[0] || '.'); const ids = rest.slice(1).length ? rest.slice(1) : ['live', 'mywork'];
const file = fileArg ? path.resolve(fileArg.slice(7)) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
fs.mkdirSync(outDir, { recursive: true });
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
(async () => {
  const users = await q('select user_id, name, initials, role, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only, active from users');
  const raw = await q("select * from service_requests where coalesce(voided,false)=false order by checked_in_at desc limit 3000");
  const bill = await q('select * from billing_entries where coalesce(voided,false)=false order by billing_created_at desc limit 3000');
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1440, height: 900 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  await pg.evaluate(({ users, raw, bill }) => {
    window.toast = () => {};
    const admin = users.find(u => u.role === 'admin') || users[0];
    APP.data.users = users; APP.data.applicators = []; APP.data.customers = []; APP.cartsReady = true;
    APP.session = { user_id: admin.user_id, name: admin.name, initials: admin.initials, role: 'admin', colorIdx: 0 };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    const trk = Object.fromEntries(bill.map(x => [x.request_id, x.tracking_number]));
    APP.data.service = raw.map(x => { const m = mapServiceRow(x, {}); m.tracking = trk[x.request_id] || ''; return m; });
    const empty = () => { const c = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res) => res({ data: [], error: null, count: 0 }); return c; }, apply() { return c; } }); return c; };
    sb.from = () => empty(); sb.rpc = () => empty(); window.refreshOperationalData = async () => {};
  }, { users, raw, bill });
  for (const id of ids) { await pg.evaluate((id) => goTo(id), id); await pg.waitForTimeout(500); await pg.screenshot({ path: path.join(outDir, id + '.png') }); console.log('saved', id + '.png'); }
  await b.close(); if (errs.length) console.log('page errors:', errs.slice(0, 3).join(' | '));
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });

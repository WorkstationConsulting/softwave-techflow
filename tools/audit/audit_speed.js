// How long each screen takes to DRAW (main-thread time), on real rows, in a real headless browser. The network is stubbed (instant), so this is only the page's own work:
// every nav click draws the screen from the cache, then draws it AGAIN after the refresh, so the cost below is paid twice per click.
// Usage: node tools/audit/audit_speed.js [path-to-index.html]   (read-only; writes nothing)
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
(async () => {
  const users = await q('select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users');
  const raw = await q("select * from service_requests where coalesce(voided,false)=false order by checked_in_at desc limit 3000");
  const bill = await q('select * from billing_entries where coalesce(voided,false)=false order by billing_created_at desc limit 3000');
  const apps = await q('select * from applicators limit 3000');
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1400, height: 900 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const res = await pg.evaluate(async ({ users, raw, bill, apps }) => {
    window.toast = () => {};
    const admin = users.find(u => u.role === 'admin') || users[0];
    APP.data.users = JSON.parse(JSON.stringify(users)); APP.data.applicators = apps; APP.data.customers = []; APP.cartsReady = true;
    APP.session = { user_id: admin.user_id, name: admin.name, initials: admin.initials, role: 'admin', colorIdx: 0 };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    const trk = Object.fromEntries(bill.map(x => [x.request_id, x.tracking_number]));
    APP.data.service = raw.map(x => { const m = mapServiceRow(x, {}); m.tracking = trk[x.request_id] || ''; return m; });
    // every server call answers at once with nothing: we are timing the page, not the network
    const empty = () => { const c = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res) => res({ data: [], error: null, count: 0 }); return c; }, apply() { return c; } }); return c; };
    sb.from = () => empty(); sb.rpc = () => empty();
    window.refreshOperationalData = async () => {};
    const out = [];
    for (const id of ['live', 'mywork', 'admin', 'history', 'billing', 'users', 'audit', 'tickets', 'cs', 'voids', 'kpidash', 'kpihistory', 'techkpi', 'scanship', 'seriallookup']) {
      const t0 = performance.now(); let err = '';
      try { await goTo(id); } catch (e) { err = String(e.message).slice(0, 60); }
      const first = performance.now() - t0;
      const t1 = performance.now(); try { await goTo(id); } catch (e) {}
      const again = performance.now() - t1;
      out.push({ id, first: Math.round(first), again: Math.round(again), nodes: document.querySelectorAll('#view-' + id + ' *').length, err });
    }
    return { out, rows: APP.data.service.length };
  }, { users, raw, bill, apps });
  await b.close();
  console.log('real rows loaded:', res.rows, ' (times in ms; each click pays roughly 2x because the screen is drawn from cache, then redrawn after the refresh)');
  res.out.sort((a, b) => b.again - a.again).forEach(r => console.log(String(r.id).padEnd(13), String(r.again).padStart(5) + ' ms draw  ', String(r.nodes).padStart(6) + ' elements', r.err ? '  ERR ' + r.err : ''));
  if (errs.length) console.log('page errors:', errs.slice(0, 3).join(' | '));
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });

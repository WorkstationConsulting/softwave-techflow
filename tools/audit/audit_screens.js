// Open every screen in a real browser with REAL production data (read-only, writes blocked) as an admin, a technician and a Final QC person, and record every crash, unhandled error and "Something went wrong" toast.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => { for (let i = 0; i < 3; i++) { const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) }); const x = await r.text(); try { return JSON.parse(x); } catch (e) { await new Promise(r => setTimeout(r, 3000)); } } throw new Error('api'); };
const VIEWS = ['live', 'mywork', 'admin', 'kpihistory', 'kpidash', 'history', 'billing', 'recharge', 'repair', 'audit', 'tickets', 'cs', 'scanship', 'techkpi', 'replacements', 'seriallookup', 'voids', 'users'];
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const service = await q("select * from service_requests where checked_in_at > now() - interval '120 days' order by checked_in_at desc limit 2500");
  const apps = await q("select * from applicators limit 3000");
  const customers = await q("select * from customers limit 500");
  const billing = await q("select * from billing_entries order by billing_created_at desc limit 1200");
  console.log('real data loaded: users', users.length, '| jobs', service.length, '| applicators', apps.length, '| billing lines', billing.length);
  const b = await chromium.launch({ executablePath: EXE });
  const report = {};
  for (const who of [['Isaac', 'admin'], ['John', 'tech'], ['Leithan', 'billing'], ['Taylor', 'admin'], ['Kevin', 'cs']]) {
    const pg = await b.newPage({ viewport: { width: 1500, height: 950 } });
    const errs = []; pg.on('pageerror', e => errs.push('PAGEERROR ' + e.message)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|favicon|ERR_FILE|supabase|WebSocket|sentry/i.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 200)); });
    await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
    await pg.evaluate(({ users, service, apps, customers, billing, who }) => {
      window.__toasts = []; window.toast = (m) => { window.__toasts.push(String(m)); };
      const me = users.find(u => u.name === who[0]);
      APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: me.color_index || 0 };
      APP.data.users = users.map(u => Object.assign({}, u)); APP.data.applicators = apps; APP.data.customers = customers;
      const billBy = {}; billing.forEach(x => billBy[x.request_id] = x);
      APP.data.service = service.map(r => { const row = mapServiceRow(r, {}); const bl = billBy[r.request_id]; if (bl) { row.tracking = bl.tracking_number || ''; row.shipped_date = bl.sent_out_at ? nyDateFromTs(bl.sent_out_at) : ''; row.sent_out_at_raw = bl.sent_out_at || ''; row.confirmed_shipped_at = bl.confirmed_shipped_at || ''; row.db_billing_status = bl.billing_status || ''; row.final_qc_status = bl.final_qc_status || ''; row.billing_type = bl.billing_type || ''; row.billed_date = bl.billing_created_at ? nyDateFromTs(bl.billing_created_at) : ''; row.bill_clinic = bl.clinic_name || ''; } return row; });
      // no network writes or refreshes can clobber the real data we loaded or change anything
      const noop = async () => ({ data: [], error: null });
      ['refreshServiceData', 'refreshAll', 'loadUsersFromSupabase', 'refreshRechargeGenerations'].forEach(n => { if (typeof window[n] === 'function') window[n] = async () => {}; });
      sb.from = () => { const chain = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [], error: null }).then(res, rej); if (k === 'single' || k === 'maybeSingle') return () => Promise.resolve({ data: null, error: null }); return () => chain; } }); return chain; };
      sb.rpc = async () => ({ data: null, error: null });
      window.api = async () => [];
      const app = document.getElementById('app'); if (app) app.style.display = 'flex'; const ls = document.getElementById('loginScreen'); if (ls) ls.style.display = 'none';
    }, { users, service, apps, customers, billing, who });
    const rows = [];
    for (const v of VIEWS) {
      const before = errs.length;
      const res = await pg.evaluate(async (v) => {
        window.__toasts = []; let thrown = null;
        try { goTo(v); } catch (e) { thrown = e.message; }
        await new Promise(r => setTimeout(r, 450));
        const el = document.getElementById('view-' + v);
        return { thrown, shown: !!el && getComputedStyle(el).display !== 'none', textLen: el ? el.innerText.length : 0, toasts: window.__toasts.slice() };
      }, v);
      rows.push({ v, thrown: res.thrown, shown: res.shown, textLen: res.textLen, toasts: res.toasts, errs: errs.slice(before) });
    }
    report[who[0] + ' (' + who[1] + ')'] = rows; await pg.close();
  }
  await b.close();
  let problems = 0;
  for (const [who, rows] of Object.entries(report)) {
    console.log('\n== ' + who);
    rows.forEach(r => { const bad = r.thrown || r.errs.length || r.toasts.some(x => /went wrong/i.test(x)); if (bad) problems++; console.log('  ' + (bad ? 'PROBLEM ' : 'ok      ') + r.v.padEnd(14) + (r.shown ? 'shown' : 'not shown').padEnd(10) + (r.thrown ? ' THREW: ' + r.thrown : '') + (r.errs.length ? ' ERRORS: ' + [...new Set(r.errs)].join(' | ').slice(0, 260) : '') + (r.toasts.length ? ' TOASTS: ' + r.toasts.join(' | ').slice(0, 160) : '')); });
  }
  console.log('\nscreen/role combinations with a problem:', problems, 'of', VIEWS.length * Object.keys(report).length);
  fs.writeFileSync(path.join(__dirname, 'screens_report.json'), JSON.stringify(report, null, 1));
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

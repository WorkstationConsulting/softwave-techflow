// Click EVERY inline button/link handler in the app (all screens, all modals, all drawers) with real production data and every write blocked, and record each one that throws.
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
  const apps = await q("select * from applicators limit 3000"); const customers = await q("select * from customers limit 500"); const billing = await q("select * from billing_entries order by billing_created_at desc limit 1200");
  const b = await chromium.launch({ executablePath: EXE });
  const all = {};
  for (const who of [['Isaac', 'admin'], ['John', 'tech']]) {
    const pg = await b.newPage({ viewport: { width: 1500, height: 950 } });
    const errs = []; pg.on('pageerror', e => errs.push(e.message));
    const setup = async () => { await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
    await pg.evaluate(({ users, service, apps, customers, billing, who }) => {
      window.__toasts = []; window.toast = (m) => { window.__toasts.push(String(m)); };
      window.confirm = () => true; window.prompt = () => 'x'; window.alert = () => {}; window.open = () => null;
      const me = users.find(u => u.name === who[0]);
      APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: me.color_index || 0 };
      APP.data.users = users.map(u => Object.assign({}, u)); APP.data.applicators = apps; APP.data.customers = customers;
      const billBy = {}; billing.forEach(x => billBy[x.request_id] = x);
      APP.data.service = service.map(r => { const row = mapServiceRow(r, {}); const bl = billBy[r.request_id]; if (bl) { row.tracking = bl.tracking_number || ''; row.shipped_date = bl.sent_out_at ? nyDateFromTs(bl.sent_out_at) : ''; row.sent_out_at_raw = bl.sent_out_at || ''; row.confirmed_shipped_at = bl.confirmed_shipped_at || ''; row.db_billing_status = bl.billing_status || ''; row.billed_date = bl.billing_created_at ? nyDateFromTs(bl.billing_created_at) : ''; } return row; });
      ['refreshServiceData', 'refreshAll', 'loadUsersFromSupabase', 'refreshRechargeGenerations'].forEach(n => { if (typeof window[n] === 'function') window[n] = async () => {}; });
      sb.from = () => { const chain = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [], error: null }).then(res, rej); if (k === 'single' || k === 'maybeSingle') return () => Promise.resolve({ data: null, error: null }); return () => chain; } }); return chain; };
      sb.rpc = async () => ({ data: null, error: null }); window.api = async () => [];
      sb.auth.signOut = async () => ({ error: null }); sb.auth.signInWithOAuth = async () => ({ error: null }); sb.auth.signInWithOtp = async () => ({ error: null }); sb.auth.resetPasswordForEmail = async () => ({ error: null }); sb.auth.updateUser = async () => ({ error: null }); sb.auth.signInWithPassword = async () => ({ error: null });
      const app = document.getElementById('app'); if (app) app.style.display = 'flex'; const ls = document.getElementById('loginScreen'); if (ls) ls.style.display = 'none';
    }, { users, service, apps, customers, billing, who }); };
    await setup();
    let armed = false; const blocked = []; await pg.route('**/*', (route) => { const rq = route.request(); if (armed && rq.isNavigationRequest()) { blocked.push(rq.url().slice(0, 60)); return route.abort(); } return route.continue(); });
    const seen = new Set(), failures = [], stats = { clicked: 0 }, reloaders = [];
    const SKIP = /reload|hardRefreshPage|signOut|logout|location\.|history\.back|window\.close|navigator\.|\.submit\(\)|startSession|deleteAccount/i;
    for (const v of VIEWS) {
      await pg.evaluate(async (v) => { try { goTo(v); } catch (e) {} await new Promise(r => setTimeout(r, 350)); }, v).catch(async () => { await setup(); });
      const handlers = await pg.evaluate(() => [...document.querySelectorAll('[onclick]')].filter(el => !el.closest('#loginScreen')).map((el, i) => ({ i, h: el.getAttribute('onclick'), txt: (el.textContent || el.title || '').trim().slice(0, 30) })));
      for (const hnd of handlers) {
        const key = hnd.h; if (seen.has(key) || SKIP.test(key)) continue; seen.add(key);
        const before = errs.length;
        let res; try { res = await pg.evaluate(async (key) => {
          window.__toasts = []; const el = [...document.querySelectorAll('[onclick]')].filter(e => !e.closest('#loginScreen')).find(e => e.getAttribute('onclick') === key); if (!el) return { gone: true };
          let thrown = null; const onErr = (e) => { thrown = thrown || (e.error && e.error.message) || e.message; }; const onRej = (e) => { thrown = thrown || 'rejection: ' + ((e.reason && e.reason.message) || e.reason); };
          window.addEventListener('error', onErr); window.addEventListener('unhandledrejection', onRej);
          try { el.click(); } catch (e) { thrown = e.message; }
          await new Promise(r => setTimeout(r, 60));
          window.removeEventListener('error', onErr); window.removeEventListener('unhandledrejection', onRej);
          // close anything the click opened so the next one starts clean
          document.querySelectorAll('.modal-bg.show, .modal-bg.open').forEach(m => m.classList.remove('show', 'open')); document.body.style.overflow = '';
          return { thrown, toasts: window.__toasts.slice() };
        }, key); } catch (e) { reloaders.push({ view: v, handler: key.slice(0, 110), label: hnd.txt }); await setup(); await pg.evaluate(async (v) => { try { goTo(v); } catch (e) {} await new Promise(r => setTimeout(r, 300)); }, v).catch(() => {}); continue; }
        if (res.gone) continue; stats.clicked++;
        const msg = res.thrown || (res.toasts || []).find(x => /went wrong/i.test(x));
        if (msg || errs.length > before) failures.push({ view: v, handler: key.slice(0, 120), label: hnd.txt, error: msg || errs.slice(before).join(' | ') });
      }
    }
    all[who[0]] = { clicked: stats.clicked, failures, blocked: reloaders.length, reloaders }; await pg.close();
  }
  await b.close();
  for (const [who, r] of Object.entries(all)) { console.log('\n== ' + who + ': clicked ' + r.clicked + ' different buttons/links, ' + r.failures.length + ' threw an error'); r.reloaders.forEach(x => console.log('  (reloads the page, not a crash) [' + x.view + '] "' + x.label + '" ' + x.handler)); r.failures.forEach(f => console.log('  [' + f.view + '] "' + f.label + '"  ' + f.handler + '\n      -> ' + String(f.error).slice(0, 200))); }
  fs.writeFileSync(path.join(__dirname, 'clicks_report.json'), JSON.stringify(all, null, 1));
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

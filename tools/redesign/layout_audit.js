// Layout audit: opens every screen with real production data (writes blocked) and MEASURES what looks off:
// page/element overflow, clipped button text, overlapping controls, uneven button heights in one row, tiny click targets.
// Usage: node tools/redesign/layout_audit.js [width=1500] [file]
const path = require('path'); const env = require('../lib/env'); const { chromium } = env.playwright;
const W = Number(process.argv[2] || 1500); const file = process.argv[3] ? path.resolve(process.argv[3]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
const VIEWS = ['live', 'mywork', 'admin', 'kpihistory', 'kpidash', 'history', 'billing', 'recharge', 'repair', 'audit', 'tickets', 'cs', 'scanship', 'techkpi', 'replacements', 'seriallookup', 'voids', 'users'];
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const service = await q("select * from service_requests where checked_in_at > now() - interval '60 days' order by checked_in_at desc limit 1500");
  const apps = await q("select * from applicators limit 2000"); const customers = await q("select * from customers limit 300");
  const b = await chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: W, height: 950 } });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  await pg.evaluate(({ users, service, apps, customers }) => {
    window.toast = () => {}; const me = users.find(u => u.name === 'Isaac');
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: me.color_index || 0 };
    APP.data.users = users; APP.data.applicators = apps; APP.data.customers = customers; APP.data.service = service.map(r => mapServiceRow(r, {}));
    ['refreshServiceData', 'refreshAll', 'loadUsersFromSupabase', 'refreshRechargeGenerations'].forEach(n => { if (typeof window[n] === 'function') window[n] = async () => {}; });
    const chain = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: [], error: null }).then(res, rej); return () => chain; } });
    sb.from = () => chain; sb.rpc = async () => ({ data: null, error: null }); window.api = async () => [];
    document.getElementById('app').style.display = 'flex'; const ls = document.getElementById('loginScreen'); if (ls) ls.style.display = 'none';
  }, { users, service, apps, customers });
  const all = {};
  for (const v of VIEWS) {
    await pg.evaluate((v) => { try { goTo(v); } catch (e) {} }, v); await pg.waitForTimeout(500);
    all[v] = await pg.evaluate((v) => {
      const root = document.getElementById('view-' + v); if (!root || getComputedStyle(root).display === 'none') return { hidden: true };
      const clipped = (e) => { const r = e.getBoundingClientRect(); for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p); if (o.overflowX !== 'visible' || o.overflowY !== 'visible') { const pr = p.getBoundingClientRect(); const ix = Math.min(r.right, pr.right) - Math.max(r.left, pr.left), iy = Math.min(r.bottom, pr.bottom) - Math.max(r.top, pr.top); if (ix < 2 || iy < 2) return true; } } return false; };
      const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
      const label = (e) => ((e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' "' + (e.innerText || e.value || e.title || '').trim().slice(0, 28).replace(/\s+/g, ' ') + '"');
      const issues = []; const add = (t, e, x) => issues.push({ t, l: label(e), x: x || '' });
      const ctrls = [...root.querySelectorAll('button, .tb-btn, .btn-g, select, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), a.nav-link')].filter(vis);
      const vw = document.documentElement.clientWidth;
      if (document.documentElement.scrollWidth > vw + 1) issues.push({ t: 'page scrolls sideways', l: '', x: document.documentElement.scrollWidth + ' > ' + vw });
      for (const e of ctrls) {
        const r = e.getBoundingClientRect();
        if (r.right > vw + 1) add('control runs off the screen', e, Math.round(r.right) + 'px');
        if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible') add('button text clipped', e);
        if ((e.tagName === 'BUTTON') && r.height < 24) add('click target under 24px high', e, Math.round(r.height) + 'px');
      }
      // uneven heights among controls that sit in the same row
      const rows = new Map(); for (const e of ctrls) { const p = e.parentElement; if (!p) continue; const r = e.getBoundingClientRect(); const k = p; (rows.get(k) || rows.set(k, []).get(k)).push({ e, r }); }
      for (const [p, list] of rows) { const rowSet = {}; for (const { e, r } of list) { const y = Math.round(r.top / 6); (rowSet[y] = rowSet[y] || []).push({ e, r }); }
        for (const y in rowSet) { const g = rowSet[y]; if (g.length < 2) continue; const hs = g.map(x => x.r.height); const mx = Math.max(...hs), mn = Math.min(...hs); if (mx - mn > 3 && mx < 80) add('buttons/controls in one row have different heights', g[0].e, 'min ' + Math.round(mn) + ' max ' + Math.round(mx) + ' (' + g.length + ' items)'); } }
      // overlapping controls
      const shown = ctrls.filter(e => !clipped(e)); // collapsed sections keep their controls in the page but clipped out of view: not an overlap the user can see
      for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) { const a = shown[i], c = shown[j]; if (a.contains(c) || c.contains(a)) continue; const ra = a.getBoundingClientRect(), rc = c.getBoundingClientRect();
        const ox = Math.min(ra.right, rc.right) - Math.max(ra.left, rc.left), oy = Math.min(ra.bottom, rc.bottom) - Math.max(ra.top, rc.top); if (ox > 4 && oy > 4) { add('two controls overlap', a, 'with ' + label(c)); if (issues.length > 40) break; } }
      return { n: ctrls.length, issues: issues.slice(0, 60) };
    }, v);
  }
  await b.close();
  let total = 0; const kinds = {};
  for (const v of VIEWS) { const r = all[v]; if (!r || r.hidden) { console.log(v.padEnd(14), '(not shown)'); continue; } total += r.issues.length; r.issues.forEach(i => kinds[i.t] = (kinds[i.t] || 0) + 1);
    console.log(v.padEnd(14), r.n + ' controls, ' + r.issues.length + ' issues'); r.issues.slice(0, 4).forEach(i => console.log('    -', i.t, '|', i.l.slice(0, 60), i.x)); }
  console.log('\nTOTAL', total, JSON.stringify(kinds));
  require('fs').writeFileSync(path.join(__dirname, 'layout_report_' + W + '.json'), JSON.stringify(all, null, 1));
})();

// Isaac 2026-11-06 (UI): on the Billing Log the Tracking box, its Save button and the void icon must be ON SCREEN without scrolling sideways, even though the table is wider than its panel.
// Rule asserted on real rows: for the first rows shown, the tracking input and the Save button sit inside the visible part of the table wrapper.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const raw = await q("select * from service_requests where voided is not true order by checked_in_at desc limit 1200"); const users = await q("select user_id,name,initials,role,color_index from users");
  const bill = await q("select * from billing_entries order by billing_created_at desc limit 800");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  for (const width of [1500, 1280]) {
    const pg = await b.newPage({ viewport: { width, height: 900 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
    const r = await pg.evaluate(async ([raw, users, bill]) => {
      const me = users.find(u => u.name === 'Isaac'); APP.data.users = users; APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0, view_only: false };
      document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show'); window.toast = () => {};
      const by = {}; bill.forEach(x => by[x.request_id] = x);
      APP.data.service = raw.map(x => { const r = mapServiceRow(x, {}); const bl = by[x.request_id]; if (bl) { r.db_billing_status = bl.billing_status; r.billing_type = bl.billing_type; r.billed_date = (bl.billing_created_at || '').slice(0, 10); } return r; });
      buildNav(); goTo('billing'); renderBillingTable();
      const wrap = document.getElementById('billingTableBody').closest('.tbl-wrap'); const wr = wrap.getBoundingClientRect();
      const inputs = [...document.querySelectorAll('[id^=trk-]')].slice(0, 5); const saves = [...document.querySelectorAll('.track-save')].slice(0, 5);
      const inside = (e) => { const r = e.getBoundingClientRect(); return r.left >= wr.left - 1 && r.right <= wr.right + 1; };
      return { table: document.getElementById('billingTableBody').closest('table').getBoundingClientRect().width, wrap: wr.width, n: inputs.length, inputsIn: inputs.every(inside), savesIn: saves.every(inside), scrolled: wrap.scrollLeft };
    }, [raw, users, bill]);
    await pg.close();
    ok(r.table > r.wrap, 'width ' + width + ': the table (' + Math.round(r.table) + 'px) really is wider than its panel (' + Math.round(r.wrap) + 'px), so this test is meaningful');
    ok(r.n >= 3 && r.inputsIn && r.savesIn && r.scrolled === 0, 'width ' + width + ': the tracking boxes and Save buttons are inside the visible panel without scrolling (' + r.n + ' checked)');
    ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  }
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

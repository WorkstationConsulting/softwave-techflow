// Billing Log shows the shock counts (Isaac 2026-11-02: "that should also show on the billing"). Real page, real rows, nothing written.
// Rules over every row the Billing Log draws: the "Reported shock" and "Actual shock" cells show the unit's recorded customer-reported and actual shock counts, or a dash when none is recorded; the other columns did not move.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q('select user_id, name, initials, role, active from users');
  const raw = await q("select * from service_requests where coalesce(voided,false)=false order by checked_in_at desc limit 3000");
  const bill = await q("select request_id, tracking_number from billing_entries where coalesce(voided,false)=false");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1600, height: 900 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(({ users, raw, bill }) => {
    window.toast = () => {};
    const admin = users.find(u => u.role === 'admin') || users[0];
    APP.data.users = JSON.parse(JSON.stringify(users)); APP.data.applicators = []; APP.data.customers = []; APP.cartsReady = true;
    APP.session = { user_id: admin.user_id, name: admin.name, initials: admin.initials, role: 'admin', colorIdx: 0 };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    const trk = Object.fromEntries(bill.map(x => [x.request_id, x.tracking_number]));
    APP.data.service = raw.map(x => { const m = mapServiceRow(x, {}); m.tracking = trk[x.request_id] || ''; return m; });
    renderBillingTable();   // the table itself (renderBilling also loads data from the server first)
    const heads = [...document.querySelectorAll('#view-billing thead th')].map(t => t.textContent.trim());
    const rows = [...document.querySelectorAll('#billingTableBody tr')].map(tr => { const td = tr.querySelectorAll('td'); return { n: td.length, sn: td[4] && td[4].textContent.trim(), rep: td[5] && td[5].textContent.trim(), act: td[6] && td[6].textContent.trim(), type: td[7] && td[7].textContent.trim() }; });
    return { heads, rows };
  }, { users, raw, bill });
  await b.close();
  ok(r.heads[4] === 'App SN' && r.heads[5] === 'Reported shock' && r.heads[6] === 'Actual shock' && r.heads[7] === 'Type', 'the Billing Log has "Reported shock" and "Actual shock" columns right after App SN (' + r.heads.join(' | ') + ')');
  ok(r.rows.length > 20 && r.rows.every(x => x.n === r.heads.length), r.rows.length + ' rows drawn, each with ' + r.heads.length + ' cells');
  r.rows.forEach(x => { if (x.sn === '—') x.sn = ''; });   // a unit with no serial shows a dash in that column
  const bySn = {}; raw.forEach(x => { const k = (x.app_sn || '').trim(); (bySn[k] = bySn[k] || { rep: [], act: [] }); bySn[k].rep.push(String(x.customer_reported_shock || '').trim()); bySn[k].act.push(String(x.actual_shock_count || '').trim()); });
  // a count must be one that unit has on record; a dash is right only if one of that unit's records has no count (a unit can have several records, each row shows one)
  const wrong = (cell, list) => cell === '—' ? !list.includes('') : !list.includes(cell);
  const badRep = r.rows.filter(x => wrong(x.rep, (bySn[x.sn] || { rep: [] }).rep)), badAct = r.rows.filter(x => wrong(x.act, (bySn[x.sn] || { act: [] }).act));
  ok(badRep.length === 0, 'every "Reported shock" cell is a reported count that unit has on record, or a dash' + (badRep.length ? ' (wrong on ' + badRep.slice(0, 3).map(x => x.sn + '=' + x.rep).join(', ') + ')' : ''));
  ok(badAct.length === 0, 'every "Actual shock" cell is an actual count that unit has on record, or a dash' + (badAct.length ? ' (wrong on ' + badAct.slice(0, 3).map(x => x.sn + '=' + x.act).join(', ') + ')' : ''));
  ok(r.rows.some(x => x.act && x.act !== '—') && r.rows.some(x => x.rep && x.rep !== '—'), 'real counts appear in both columns (' + r.rows.filter(x => x.act && x.act !== '—').length + ' actual, ' + r.rows.filter(x => x.rep && x.rep !== '—').length + ' reported)');
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });

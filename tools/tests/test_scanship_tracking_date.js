// Isaac 2026-10-20: Scan to Ship > Awaiting Confirmation must show the date the tracking number was ADDED (billing sent_out_at, New York time), not the check-in date.
// Rule asserted on every real shipped-but-unconfirmed unit: the cell equals the New York date of its billing sent_out_at (recomputed here from the database, independent of the code under test).
// Writes nothing; the server is stubbed. Optional argv[2] = page to test.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const rows = await q(`select s.*, b.sent_out_at, b.tracking_number, to_char(b.sent_out_at at time zone 'America/New_York','YYYY-MM-DD') exp_day from service_requests s join billing_entries b on b.request_id=s.request_id where s.status='shipped' and b.confirmed_shipped_at is null and coalesce(s.voided,false)=false and coalesce(b.voided,false)=false and b.sent_out_at is not null order by b.sent_out_at desc limit 300`);
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1000);
  const r = await pg.evaluate(({ rows }) => {
    window.toast = () => {};
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    APP.session = { user_id: 'x', name: 'Test', initials: 'T', role: 'admin', colorIdx: 0 }; APP.data.users = []; APP.data.applicators = [];
    const mapped = rows.map(s => { const m = mapServiceRow(s, {}); m.tracking = s.tracking_number || ''; m.shipped_date = nyDateFromTs(s.sent_out_at); m.sent_out_at_raw = s.sent_out_at; m.confirmed_shipped_at = null; return m; });
    APP.data.service = mapped;
    renderScanShipQueue();
    const th = [...document.querySelectorAll('#scanShipQueueBody')[0].closest('table').querySelectorAll('th')].map(x => x.textContent.trim()).filter(Boolean);
    const trs = [...document.querySelectorAll('#scanShipQueueBody tr')];
    const out = { th, shown: trs.length, bad: [], sameAsCheckin: 0, checked: 0 };
    for (const tr of trs) {
      const tds = tr.querySelectorAll('td'); const cell = tds[tds.length - 1].textContent.trim(); const serialCell = tds[1].textContent.trim();
      const src = mapped.find(m => (serialCell.includes(m.app_sn || '\u0000') || serialCell.includes(m.replacement_sn || '\u0000')) && cell.startsWith(m.shipped_date)) || mapped.find(m => serialCell.includes(m.app_sn || '\u0000'));
      if (!src) continue; out.checked++;
      const exp = rows.find(x => x.request_id === src.request_id).exp_day;
      if (!cell.startsWith(exp)) out.bad.push([serialCell, cell, exp]);
      if (src.date && src.date !== exp && cell.startsWith(src.date)) out.sameAsCheckin++;
    }
    out.noDate = (() => { APP.data.service = [Object.assign({}, mapped[0], { shipped_date: '', sent_out_at_raw: '' })]; renderScanShipQueue(); const tds = document.querySelectorAll('#scanShipQueueBody tr:first-child td'); return tds[tds.length - 1].textContent.trim(); })();
    return out;
  }, { rows });
  await b.close();
  ok(r.th.includes('Tracking added') && !r.th.includes('Shipped'), 'the column is headed "Tracking added" (headers: ' + r.th.join(' | ') + ')');
  ok(r.shown > 5 && r.checked > 5, 'checked ' + r.checked + ' of ' + r.shown + ' real shipped-but-unconfirmed units');
  ok(r.bad.length === 0, 'every cell shows the New York date the tracking number was added: ' + JSON.stringify(r.bad.slice(0, 3)));
  ok(r.sameAsCheckin === 0, 'no cell shows the check-in date instead');
  ok(r.noDate === '—', 'a unit with no tracking date shows a dash, not a made-up date: "' + r.noDate + '"');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

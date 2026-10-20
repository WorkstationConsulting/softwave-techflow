// Isaac 2026-10-20: a confirmed shipment that was picked up must say "Picked up", not "no tracking #".
// Rule on every real confirmed shipment: pickup + no tracking reads "Picked up"; pickup + tracking reads "Picked up" with the number; any other unit with no tracking still reads "no tracking #"; nothing else changes.
// Expected counts come straight from the database. Writes nothing. Optional argv[2] = page to test.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const rows = await q(`select s.*, b.tracking_number, b.confirmed_shipped_at, b.sent_out_at, b.confirmed_shipped_by from service_requests s join billing_entries b on b.request_id=s.request_id where b.confirmed_shipped_at is not null and coalesce(s.voided,false)=false and coalesce(b.voided,false)=false order by b.confirmed_shipped_at desc limit 400`);
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1000);
  const r = await pg.evaluate(({ rows }) => {
    window.toast = () => {}; APP.session = { user_id: 'x', name: 'Test', initials: 'T', role: 'admin', colorIdx: 0 }; APP.data.users = []; APP.data.applicators = [];
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    APP.data.service = rows.map(s => { const m = mapServiceRow(s, {}); m.tracking = s.tracking_number || ''; m.confirmed_shipped_at = s.confirmed_shipped_at; m.confirmed_shipped_by = s.confirmed_shipped_by || ''; m.shipped_date = nyDateFromTs(s.sent_out_at); return m; });
    renderScanShipConfirmed();
    const metas = Array.from(document.querySelectorAll('#scanShipConfirmedList .rr-meta .mono')).map(x => x.textContent.trim());
    const exp = { pickupNoTrack: 0, pickupTrack: 0, noTrack: 0 };
    for (const s of rows) { const pick = String(s.priority || '').toLowerCase() === 'pickup', t = (s.tracking_number || '').trim(); if (pick && !t) exp.pickupNoTrack++; else if (pick) exp.pickupTrack++; else if (!t) exp.noTrack++; }
    return { shown: metas.length, total: rows.length, got: { pickupNoTrack: metas.filter(x => x === 'Picked up').length, pickupTrack: metas.filter(x => x.startsWith('Picked up ·')).length, noTrack: metas.filter(x => x === 'no tracking #').length }, exp, sample: metas.filter(x => /Picked up/.test(x)).slice(0, 2) };
  }, { rows });
  await b.close();
  ok(r.shown === r.total && r.total > 20, 'checked ' + r.total + ' real confirmed shipments, all listed (' + r.shown + ')');
  ok(r.got.pickupNoTrack === r.exp.pickupNoTrack && r.exp.pickupNoTrack > 0, 'pickups with no tracking read "Picked up": ' + r.got.pickupNoTrack + ' of ' + r.exp.pickupNoTrack);
  ok(r.got.pickupTrack === r.exp.pickupTrack, 'pickups that also have tracking show "Picked up · <number>": ' + r.got.pickupTrack + ' of ' + r.exp.pickupTrack + ' ' + JSON.stringify(r.sample));
  ok(r.got.noTrack === r.exp.noTrack, 'a non-pickup with no tracking still reads "no tracking #": ' + r.got.noTrack + ' of ' + r.exp.noTrack);
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

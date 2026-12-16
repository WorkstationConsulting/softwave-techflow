// Billing export for a unit Taylor checked in to TRT Stock (Isaac 2026-11-02): "the doctor and the clinic it's coming from should both be on the billing export if available".
// Real page, real rows. Rules over ALL live rows (not a snapshot):
//  - a TRT Stock "Return to stock" record whose check-in note says "Came from X" exports clinic X; every other row exports exactly what it did before (the returned-unit clinic, else its own clinic)
//  - the doctor column is the record's doctor, untouched, except a technician's line for a unit that was returned to stock: that line has no doctor (Isaac 2026-12-16)
//  - the same helper never invents a clinic: no note, or a note that names TRT Stock itself, gives ''
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const raw = await q("select * from service_requests where coalesce(voided,false)=false order by checked_in_at desc limit 3000");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1000);
  const r = await pg.evaluate((raw) => {
    const out = { origin: 0, originBad: [], other: 0, otherBad: [], docBad: [], total: 0 };
    for (const x of raw) {
      const m = mapServiceRow(x, {}); out.total++;
      const f = accountingRowFields(m);
      const o = rtsCheckInOrigin(m);
      if (o) { out.origin++; if (f.clinic !== (returnedUnitBillClinic(m) || o)) out.originBad.push(m.request_id); }
      else { out.other++; if (f.clinic !== (returnedUnitBillClinic(m) || m.clinic)) out.otherBad.push(m.request_id); }
      const techOfReturn = String(m.work_done || '').toUpperCase() !== 'RETURN TO STOCK' && clinicIsTrtStock(m.clinic) && /Came from /.test(m.check_in_notes || '');
      if (f.doctor !== (techOfReturn ? '' : m.doctor)) out.docBad.push(m.request_id);
    }
    out.noNote = rtsCheckInOrigin({ clinic: 'TRT Stock', work_done: 'RETURN TO STOCK', check_in_notes: 'just a note' });
    out.self = rtsCheckInOrigin({ clinic: 'TRT Stock', work_done: 'RETURN TO STOCK', check_in_notes: 'Came from TRT Stock' });
    out.nonStock = rtsCheckInOrigin({ clinic: 'Real Clinic', work_done: 'RETURN TO STOCK', check_in_notes: 'Came from Elsewhere' });
    out.fake = rtsCheckInOrigin({ clinic: 'TRT Stock', work_done: 'RETURN TO STOCK', check_in_notes: 'Came from Fake Clinic | more' });
    return out;
  }, raw);
  await b.close();
  ok(r.total > 1000 && r.origin >= 0, r.total + ' real rows checked; ' + r.origin + ' check-in stock units carry a "Came from" clinic');
  ok(r.originBad.length === 0, 'those export the clinic they came from' + (r.originBad.length ? ' (wrong on ' + r.originBad.slice(0, 5).join(', ') + ')' : ''));
  ok(r.otherBad.length === 0, 'every other row exports exactly what it did before' + (r.otherBad.length ? ' (changed on ' + r.otherBad.slice(0, 5).join(', ') + ')' : ''));
  ok(r.docBad.length === 0, 'the doctor column is the record\'s doctor, and empty on a technician\'s line for a returned unit' + (r.docBad.length ? ' (wrong on ' + r.docBad.slice(0, 5).join(', ') + ')' : ''));
  ok(r.noNote === '' && r.self === '' && r.nonStock === '', 'never invents a clinic (no note, "Came from TRT Stock", or a record that is not stock all give nothing)');
  ok(r.fake === 'Fake Clinic', 'reads the clinic up to the next separator (' + r.fake + ')');
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });

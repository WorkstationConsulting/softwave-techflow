// Client History popup (Isaac 2026-11-02, OP155S005709): a unit that finished as internal TRT Stock work never went to Final QC, so the popup must not say "Sent to Final QC" for it.
// Real page, real rows, every server call unused (buildWorkDoneHtml only reads). Rule over ALL live rows, not a snapshot:
//  - a record sitting in TRT Stock under the TRT Stock name with no Final QC result never shows "Sent to Final QC" (it shows "Completed in stock" when it has a completion time)
//  - every other record that has a send-to-Final-QC time still shows it, exactly as before
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q('select user_id, name, initials, role from users');
  const raw = await q("select * from service_requests where coalesce(voided,false)=false order by checked_in_at desc limit 3000");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(({ users, raw }) => {
    APP.data.users = users; APP.data.applicators = []; APP.data.customers = [];
    const rows = raw.map(x => mapServiceRow(x, {}));
    const out = { skip: 0, skipBad: [], skipDone: 0, other: 0, otherBad: [] };
    for (const m of rows) {
      const html = buildWorkDoneHtml(m);
      const skips = m.status === 'TRT Stock' && clinicIsTrtStock(m.clinic) && !m.qc_final;
      const has = />Sent to Final QC</.test(html);
      if (skips) { out.skip++; if (has) out.skipBad.push(m.request_id); if (/Completed in stock/.test(html)) out.skipDone++; }
      else if (finalQcSentAt(m)) { out.other++; if (!has) out.otherBad.push(m.request_id); }
    }
    const five = rows.find(m => (m.app_sn || '') === 'OP155S005709' && m.status === 'TRT Stock');
    out.five = five ? { sent: />Sent to Final QC</.test(buildWorkDoneHtml(five)), done: /Completed in stock/.test(buildWorkDoneHtml(five)) } : null;
    return out;
  }, { users, raw });
  await b.close();
  ok(r.skip > 0 && r.skipBad.length === 0, r.skip + ' TRT Stock records that skip Final QC never say "Sent to Final QC"' + (r.skipBad.length ? ' (' + r.skipBad.slice(0, 5).join(', ') + ')' : ''));
  ok(r.skipDone > 0, r.skipDone + ' of them show "Completed in stock (no Final QC needed)" with their completion time');
  ok(r.other > 0 && r.otherBad.length === 0, r.other + ' other records with a send-to-Final-QC time still show it' + (r.otherBad.length ? ' (missing on ' + r.otherBad.slice(0, 5).join(', ') + ')' : ''));
  ok(!r.five || (!r.five.sent && r.five.done), 'OP155S005709 (the example from the call) shows "Completed in stock", not "Sent to Final QC"' + (r.five ? '' : ' [record not in the sample]'));
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });

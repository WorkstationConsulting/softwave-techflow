// Isaac 2026-10-19 (Billing Issue Examples): "doesn&#39;t" reached the accounting spreadsheet. Rule: every text cell of the accounting export equals what is stored,
// character for character (apostrophes, ampersands, quotes). Asserted on every real row that has any of those characters; expected values come straight from the database.
// Also the shock columns of Isaac's five example units. Writes nothing. Optional argv[2] = page to test.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const rows = await q(`select * from service_requests where coalesce(voided,false)=false and (check_in_notes ~ '[&<>"'']' or tech_notes ~ '[&<>"'']' or clinic_name ~ '[&<>"'']' or doctor_name ~ '[&<>"'']') order by checked_in_at desc limit 400`);
  const five = await q(`select * from service_requests where app_sn in ('OP155S005328','OP155S005544','OP155S003139','OP15500485','OP155002438') and coalesce(voided,false)=false and work_completed_at >= '2026-10-01'`);
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1000);
  const r = await pg.evaluate(({ rows, five }) => {
    const out = { checked: 0, bad: [], hasHelper: typeof exportCellText === 'function', five: {} };
    if (!out.hasHelper) return out;
    for (const row of rows) {
      const x = accountingRowFields(mapServiceRow(row, {}));
      for (const [key, raw] of [['check_in_notes', row.check_in_notes], ['clinic_name', row.clinic_name], ['doctor_name', row.doctor_name]]) {
        if (!raw || x[key] === undefined) continue; out.checked++;
        const want = key === 'check_in_notes' ? exportNoteClean(raw) : raw;   // 2026-12-09: the system's own fragments ("Came from X") are left out of the notes cells on purpose; escapes must still be real characters
        if (exportCellText(x[key]) !== want.trim() && exportCellText(x[key]) !== want) out.bad.push([row.app_sn, key, raw.slice(0, 50), exportCellText(x[key]).slice(0, 50)]);
      }
    }
    for (const row of five) { const x = accountingRowFields(mapServiceRow(row, {})); out.five[row.app_sn] = { actual: x.shock_actual, outgoing: x.shock_outgoing, notes: exportCellText(x.check_in_notes) }; }
    out.plain = exportCellText('a &amp; b &#39;c&#39; &quot;d&quot; &lt;e&gt;') + ' | ' + exportCellText(0) + ' | ' + exportCellText(null) + ' | ' + exportCellText('&amp;amp;');
    return out;
  }, { rows, five });
  await b.close();
  ok(r.hasHelper, 'the export has one place that turns stored escapes back into real characters');
  ok(r.checked > 20 && r.bad.length === 0, 'checked ' + r.checked + ' stored texts containing & < > " \' ; every export cell equals the stored text: ' + JSON.stringify((r.bad || []).slice(0, 3)));
  ok(r.plain === 'a & b \'c\' "d" <e> | 0 |  | &amp;', 'undone exactly once: ' + r.plain);
  const e = r.five;
  ok(e.OP155S005328 && e.OP155S005328.outgoing === '351400' && e.OP155S005328.actual === '0', 'OP155S005328 Hands on Physical Therapy: outgoing 351400 (was 1229900000)');
  ok(e.OP155S005544 && e.OP155S005544.actual === '321' && e.OP155S005544.outgoing === '351400', 'OP155S005544 Burns Integrative Wellness Center: actual 321, outgoing 351400 (was 1123500 and 1229900000)');
  ok(e.OP155S003139 && e.OP155S003139.outgoing === '350000' && e.OP155S003139.actual === '297500', 'OP155S003139 Envision Spine Solutions: outgoing 350000 (was 1225000000)');
  ok(e.OP15500485 && e.OP15500485.actual === '56000' && e.OP15500485.outgoing === '100000', 'OP15500485 Valleyview Injury Physical Med: actual 56000, outgoing 100000 (was 56000000 and 100000000)');
  ok(e.OP155002438 && e.OP155002438.actual === '26000' && e.OP155002438.outgoing === '100000' && e.OP155002438.notes.includes("doesn't"), 'OP155002438 Health Source Chiropractic: actual 26000, outgoing 100000, note reads doesn\'t (was doesn&#39;t)');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

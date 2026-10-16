// Fill the REAL MTS template with OP155S007657's first saved sheet, before and after the fix, and count the ticked boxes (read-only; nothing is saved or uploaded). Optional argv[2] = file.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => { for (let i = 0; i < 3; i++) { const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) }); const x = await r.text(); try { return JSON.parse(x); } catch (e) { await new Promise(r => setTimeout(r, 3000)); } } throw new Error('api'); };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const snap = (await q("select form_snapshot from recharge_generations where id = 877"))[0].form_snapshot;
  const job = (await q("select parts_replaced from service_requests where request_id = 'SW-3033'"))[0];
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async ({ snap, parts }) => {
    await ensurePDFLib(); const tpl = await rcTemplateBytes();
    const { PDFName } = PDFLib; let captured = null;
    PDFLib.PDFForm.prototype.flatten = function () { captured = this; }; // keep the form readable instead of flattening it
    const state = async (input) => {
      const doc = await rcFillPdf(tpl, input); const form = captured;
      const kidsOn = (name) => { const f = form.getField(name); const kids = f.acroField.dict.lookup(PDFName.of('Kids'))?.array; if (kids) return kids.filter(k => { const as = form.doc.context.lookup(k).get(PDFName.of('AS')); return as && String(as) !== '/Off'; }).length; return f.isChecked ? (f.isChecked() ? 1 : 0) : 0; };
      const groups = {}; for (const [cat, def] of Object.entries(RC_COMPLIANCE_GROUPS)) groups[cat] = def.fields.map(kidsOn).reduce((a, c) => a + c, 0);
      return { groups, defectYes: form.getCheckBox('Check Box20').isChecked(), defectNo: form.getCheckBox('Check Box21').isChecked(), defectText: form.getTextField('Text36').getText() || '' };
    };
    const before = await state(JSON.parse(JSON.stringify(snap)));
    const fixedInput = rcCompleteSheetInput(JSON.parse(JSON.stringify(snap)), parts);
    const after = await state(fixedInput);
    return { before, after };
  }, { snap, parts: job.parts_replaced });
  console.log('before the fix:', JSON.stringify(r.before)); console.log('after the fix :', JSON.stringify(r.after));
  ok(Object.values(r.before.groups).every(n => n === 0), 'the PDF from the real 10-06 sheet had NO compliance box ticked (what the video shows)');
  ok(Object.values(r.after.groups).every(n => n > 0), 'with the fix every one of the five groups has its boxes ticked: ' + JSON.stringify(r.after.groups));
  ok(r.after.defectYes && !r.after.defectNo && r.after.defectText === 'water-hose-leak, electode-replaced', 'section 8 reads "Yes" with the repair parts: "' + r.after.defectText + '"');
  ok(!r.before.defectYes && !r.before.defectNo, 'before the fix section 8 had neither Yes nor No ticked even though parts were replaced (what the video shows)');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

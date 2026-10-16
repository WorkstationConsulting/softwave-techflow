// Recharge sheet boxes + repair parts (Isaac 2026-10-08 video). Uses the REAL saved sheet of OP155S007657 (the one with blank boxes) read-only. Optional argv[2] = file.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => { for (let i = 0; i < 3; i++) { const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) }); const x = await r.text(); try { return JSON.parse(x); } catch (e) { await new Promise(r => setTimeout(r, 3000)); } } throw new Error('api'); };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const src = fs.readFileSync(file, 'utf8').replace(/\s+/g, '').replace(/"/g, "'");
  // the five card boxes start ticked, and no longer depend on a saved value
  ['jcompCleaning-', 'jcompFunctionCheck-', 'jcompCartridge-', 'jcompTesting-', 'jcompPackaging-'].forEach(id => {
    const i = src.indexOf('id=\'' + id + '${r.request_id}\''); const seg = src.slice(i, i + 60);
    ok(i > 0 && /checked>/.test(seg) && !/\$\{r\.compliance/.test(seg), id + ' starts checked on the job card');
  });
  // the handoff block takes boxes and parts from what was collected at click time
  const h = src.indexOf('rcHandoffFromParams(params).compliance');
  ok(h > 0, 'the handoff copy takes its boxes from the values collected at click time');
  const handoff = src.slice(src.lastIndexOf("insert({filename:await", h) > 0 ? src.lastIndexOf("insert({filename:await", h) : h - 1500, h + 200);
  ok(!/getElementById\('jcomp[A-Za-z]+-'\+id\)\?\.checked/.test(handoff), 'the handoff no longer reads the boxes back off the screen after the save');
  const snap = (await q("select form_snapshot from recharge_generations where id = 877"))[0].form_snapshot;
  const job = (await q("select parts_replaced from service_requests where request_id = 'SW-3033'"))[0];
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(({ snap, parts }) => {
    const out = {};
    out.before = { compliance: snap.compliance, defect: snap.defectDescription };
    const done = rcCompleteSheetInput(JSON.parse(JSON.stringify(snap)), parts);
    out.after = { compliance: done.compliance, defect: done.defectDescription };
    out.keepsTech = rcCompleteSheetInput({ defectDescription: 'motor-replaced', compliance: {} }, 'x-y').defectDescription;
    out.noProblem = rcCompleteSheetInput({ defectDescription: '' }, 'no-problem-found').defectDescription;
    out.mixed = rcCompleteSheetInput({ defectDescription: '' }, 'no-problem-found, strain-relief-repair, ').defectDescription;
    out.handoffTicked = rcHandoffFromParams({ compliance_cleaning: true, compliance_function_check: true, compliance_cartridge: true, compliance_testing: true, compliance_packaging: true, parts_replaced: 'motor-replaced, no-problem-found' });
    out.handoffNone = rcHandoffFromParams({ compliance_cleaning: false, parts_replaced: '' });
    // the mapping the PDF fill uses: every group maps to real checkbox names
    out.groups = Object.keys(RC_COMPLIANCE_GROUPS);
    return out;
  }, { snap, parts: job.parts_replaced });
  ok(Object.values(r.before.compliance).every(v => v === false) && r.before.defect === '', 'the real 10-06 sheet of OP155S007657 really had all five boxes off and an empty defect line (the problem in the video)');
  ok(Object.values(r.after.compliance).every(v => v === true) && Object.keys(r.after.compliance).sort().join() === 'cartridge,cleaning,functionCheck,packaging,testing', 'completing it now gives all five groups checked');
  ok(r.after.defect === job.parts_replaced.split(',').map(x => x.trim()).join(', '), 'its defect line now carries the job\'s repair parts: "' + r.after.defect + '"');
  ok(r.keepsTech === 'motor-replaced', 'a defect line the tech already filled is kept, not overwritten');
  ok(r.noProblem === '' && r.mixed === 'strain-relief-repair', '"no-problem-found" is never written as a defect: "' + r.noProblem + '" / "' + r.mixed + '"');
  ok(Object.values(r.handoffTicked.compliance).every(v => v === true) && r.handoffTicked.defectDescription === 'motor-replaced', 'the tech\'s handoff copy keeps what was ticked and the parts');
  ok(Object.values(r.handoffNone.compliance).every(v => v === false) && r.handoffNone.defectDescription === '', 'nothing is invented in the tech\'s copy when nothing was ticked (the completion step is what checks them)');
  ok(JSON.stringify(r.groups) === JSON.stringify(['cleaning', 'functionCheck', 'cartridge', 'testing', 'packaging']), 'the five groups are the ones the PDF fill knows');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

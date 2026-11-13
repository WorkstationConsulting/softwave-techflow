// Ad-Hoc: a unit created on the spot never sits in the shared Ready Queue. Stubbed api, fake rows, writes nothing. Optional argv[2] = file.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const src = fs.readFileSync(file, 'utf8');
  // the claim comes straight after the unit is created and BEFORE any later field check in the same save
  const fnStart = src.indexOf('async function saveQuickUpdate(');
  // formatting-proof: the production file is minified (other quotes, no spaces), so compare with quotes unified and whitespace removed
  const body = src.slice(fnStart, fnStart + 40000).replace(/\s+/g, '').replace(/"/g, "'");
  const iClaim = body.indexOf('claimNewAdHocEntry(created)'), iCreate = body.indexOf("api('check_in'"), iWork = body.indexOf("constworkDone=document.getElementById('quWorkDone')");
  ok(iCreate > 0 && iClaim > iCreate && iClaim < iWork, 'saveQuickUpdate claims the new unit right after creating it, before the Work Done / field checks (positions ' + [iCreate, iClaim, iWork].join(' < ') + ')');
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  await pg.evaluate(() => { window.confirmCompletionPreview = async () => true; });   // the completion preview itself is tested in test_completion_preview.js
  const r = await pg.evaluate(async () => {
    const out = {}; APP.session = { user_id: 'u1', name: 'Isaac', initials: 'I', role: 'admin', colorIdx: 0 };
    const calls = []; const realApi = window.api;
    window.api = async (name, p) => { calls.push({ name, p }); return name === 'grab_order' ? { request_id: p.request_id, status: 'In Progress', technician: p.technician } : null; };
    const checkedIn = await claimNewAdHocEntry({ request_id: 'SW-X1', status: 'Checked In' });
    out.ready = { calls: calls.slice(), result: checkedIn && checkedIn.status };
    calls.length = 0;
    const stock = await claimNewAdHocEntry({ request_id: 'SW-X2', status: 'TRT Stock' });
    out.stock = { calls: calls.slice(), result: stock && stock.status };
    calls.length = 0;
    const needs = await claimNewAdHocEntry({ request_id: 'SW-X3', status: 'Needs Sorting' });
    out.needs = { calls: calls.slice(), result: needs && needs.status };
    calls.length = 0;
    window.api = async (name, p) => { calls.push({ name, p }); return null; }; // a claim that fails (someone else grabbed it): nothing breaks, the created unit is returned
    const failed = await claimNewAdHocEntry({ request_id: 'SW-X4', status: 'Checked In' });
    out.failed = { calls: calls.length, result: failed && failed.request_id };
    out.none = await claimNewAdHocEntry(null);
    return out;
  });
  ok(r.ready.calls.length === 1 && r.ready.calls[0].name === 'grab_order' && r.ready.calls[0].p.request_id === 'SW-X1' && r.ready.calls[0].p.technician === 'Isaac', 'a new Ready Queue unit is claimed with the existing Grab, for the person saving: ' + JSON.stringify(r.ready.calls[0]));
  ok(r.stock.calls.length === 0 && r.needs.calls.length === 0, 'a TRT Stock unit or a Needs Sorting unit keeps the status it was given (no claim)');
  ok(r.failed.calls === 1 && r.failed.result === 'SW-X4' && r.none === null, 'a claim that fails or no unit at all: nothing throws, the created unit is still returned');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

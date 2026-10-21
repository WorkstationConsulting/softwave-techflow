// Isaac 2026-09-28: TRT Stock work done on a unit that then went out as a
// replacement must show in Tech Activity, not just "replacement".
// Runs the REAL helpers from index.html against the REAL production rows.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
const grab = (n) => {
  const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src);
  if (!m) throw new Error('could not find ' + n);
  return m[0];
};
// replacementJobFor reads APP.data.service, so it must exist before any of the
// unit checks below run. Real rows are loaded into it further down.
global.APP = { data: { service: [] } };
eval(grab('trtStockWorkFromNotes'));
eval(grab('replacementJobFor'));
eval(grab('isStockServiceJob'));
eval(grab('isFulfillmentRecord'));
eval(grab('fulfillmentOriginal'));   // techActivityWorkLabel names a replacement's original unit (Isaac 2026-10-21)
eval(grab('techActivityWorkLabel'));

let fails = 0;
const check = (l, c, x) => { if (!c) fails++; console.log((c ? '  PASS  ' : '  FAIL  ') + l + (x ? '   ' + x : '')); };

console.log('[1] the exact note format that flow writes');
const note = (clinic, label) => ({ work_done: 'REPLACEMENT FOR APP NOT HERE', tech_notes: 'Used to replace: ' + clinic + ' · Work done: ' + label });
check('Refurb is picked up', trtStockWorkFromNotes(note('Smith Chiro', 'Refurb')) === 'Refurb');
check('Repair is picked up', trtStockWorkFromNotes(note('Smith Chiro', 'Repair')) === 'Repair');
check('"Repair + Refurb" wins over the shorter "Repair"', trtStockWorkFromNotes(note('Smith Chiro', 'Repair + Refurb')) === 'Repair + Refurb');
check('a tech note appended before it does not break the match',
  trtStockWorkFromNotes({ tech_notes: 'motor was loose | Used to replace: X · Work done: Repair + Refurb' }) === 'Repair + Refurb');

console.log('[2] it must NOT fire on anything else');
check('an ordinary job with notes is untouched', trtStockWorkFromNotes({ tech_notes: 'replaced the motor, work done properly' }) === '');
check('no notes at all', trtStockWorkFromNotes({ tech_notes: '' }) === '' && trtStockWorkFromNotes({}) === '' && trtStockWorkFromNotes(null) === '');
check('a note mentioning an unknown label is ignored', trtStockWorkFromNotes({ tech_notes: 'Work done: Scrapped it' }) === '');
check('free text after the label is not swallowed',
  trtStockWorkFromNotes({ tech_notes: 'Used to replace: X · Work done: Refurb' }) === 'Refurb');

console.log('[3] the label shown on screen');
check('a normal job shows exactly what it always did', techActivityWorkLabel({ work_done: 'REFURB', tech_notes: 'all good' }) === 'REFURB');
check('a job with no work type still says Not set', techActivityWorkLabel({ tech_notes: '' }) === 'Not set');
check('a TRT stock replacement now shows both facts',
  techActivityWorkLabel(note('Smith Chiro', 'Refurb')) === 'REPLACEMENT FOR APP NOT HERE (TRT Stock · Refurb)');

console.log('[4] against the REAL production rows');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
async function q(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 300));
  return j;
}
(async () => {
  const rows = await q(`SELECT request_id, work_done, tech_notes FROM service_requests WHERE voided IS NOT TRUE;`);
  const affected = rows.filter(r => trtStockWorkFromNotes(r));
  console.log('        rows checked:', rows.length, ' rows the fix changes:', affected.length);
  affected.forEach(r => console.log('          ' + r.request_id + '  ' + techActivityWorkLabel(r)));
  check('it finds exactly the 8 known TRT-stock-replacement jobs', affected.length === 8, affected.length + ' found');
  check('every one of them gains a real work label', affected.every(r => /\(TRT Stock · (Refurb|Repair|Repair \+ Refurb)\)$/.test(techActivityWorkLabel(r))));
  const unchanged = rows.filter(r => !trtStockWorkFromNotes(r));
  check('every other job in the system reads exactly as before',
    unchanged.every(r => techActivityWorkLabel(r) === (r.work_done || 'Not set')), unchanged.length + ' rows unchanged');
  console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

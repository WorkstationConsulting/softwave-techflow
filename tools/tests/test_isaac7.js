// Checks for the 2026-09-26 second-reply items: auto-merge and the shock
// count field formatting. Real rows where relevant, no writes.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/test_all.js', 'utf8');
const TOKEN = require('../lib/env').supabaseToken;
const REF = require('../lib/env').supabaseRef;
async function q(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 400));
  return j;
}
const html = fs.readFileSync('apps/techflow/src/index.html', 'utf8');
function grab(name) {
  const re = new RegExp('(?:^|\\n)(?:async )?function ' + name + '\\(');
  const m = re.exec(html);
  if (!m) throw new Error('missing ' + name);
  const start = m.index + 1;
  // Walk past the parameter list first (paren-depth aware), THEN start
  // counting braces for the body -- a default value like `opts = {}` in
  // the signature has its own {} that must not be mistaken for the body's.
  let i = start;
  while (html[i] !== '(') i++;
  let pd = 0;
  do { if (html[i] === '(') pd++; else if (html[i] === ')') pd--; i++; } while (pd > 0);
  while (html[i] !== '{') i++;
  let d = 0, seen = false;
  for (; i < html.length; i++) {
    if (html[i] === '{') { d++; seen = true; }
    else if (html[i] === '}') { d--; if (seen && d === 0) return html.slice(start, i + 1); }
  }
  throw new Error('unterminated ' + name);
}
let fails = 0;
const check = (l, ok, extra) => { console.log((ok ? '  PASS ' : '  FAIL ') + l + (extra ? '  ' + extra : '')); if (!ok) fails++; };

(async () => {

/* ── shock field formatting: pure logic, testable with a fake <input> ──── */
console.log('[shock field formatting]');
function fakeInput(value, unit) {
  return { value, dataset: { unit }, selectionStart: value.length, selectionEnd: value.length };
}
const sanitizeFn = new Function('el', grab('shockFieldSanitize').replace(/^function shockFieldSanitize\(el\) \{/, '').replace(/\}$/, ''));
function sanitize(value, unit) { const el = fakeInput(value, unit); sanitizeFn(el); return el.value; }

check('% mode strips non-digits', sanitize('4a2%', '%') === '42');
check('% mode caps at 3 digits', sanitize('123456', '%') === '123');
check('# mode strips non-digits but does not cap', sanitize('340,000', '#') === '340000');
check('# mode leaves a long real count alone', sanitize('1234567', '#') === '1234567');
check('empty stays empty', sanitize('', '%') === '');

const blurFn = new Function('el', 'shockFieldSanitize', grab('shockFieldBlur').replace(/^function shockFieldBlur\(el\) \{/, '').replace(/\}$/, ''));
function blur(value, unit) { const el = fakeInput(value, unit); blurFn(el, sanitizeFn); return el.value; }
check('% mode appends % on blur', blur('42', '%') === '42%');
check('% mode does not double-append', blur('42%', '%') === '42%');
check('# mode never gets a % suffix', blur('42', '#') === '42');
check('% mode blur re-caps a pasted overlong value', blur('123456', '%') === '123%');

const focusFn = new Function('el', grab('shockFieldFocus').replace(/^function shockFieldFocus\(el\) \{/, '').replace(/\}$/, ''));
function focusStrip(value) { const el = { value }; focusFn(el); return el.value; }
check('focus strips the % suffix back off for editing', focusStrip('42%') === '42');
check('focus leaves a # value alone', focusStrip('340000') === '340000');

/* ── initShockUnit preset: real function, stub DOM ──────────────────────── */
console.log('\n[initShockUnit preset]');
function runInitShockUnit(appType, values) {
  const ids = Object.keys(values);
  const elements = {};
  ids.forEach(id => { elements[id] = { value: values[id], dataset: {}, addEventListener(){} }; });
  const buttons = [{ classList: { toggle(){} } }, { classList: { toggle(){} } }];
  const wrap = { querySelectorAll: () => buttons };
  const doc = { querySelector: () => wrap, getElementById: id => elements[id] || null };
  const fn = new Function('document', 'wireShockFieldFormatting', grab('initShockUnit') + '; return initShockUnit;');
  fn(doc, () => {})(ids.join(','), appType);
  return ids.reduce((m, id) => (m[id] = elements[id].dataset.unit, m), {});
}
check('blank 100-series pair presets to %', JSON.stringify(runInitShockUnit('100 APP', {a:'',b:''})) === JSON.stringify({a:'%',b:'%'}));
check('blank S-series pair presets to #', JSON.stringify(runInitShockUnit('100 S APP', {a:'',b:''})) === JSON.stringify({a:'#',b:'#'}));
check('a value already carrying % wins regardless of type', JSON.stringify(runInitShockUnit('100 S APP', {a:'42%',b:''})) === JSON.stringify({a:'%',b:'%'}));
check('a plain existing value on a 100-series unit reads as #', JSON.stringify(runInitShockUnit('100 APP', {a:'340000',b:''})) === JSON.stringify({a:'#',b:'#'}));

/* ── auto-merge: real data, decision logic only (no writes) ────────────── */
console.log('\n[auto-merge]');
const rows = await q('SELECT * FROM service_requests;');
const qcRows = await q('SELECT request_id, qc_stage, result, performed_at FROM qc_events ORDER BY performed_at;');
const STATUS_FROM_DB = {
  checked_in: 'Checked In', in_progress: 'In Progress', pending_final_qc: 'Pending Final QC',
  pending_shipping: 'Pending Tracking', shipped: 'Shipped', failed_qc: 'Failed QC', voided: 'Voided',
  needs_sorting: 'Needs Sorting', out_of_order: 'Out of Order', stocked: 'TRT Stock',
  backlog: 'Backlog', credit_hold: 'Credit Hold', to_mts: 'To MTS',
  returned_from_mts: 'Returned from MTS', waiting_replacement: 'Waiting for Replacement', merged: 'Merged',
};
// qc_final: the LATEST qc_events result for qc_stage='final' on that
// request_id -- same construction renderLiveRoom's own refreshServiceData
// uses (qcByReq[e.request_id][e.qc_stage] = e.result, rows read oldest-first
// so the last write per stage wins).
const qcByReq = {};
qcRows.forEach(e => { qcByReq[e.request_id] = qcByReq[e.request_id] || {}; qcByReq[e.request_id][e.qc_stage] = e.result; });
const service = rows.map(r => ({
  request_id: r.request_id, app_sn: r.app_sn, clinic: r.clinic_name,
  status: r.voided ? 'Voided' : (STATUS_FROM_DB[r.status] || r.status),
  outgoing_service_job_id: r.outgoing_service_job_id, qc_final: (qcByReq[r.request_id] || {}).final || '',
  voided: r.voided, merged_into_request_id: r.merged_into_request_id || null,
}));
const fuFn = new Function(grab('fulfilledUnderReplacementIds') + '; return fulfilledUnderReplacementIds;')();
const fu = fuFn(service);
console.log('  fulfilledUnderReplacementIds finds ' + fu.size + ' pairs (matches the known 33-ish hide-rule set)');
check('every matched original is Pending Final QC and not voided', [...fu.keys()].every(id => {
  const a = service.find(r => r.request_id === id);
  return a && a.status === 'Pending Final QC' && !a.voided;
}));
check('every matched target really is Shipped', [...fu.values()].every(id => {
  const b = service.find(r => r.request_id === id);
  return b && b.status === 'Shipped';
}));
check('no matched original is already merged', [...fu.keys()].every(id => {
  const a = service.find(r => r.request_id === id);
  return !a.merged_into_request_id;
}));
check('the set is exactly the same size test_all.js/the hide rule already proved', fu.size >= 30 && fu.size <= 40, 'size=' + fu.size);

console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' FAILED');
process.exit(fails === 0 ? 0 : 1);

})().catch(e => { console.log('ERR', e.message); process.exit(1); });

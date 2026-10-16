// Behaviour checks for the five 2026-09-25 items, run against REAL production
// rows. Nothing here writes: mergeTickets' guard logic is exercised with a
// stubbed sb so the decision path is tested without touching the database.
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
const html = fs.readFileSync(process.argv[2] || 'apps/techflow/src/index.html', 'utf8');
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
  let d = 0, seen = false, end = -1;
  for (; i < html.length; i++) {
    if (html[i] === '{') { d++; seen = true; }
    else if (html[i] === '}') { d--; if (seen && d === 0) { end = i + 1; break; } }
  }
  return html.slice(start, end);
}
let fails = 0;
const check = (label, ok, extra) => { console.log((ok ? '  PASS ' : '  FAIL ') + label + (extra ? '  ' + extra : '')); if (!ok) fails++; };

(async () => {
  const rows = await q('SELECT * FROM service_requests;');
  console.log('[data] ' + rows.length + ' real tickets');

  const STATUS_FROM_DB = {
    checked_in: 'Checked In', in_progress: 'In Progress', pending_final_qc: 'Pending Final QC',
    pending_shipping: 'Pending Tracking', shipped: 'Shipped', failed_qc: 'Failed QC', voided: 'Voided',
    needs_sorting: 'Needs Sorting', out_of_order: 'Out of Order', stocked: 'TRT Stock',
    backlog: 'Backlog', credit_hold: 'Credit Hold', to_mts: 'To MTS',
    returned_from_mts: 'Returned from MTS', waiting_replacement: 'Waiting for Replacement', merged: 'Merged',
  };
  const service = rows.map(r => ({
    request_id: r.request_id, app_sn: r.app_sn, clinic: r.clinic_name, status: r.voided ? 'Voided' : (STATUS_FROM_DB[r.status] || r.status),
    work_done: r.work_done, replacement_sn: r.replacement_sn, voided: r.voided,
    merged_into_request_id: r.merged_into_request_id || null, technician: r.technician,
  }));

  /* ── the Typo guard ─────────────────────────────────────────────────── */
  console.log('\n[typo: serial correction]');
  const sandbox = {
    APP: { data: { service }, session: { user_id: 'u1', name: 'Leithan' } },
    toasts: [],
    document: { getElementById: (id) => sandbox._fields[id] || null },
    _fields: {},
  };
  sandbox.toast = (m) => sandbox.toasts.push(m);
  const typoFn = new Function('APP', 'toast', 'document', 'sb', 'withRetry', 'friendlyError', 'logAudit',
    'closeModal', 'refreshServiceData', 'renderAdmin', 'finalQcFailBusy',
    grab('applyFinalQcSerialTypo') + '; return applyFinalQcSerialTypo;');
  let wrote = false;
  const sbStub = { from: () => { wrote = true; return { insert: async () => ({}), update: () => ({ eq: () => ({ eq: () => ({ select: async () => ({ data: [{}] }) }), select: async () => ({ data: [{}] }) }) }), select: () => ({ eq: () => ({ is: async () => ({ data: [] }) }) }) }; } };
  const mkRun = (fields) => {
    sandbox._fields = { fqTypoSn: { value: fields.sn, focus() {} }, confirmFinalQcFailBtn: { disabled: false, textContent: '' } };
    const fn = typoFn(sandbox.APP, sandbox.toast, sandbox.document, sbStub, f => f(), (e, m) => m, async () => {}, () => {}, async () => {}, () => {}, false);
    return fn(fields.r || live, fields.reason || 'transposed digits');
  };
  const live = service.find(r => r.status === 'Pending Final QC' && r.app_sn);

  sandbox.toasts = []; wrote = false;
  await mkRun({ sn: '' });
  check('blank serial is refused and writes nothing', !wrote && /Enter the corrected serial/.test(sandbox.toasts[0] || ''), sandbox.toasts[0]);

  sandbox.toasts = []; wrote = false;
  await mkRun({ sn: live.app_sn });
  check('unchanged serial is refused', !wrote && /same serial/.test(sandbox.toasts[0] || ''), sandbox.toasts[0]);

  // a serial that really belongs to another open ticket
  const other = service.find(r => r.request_id !== live.request_id && !r.voided && r.status !== 'Shipped' && r.app_sn && r.app_sn !== live.app_sn);
  sandbox.toasts = []; wrote = false;
  await mkRun({ sn: other.app_sn });
  check('a serial already on another open ticket is refused', !wrote && /already on/.test(sandbox.toasts[0] || ''), sandbox.toasts[0]);

  // a genuinely free serial goes through
  sandbox.toasts = []; wrote = false;
  await mkRun({ sn: 'OP155999999' });
  check('a free serial is accepted and does write', wrote && /Serial corrected to OP155999999/.test(sandbox.toasts.join(' ')), sandbox.toasts[0]);

  /* ── the merge guards ───────────────────────────────────────────────── */
  console.log('\n[merge]');
  const mergeFn = new Function('APP', 'toast', 'sb', 'withRetry', 'friendlyError', 'logAudit', 'refreshServiceData',
    grab('mergeTickets') + '; return mergeTickets;');
  let mergeWrote = false;
  const sbMerge = { from: () => { mergeWrote = true; return { insert: async () => ({}), update: () => ({ eq: () => ({ eq: () => ({ not: () => ({ select: async () => ({ data: [{ request_id: 'x' }] }) }) }) }) }) }; } };
  const runMerge = (a, b, reason) => mergeFn(sandbox.APP, sandbox.toast, sbMerge, f => f(), (e, m) => m, async () => {}, async () => {}).call(null, a, b, reason);
  const shipped = service.find(r => r.status === 'Shipped');
  const pending = service.find(r => r.status === 'Pending Final QC');

  sandbox.toasts = []; mergeWrote = false;
  check('a ticket cannot merge into itself', await runMerge(pending.request_id, pending.request_id, 'x') === false && !mergeWrote, sandbox.toasts[0]);

  sandbox.toasts = []; mergeWrote = false;
  check('a SHIPPED ticket cannot be merged away', await runMerge(shipped.request_id, pending.request_id, 'x') === false && !mergeWrote, sandbox.toasts[0]);

  sandbox.toasts = []; mergeWrote = false;
  check('an unknown target is refused', await runMerge(pending.request_id, 'SW-000000', 'x') === false && !mergeWrote, sandbox.toasts[0]);

  sandbox.toasts = []; mergeWrote = false;
  check('no reason means no merge', await runMerge(pending.request_id, shipped.request_id, '') === false && !mergeWrote, sandbox.toasts[0]);

  sandbox.toasts = []; mergeWrote = false;
  const ok = await runMerge(pending.request_id, shipped.request_id, 'shipped under the replacement');
  check('a real stranded ticket CAN merge into the ticket that shipped it', ok === true && mergeWrote, sandbox.toasts.join(' '));

  /* ── the Electrical Safety rule ─────────────────────────────────────── */
  console.log('\n[electrical safety backfill]');
  // the rule now leans on the 100% helper, so it has to come along
  const esFn = new Function('APP', 'sb', grab('isExplicitlyFullShotCount') + grab('replacementSnNeedsElecBackfill') + '; return replacementSnNeedsElecBackfill;');
  const esNoRecord = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: [] }) }) }) }) }) }) };
  const esWithRecord = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: [{ form_snapshot: { elecTest: ['0.12', '', '', '', ''] } }] }) }) }) }) }) }) };
  const run = (sn, sbx) => esFn(sandbox.APP, sbx)(sn);

  check('a serial nobody uses as a replacement is not blocked', await run('OP155999999', esNoRecord) === false);

  const replUsed = service.find(r => r.replacement_sn && service.some(s =>
    (s.app_sn || '') === r.replacement_sn && ['REFURB', 'REPAIR-REFURB'].includes((s.work_done || '').toUpperCase())));
  if (replUsed) {
    check('a refurbished replacement serial with no §10 on record IS blocked',
      await run(replUsed.replacement_sn, esNoRecord) === true, replUsed.replacement_sn);
    check('the same serial WITH a §10 reading is not blocked',
      await run(replUsed.replacement_sn, esWithRecord) === false, replUsed.replacement_sn);
  } else { check('found a refurbished replacement serial to test', false); }

  const replNeverWorked = service.find(r => r.replacement_sn && !service.some(s =>
    (s.app_sn || '') === r.replacement_sn && ['REFURB', 'REPAIR-REFURB'].includes((s.work_done || '').toUpperCase())));
  if (replNeverWorked) {
    check('a replacement serial that was never refurbished is NOT blocked ("already at 100%")',
      await run(replNeverWorked.replacement_sn, esNoRecord) === false, replNeverWorked.replacement_sn);
  }

  // how many real serials this rule would actually stop today
  const replSerials = [...new Set(service.filter(r => !r.voided && r.replacement_sn).map(r => r.replacement_sn.trim().toUpperCase()))];
  let wouldBlock = 0;
  for (const s of replSerials) if (await run(s, esNoRecord) === true) wouldBlock++;
  console.log('       replacement serials in use: ' + replSerials.length + ' — the rule would require a backfill on ' + wouldBlock + ' of them (assuming no §10 on record)');

  console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' FAILED');
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

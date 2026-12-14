// Rule: a voided billing line is not billable in the accounting export, unless the job was properly finished again AFTER the void (the database never
// makes a second line for a job, so otherwise that work could never be billed). Every other row is untouched. Real rows, read-only.
const path = require('path'); const env = require('../lib/env');
const q = async (sql) => { const r = await (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json(); if (!Array.isArray(r)) throw new Error(JSON.stringify(r)); return r; };
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const jobs = await q('select * from service_requests'), lines = await q('select * from billing_entries');
  const qcs = await q('select request_id, qc_stage, result from qc_events order by performed_at'), users = await q('select user_id, name from users');
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.route(/supabase\.co/, r => r.abort()); await pg.goto(require('url').pathToFileURL(file).href, { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(({ jobs, lines, qcs, users }) => {
    APP.data.users = users;
    const lineBy = {}; lines.forEach(b => { lineBy[b.request_id] = b; });
    const qcBy = {}; qcs.forEach(e => { if (e.qc_stage === 'final') (qcBy[e.request_id] = {}).final = e.result; });
    const load = (j, b) => { const m = mapServiceRow(j, qcBy[j.request_id] || {}); if (b) applyBillingFields(m, b); return m; };
    const ready = (m) => { APP.data.service = [m]; return getAccountingRows('', '', 'qc').filter(x => x.billing_status === 'READY').length; };
    const out = { voided: 0, wrong: [], cases: {} };
    jobs.forEach(j => { const b = lineBy[j.request_id]; if (!b || !b.voided || j.voided) return; out.voided++; const m = load(j, b); if (billingCancelled(m) && ready(m)) out.wrong.push(j.app_sn + ' ' + j.status); });
    // one real voided line, replayed through what can happen to its job next
    const b = lines.find(x => x.voided && jobs.some(j => j.request_id === x.request_id && !j.voided));
    if (b) {
      const j = jobs.find(x => x.request_id === b.request_id), at = (ms) => new Date(Date.parse(b.voided_at) + ms).toISOString();
      const run = (status, done, qc) => { const m = load(Object.assign({}, j, { status, work_completed_at: done }), b); m.qc_final = qc || ''; return ready(m) > 0; };
      out.cases = { openJob: run('in_progress', null), doneBeforeVoid: run('shipped', at(-3600e3), 'pass'), waitingQc: run('pending_final_qc', at(3600e3)), passedAgain: run('shipped', at(3600e3), 'pass'), stockedAgain: run('stocked', at(3600e3)), putBack: run('checked_in', at(3600e3)) };
      const clean = load(Object.assign({}, j, { status: 'shipped', work_completed_at: at(3600e3) }), Object.assign({}, b, { voided: false })); clean.qc_final = 'pass'; out.cases.neverVoided = ready(clean) > 0;
    }
    return out;
  }, { jobs, lines, qcs, users });
  await br.close();
  ok(!r.wrong.length, 'no live job with a cancelled line is exported as READY (' + r.voided + ' live voided line(s))' + (r.wrong.length ? ': ' + r.wrong.join(', ') : ''));
  const want = { openJob: false, doneBeforeVoid: false, waitingQc: false, putBack: false, passedAgain: true, stockedAgain: true, neverVoided: true };
  if (r.voided) Object.keys(want).forEach(k => ok(r.cases[k] === want[k], k + ': billable = ' + r.cases[k]));
  ok(!errs.length, 'no page errors ' + errs.join('|'));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

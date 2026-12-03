// One card for a TRT Stock replacement, and swapping a unit after Final QC (12/03/2026). Off unless ?onecard=1. Made-up names; every write is stubbed.
// Run: node tools/tests/test_one_card_replacement.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const url = 'file:///' + file.split(path.sep).join('/');
  const errs = [];
  const open = async (q) => { const pg = await br.newPage(); pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); }); await pg.route(/supabase\.co/, r => r.abort()); await pg.goto(url + q, { waitUntil: 'load' }); await pg.waitForTimeout(1200); return pg; };
  const off = await open('');
  const o0 = await off.evaluate(() => ({ opt: /send_to_clinic/.test(outcomeOptionsHtml('', true)), swap: canSwapUnit({ status: 'In Progress', clinic: 'Zz', replacement_sn: 'X', qc_final_ever_failed: true }) }));
  ok(!o0.opt && !o0.swap, 'switched off: no new outcome and no swap button');
  const pg = await open('?onecard=1');
  const r = await pg.evaluate(async () => {
    const o = {}, toasts = []; window.toast = (m) => toasts.push(String(m)); const realApi = window.api;
    APP.session = { user_id: 't1', name: 'Cal', role: 'tech', view_only: false };
    o.opts = outcomeOptionsHtml('', true); o.clinicOpts = /send_to_clinic/.test(outcomeOptionsHtml('', false));
    const job = (id, x) => Object.assign({ request_id: id, app_sn: '', replacement_sn: '', clinic: 'Zz Clinic ' + id, status: 'Checked In', technician: '', app_type: '500 S APP', tech_notes: '', voided: false }, x);
    const stock = job('S', { clinic: 'TRT Stock', app_sn: 'OP155S990001', status: 'In Progress', technician: 'Cal' });
    const list = [stock, job('A', { app_sn: 'OP155S990002' }), job('B', { status: 'Waiting for Replacement' }), job('C', { status: 'In Progress', technician: 'Cal' }),
      job('D', { status: 'In Progress', technician: 'Someone' }), job('E', { replacement_sn: 'OP155S990009' }), job('F', { app_type: '100 APP' }), job('G', { status: 'Shipped' })];
    APP.data.service = list; o.cands = oneCardClinicJobs(stock, '500 S APP').map(x => x.request_id).sort().join('');
    let dbRow = { status: 'checked_in', replacement_sn: null, voided: false }, used = [], stockOk = true; const calls = [], writes = [];
    sb.from = (tbl) => { let single = false, upd = null; const q = new Proxy(function () {}, { get: (_, k) => { if (k === 'then') return (res) => res({ data: upd ? [{ request_id: 'x' }] : single ? dbRow : (tbl === 'billing_entries' ? [] : used), error: null }); if (k === 'maybeSingle') return () => { single = true; return q; }; if (k === 'update' || k === 'insert') return (v) => { upd = v; writes.push({ tbl, v }); return q; }; return () => q; }, apply: () => q }); return q; };
    window.completeInternalStock = async (id) => { calls.push('stock'); if (stockOk) list[0].status = 'TRT Stock'; };
    window.api = async (a, p) => { calls.push(a); o.params = p; return { status: 'Pending Final QC', replacement_sn: p.replacement_sn }; };
    const run = async (cid) => { calls.length = 0; toasts.length = 0; list[0].status = 'In Progress'; const res = await sendToClinic('S', cid, '500 S APP'); return { res, calls: calls.join(','), t: toasts.join('|') }; };
    o.good = await run('A'); o.goodParams = o.params;
    dbRow = { status: 'checked_in', replacement_sn: 'OP155S990777', voided: false }; o.changed = await run('A');
    dbRow = { status: 'checked_in', replacement_sn: null, voided: false }; used = [{ request_id: 'Z', clinic_name: 'Zz Other' }]; o.taken = await run('A');
    used = []; stockOk = false; o.stockFail = await run('A'); stockOk = true;
    window.api = async () => { calls.push('update_status'); return null; }; o.secondFail = await run('A');
    window.api = async (a, p) => { calls.push(a); return { status: 'Pending Final QC', replacement_sn: p.replacement_sn }; };
    const both = await Promise.all([sendToClinic('S', 'A', '500 S APP'), sendToClinic('S', 'A', '500 S APP')]); o.double = both.filter(Boolean).length;
    // swap
    window.restoreWronglyUsedUnit = async () => ({ restored: true, message: 'back' }); let cond = ''; window.advanceStockCondition = async (s, c) => { cond = c; }; window.refreshServiceData = async () => {}; window.renderActiveJobs = () => {}; window.prompt = () => 'motor noise';
    APP.data.service = [job('H', { status: 'In Progress', technician: 'Cal', replacement_sn: 'OP155S990005', tech_notes: 'Sent back from Final QC by Eve: noise' })];
    writes.length = 0; o.canSwap = canSwapUnit(APP.data.service[0]); await useDifferentUnit('H');
    o.swap = writes.filter(w => w.tbl === 'service_requests').map(w => w.v)[0]; o.cond = cond;
    window.restoreWronglyUsedUnit = async () => ({ restored: false, message: 'used again' }); writes.length = 0; await useDifferentUnit('H'); o.noWrite = writes.length === 0;
    return o;
  });
  ok(/send_to_clinic[^>]*>Service complete - Send to Clinic/.test(r.opts) && /Back to Stock/.test(r.opts) && !r.clinicOpts, 'switched on: the new outcome is added to stock cards only, the others stay');
  ok(r.cands === 'ABC', 'only open clinic jobs with no replacement, same series, not someone else’s: ' + r.cands);
  ok(r.good.res && r.good.calls === 'stock,update_status', 'stock step then clinic step: ' + r.good.calls);
  ok(r.goodParams.work_done === 'REPLACEMENT' && r.goodParams.status === 'Done' && r.goodParams.replacement_sn === 'OP155S990001' && r.goodParams.outgoing_service_job_id === 'S', 'the clinic job is saved like a hand-entered replacement');
  ok(!r.changed.res && r.changed.calls === '' && !r.taken.res && r.taken.calls === '', 'a changed clinic job or a unit already promised saves nothing');
  ok(!r.stockFail.res && r.stockFail.calls === 'stock', 'if the stock step fails the clinic job is not touched');
  ok(/NOT sent/.test(r.secondFail.t), 'if the clinic step fails the person is told what was and was not saved');
  ok(r.double === 1, 'a double press runs once');
  ok(r.canSwap && r.swap && r.swap.replacement_sn === null && /OP155S990005 not sent: motor noise/.test(r.swap.tech_notes) && r.cond === 'needs_work', 'swap: old unit to Needs Work, serial cleared, reason kept');
  ok(r.noWrite, 'swap changes nothing if the old unit cannot be put back');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

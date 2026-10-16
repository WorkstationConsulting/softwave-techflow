// "Return to Ready Queue" must not reset a job that already went to Final QC without a plain warning, and must refuse one that is in Final QC. Writes are stubbed. Optional argv[2] = file.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async () => {
    const out = {}; window.toast = (m) => out.lastToast = m; window.renderActiveJobs = () => {}; window.renderReadyQueue = () => {};
    APP.session = { user_id: 'u1', name: 'John', initials: 'J', role: 'tech', colorIdx: 0 };
    const mk = (id, o) => Object.assign(mapServiceRow({ request_id: id, app_sn: 'OP155S99' + id.slice(-4), clinic_name: 'ZZ GUARD', swid: 99999, status: 'in_progress', technician: 'u1', work_done: 'REFURB', app_type: 'OP155S', checked_in_at: '2026-10-01T15:00:00Z', voided: false, priority: 'regular' }, {}), o);
    APP.data.service = [mk('SW-G001'), mk('SW-G002', { work_completed_at: '2026-10-05T14:23:00Z' }), mk('SW-G003', { status: 'Pending Final QC', work_completed_at: '2026-10-05T14:23:00Z' })];
    let calls = []; window.api = async (n, p) => { calls.push(n + ':' + p.request_id); return { ok: true }; };
    let msgs = []; let answers = [];
    window.confirm = (m) => { msgs.push(m); return answers.length ? answers.shift() : true; };
    // never sent to Final QC: one plain confirm, goes through, as before
    answers = [true]; await returnToReadyQueue('SW-G001', 'OP155S990001'); out.plain = { msgs: msgs.slice(), calls: calls.slice() }; msgs = []; calls = [];
    // already sent once: the warning first. Cancel on it: nothing happens
    answers = [false]; await returnToReadyQueue('SW-G002', 'OP155S990002'); out.warnCancel = { msgs: msgs.slice(), calls: calls.slice() }; msgs = []; calls = [];
    // warning accepted, then the usual confirm accepted: goes through
    answers = [true, true]; await returnToReadyQueue('SW-G002', 'OP155S990002'); out.warnOk = { n: msgs.length, calls: calls.slice(), first: msgs[0] }; msgs = []; calls = [];
    // in Final QC right now: refused, no prompt, no call
    answers = [true]; await returnToReadyQueue('SW-G003', 'OP155S990003'); out.inQc = { msgs: msgs.slice(), calls: calls.slice(), toast: out.lastToast };
    return out;
  });
  ok(r.plain.msgs.length === 1 && /Return OP155S990001 to the Ready Queue/.test(r.plain.msgs[0]) && r.plain.calls.length === 1, 'a job that never went to Final QC: the same single confirm as before, then it returns');
  ok(r.warnCancel.msgs.length === 1 && /already sent to Final QC on 2026-10-05/.test(r.warnCancel.msgs[0]) && /Transfer to Final QC/.test(r.warnCancel.msgs[0]) && r.warnCancel.calls.length === 0, 'a job already sent to Final QC once: a plain warning first, and Cancel changes nothing');
  ok(r.warnOk.n === 2 && r.warnOk.calls.length === 1, 'if they really mean it, two confirms and then it returns');
  ok(r.inQc.msgs.length === 0 && r.inQc.calls.length === 0 && /already in Final QC/.test(r.inQc.toast || ''), 'a job that is in Final QC right now is refused with no change: ' + JSON.stringify(r.inQc.toast));
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

// Isaac 2026-12-09: (1) the system's own notes ("Came from X", "Internal unit: ... never went out") are left out of the accounting export, the tech's own words stay;
// (2) real work on a unit with no serial cannot pass Final QC (SW-4561 Innate Technologies); a replacement with a serial, a normal job, and a failed QC are unaffected.
const path = require('path');
const env = require('../lib/env');
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const page = await b.newPage(); const errs = []; page.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await page.route(/supabase\.co/, r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.goto('file:///' + path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html')).replace(/\\/g, '/'), { waitUntil: 'load' }); await page.waitForTimeout(1300);
  const r = await page.evaluate(async () => {
    const o = {};
    const dot = '\u00b7';
    o.clean = {
      came: exportNoteClean('This is a return demo 350 app | Came from Apollo Wave'),
      cameOnly: exportNoteClean('Came from Apollo Wave'),
      mid: exportNoteClean('a | Came from X | b'),
      internal: exportNoteClean('Internal unit: it passed Final QC for Advanced Wellness Center (SRV-260909-0543-R01) but never went out.'),
      internalTyped: exportNoteClean('Please overnight ' + dot + ' Internal unit: it passed Final QC for Advanced Wellness Center (SRV-260909-0543-R01) but never went out.'),
      autoReturn: exportNoteClean('Replaced sensor | Returned to TRT Stock from Aceso PT ' + dot + ' replaced by OP155S003467'),
      typedReturn: exportNoteClean('Returned to TRT Stock from CAM Massage - Replaced Pressure Sensor - added oil'),
      plain: exportNoteClean('loose hose'), nul: exportNoteClean(null),
    };
    // the stored row keeps its notes; only the export cell changes
    const sr = mapServiceRow({ request_id: 'X1', app_sn: 'OP155S003467', clinic_name: 'ZZ CLINIC', swid: 1, status: 'shipped', work_done: 'REFURB', app_type: '100 S APP', check_in_notes: 'refurb | Came from Apollo Wave', tech_notes: 'fixed', checked_in_at: '2026-12-02T15:00:00Z', voided: false, priority: 'regular' }, {});
    const row = accountingRowFields(sr);
    o.cell = row.check_in_notes; o.stored = sr.check_in_notes;
    o.pred = { chk: jobWorkedWithoutSerial({ work_done: 'CHECKED/CLEANED', app_sn: '', replacement_sn: '' }), refurb: jobWorkedWithoutSerial({ work_done: 'REFURB', app_sn: null, replacement_sn: null }),
      withSn: jobWorkedWithoutSerial({ work_done: 'CHECKED/CLEANED', app_sn: 'OP155S003467', replacement_sn: '' }), repl: jobWorkedWithoutSerial({ work_done: 'REPLACEMENT FOR APP NOT HERE', app_sn: '', replacement_sn: 'OP155S003467' }),
      replSnOnly: jobWorkedWithoutSerial({ work_done: 'REPAIR', app_sn: '', replacement_sn: 'OP155S003467' }), none: jobWorkedWithoutSerial(null) };
    const writes = []; let cur = null; const toasts = [];
    sb.from = (tb) => { const rec = { tb, op: null }; writes.push(rec); const chain = new Proxy(function () {}, { get(_, k) {
      if (k === 'then') return (res, rej) => Promise.resolve({ data: [cur], error: null }).then(res, rej);
      if (k === 'single' || k === 'maybeSingle') return () => Promise.resolve({ data: cur, error: null });
      return (...a) => { if (['update', 'insert', 'delete', 'upsert'].includes(k)) rec.op = k; return chain; }; } }); return chain; };
    window.toast = (m) => toasts.push(String(m)); APP.session = { user_id: 'u1', name: 'Leithan', role: 'tech', view_only: false, can_final_qc: true };
    const run = async (row, result) => { cur = row; APP.data.service = [mapServiceRow(Object.assign({ checked_in_at: '2026-12-02T15:00:00Z', swid: 1, voided: false, app_type: '100 S APP', priority: 'regular' }, row), {})]; writes.length = 0; toasts.length = 0; let res; try { res = await api('final_qc', { request_id: row.request_id, result, reason: 'x', tracking: '1Z9' }); } catch (e) { res = 'ERR ' + e; } return { res, toasts: toasts.slice(), dbWrites: writes.filter(w => w.op).map(w => w.tb + ':' + w.op) }; };
    o.noSn = await run({ request_id: 'Q1', app_sn: null, clinic_name: 'ZZ CLINIC', work_done: 'CHECKED/CLEANED', replacement_sn: null, status: 'pending_final_qc', entry_source: 'ad_hoc', tech_notes: '' }, 'pass');
    o.withSn = await run({ request_id: 'Q2', app_sn: 'OP155S003467', clinic_name: 'ZZ CLINIC', work_done: 'CHECKED/CLEANED', replacement_sn: null, status: 'pending_final_qc', entry_source: 'ad_hoc', tech_notes: '' }, 'pass');
    return o;
  });
  const c = r.clean;
  ok(c.came === 'This is a return demo 350 app' && c.cameOnly === '' && c.mid === 'a | b', '"Came from X" is removed from the export note: ' + JSON.stringify([c.came, c.cameOnly, c.mid]));
  ok(c.internal === '' && c.internalTyped === 'Please overnight', 'the "never went out" sentence is removed, a person\'s own words stay: ' + JSON.stringify([c.internal, c.internalTyped]));
  ok(c.autoReturn === 'Replaced sensor' && c.typedReturn.startsWith('Returned to TRT Stock from CAM Massage'), 'the automatic "Returned to TRT Stock from" tag goes, a tech\'s typed sentence stays: ' + JSON.stringify([c.autoReturn, c.typedReturn]));
  ok(c.plain === 'loose hose' && c.nul === '', 'plain notes and empty notes are unchanged');
  ok(r.cell === 'refurb' && /Came from Apollo Wave/.test(r.stored), 'the export cell is cleaned but the stored note is untouched: cell=' + r.cell + ' stored=' + r.stored);
  ok(r.pred.chk && r.pred.refurb && !r.pred.withSn && !r.pred.repl && !r.pred.replSnOnly && !r.pred.none, 'only real work with neither serial counts as "no serial"');
  ok(r.noSn.res === null && r.noSn.toasts.some(t => /no serial number/.test(t)) && !r.noSn.dbWrites.length, 'a pass on a job with no serial is refused with a message and nothing is written: ' + JSON.stringify(r.noSn));
  ok(r.withSn.toasts.every(t => !/no serial number/.test(t)) && r.withSn.dbWrites.some(w => /qc_events:insert/.test(w)), 'a job with a serial passes as before: ' + JSON.stringify(r.withSn));
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();

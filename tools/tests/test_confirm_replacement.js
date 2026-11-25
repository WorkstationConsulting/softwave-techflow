// Confirm-the-unit step (Isaac 2026-11-11): saving a NEW replacement serial on a clinic order shows what the unit is and asks "is this the one?". Cancel saves nothing; an unchanged serial is not asked again.
// Runs the real saveInlineUpdate with the server stubbed. node tools/tests/test_confirm_replacement.js [file]
const path = require('path'); const env = require('../lib/env');
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage({ viewport: { width: 1400, height: 1200 } }); const errs = []; pg.on('pageerror', e => errs.push(String(e.message)));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  await pg.evaluate(() => { window.confirmCompletionPreview = async () => true; });   // the completion preview itself is tested in test_completion_preview.js
  const r = await pg.evaluate(async () => {
    APP.data.users = [{ user_id: 'u1', name: 'Tech One', initials: 'T1', role: 'admin', active: true }]; APP.session = { user_id: 'u1', name: 'Tech One', initials: 'T1', role: 'admin', colorIdx: 0, view_only: false };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show'); buildNav(); window.toast = (m) => (window.__t = window.__t || []).push(m);
    const row = (o) => { const m = mapServiceRow(Object.assign({ request_id: 'SW-ZZ00', app_sn: 'OP155S990000', clinic_name: 'ZZ Clinic & Co', swid: 99999, status: 'in_progress', technician: 'u1', work_done: 'REPLACEMENT', app_type: 'OP155S', checked_in_at: new Date().toISOString(), voided: false, priority: 'regular' }, o), {}); m.technician = 'Tech One'; return m; };
    APP.data.service = [row({ request_id: 'SW-ZZ01' }), row({ request_id: 'SW-ZZ02', app_sn: 'OP155S990020', replacement_sn: 'OP155S990013', replacement_app_type: 'OP155S' }),
      row({ request_id: 'SW-ZS1', app_sn: 'OP155S990011', clinic_name: 'TRT Stock', swid: 0, status: 'stocked', work_done: 'REFURB', work_completed_at: '2026-11-10T15:00:00Z', technician: 'u1', checked_in_at: '2026-11-08T10:00:00Z' }),
      row({ request_id: 'SW-ZS2', app_sn: 'OP155S990012', clinic_name: 'TRT Stock', swid: 0, status: 'stocked', work_done: 'CHECKED/CLEANED', work_completed_at: '2026-11-10T16:00:00Z', technician: 'u1', checked_in_at: '2026-11-09T10:00:00Z' })];
    APP.data.stockState = { OP155S990011: { condition: 'ready' }, OP155S990012: { condition: 'ready' } }; APP.data.workTypes = ['REPLACEMENT', 'REPAIR', 'REFURB'];
    const out = {}; out.summary = replacementSerialSummary('op155s990011'); out.unknown = replacementSerialSummary('OP155S999999');
    const prompts = []; let answer = false; window.confirm = (m) => { prompts.push(m); return answer; }; window.confirmLines = async (t, lines) => { prompts.push(lines.join(String.fromCharCode(10))); return answer; }; const calls = []; window.api = async (n, p) => { calls.push([n, p && p.replacement_sn]); return n === 'list_ready_queue' ? [] : { status: 'ok', request_id: p && p.request_id }; };
    goTo('mywork'); renderActiveJobs(); const el = (i) => document.getElementById(i); const setv = (i, v) => { const e = el(i); if (e) { e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); } };
    const attempt = async (id, sn) => { prompts.length = 0; calls.length = 0; window.__t = []; setv('jt-' + id, '350 S APP'); setv('jw-' + id, 'REPLACEMENT'); setv('jrsn-' + id, sn); setv('jrat-' + id, '350 S APP'); try { await saveInlineUpdate(id, false); } catch (e) { out.err = String(e.message); } return { prompts: prompts.slice(), saved: calls.some(c => c[0] === 'update_status'), toasts: (window.__t || []).slice() }; };
    answer = false; out.cancel = await attempt('SW-ZZ01', 'OP155S990011');
    answer = true; out.accept = await attempt('SW-ZZ01', 'OP155S990011');
    answer = true; out.unchanged = await attempt('SW-ZZ02', 'OP155S990013');
    answer = true; out.notReady = await attempt('SW-ZZ01', 'OP155S990099');
    return out; });
  await b.close();
  ok(/OP155S990011/.test(r.summary) && /in TRT Stock \(Ready\)/.test(r.summary) && /Last service: REFURB on/.test(r.summary), 'the summary names the unit, where it is and its last service: ' + JSON.stringify(r.summary));
  ok(/No job on file/.test(r.unknown), 'an unknown serial says so');
  const P = r.cancel.prompts[0] || '';
  ok(r.cancel.prompts.length === 1 && !r.cancel.saved, 'a new replacement serial shows ONE prompt; Cancel saves nothing');
  ok(/Replacement for ZZ Clinic & Co/.test(P) && /THE UNIT BEING SENT\nOP155S990011\nType: OP155S\nNow: in TRT Stock \(Ready\)\nLast service: REFURB on 2026-11-10/.test(P), 'part 1, the unit: type, where it is, last service');
  ok(/SERVICE HISTORY WILL SHOW\n  ZZ Clinic & Co \u00b7 REPLACEMENT \u00b7 replacement OP155S990011 \(replacing OP155S990000\)/.test(P), 'part 2, how the order will read in Service History (clinic, work done, the replacement and the unit it replaces)');
  ok(/THEN\n  OP155S990011 leaves TRT Stock \(its stock job SW-ZS1 is used for this order\)\n  the replacement goes to Final QC for ZZ Clinic & Co before it ships/.test(P) && /Is this the unit being sent\?/.test(P), 'part 3, what happens next (leaves stock, which stock job is used, goes to Final QC)');
  ok(r.accept.prompts.length === 1 && r.accept.saved, 'OK carries on and saves');
  ok(r.unchanged.prompts.length === 0 && r.unchanged.saved, 'a serial that was already saved on the order is not asked about again');
  ok(r.notReady.prompts.length === 0 && !r.notReady.saved, 'a serial that is not in TRT Stock is still refused first, with no confirmation prompt');
  const fs = require('fs'); const src = fs.readFileSync(file, 'utf8');
  ok(src.includes('confirmReplacementSerial(sr?.clinic, replacementSn, w, sr?.app_sn)') || src.includes('confirmReplacementSerial(sr?.clinic,replacementSn,w,sr?.app_sn)'), 'Quick Update has the same confirmation');
  ok(errs.length === 0 && !r.err, 'no page errors ' + errs.join(' | ') + (r.err || ''));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

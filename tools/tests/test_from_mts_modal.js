// Isaac/Taylor 2026-11-23: the From MTS check-in asks only "New App" or "Repair from MTS".
// New App -> check-in as Needs Sorting under clinic MTS, then moved to Returned from MTS (Held Units). Repair -> TRT Stock check-in under MTS (TRT Stock > Needs Work > From MTS). Never the "already replaced?" question. Writes are stubbed.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = (m) => { o.lastToast = m; }; window.confirm = () => true; window.renderAdmin = () => {}; window.renderMyWork = () => {};
    APP.session = { user_id: 'u1', name: 'Taylor', role: 'admin', view_only: false }; APP.data.service = [];
    let calls = []; window.api = async (action, p) => { calls.push({ action, p }); return { request_id: 'SW-TEST', ...p }; };
    const fill = (pre) => { const set = (id, v) => { const e = document.getElementById(pre + id); if (e) e.value = v; }; set('Sn', 'OP155S009999'); set('Type', '100 APP'); set('Clinic', ''); set('Doctor', ''); set('Email', ''); set('Notes', ''); };
    const shown = id => document.getElementById(id).classList.contains('show');
    for (const [pre, fn] of [['ci', submitCheckIn], ['mwCi', submitCheckInMyWork]]) {
      fill(pre); calls = [];
      fn('rts', false, true); await new Promise(r => setTimeout(r, 50));
      o[pre + 'Asked'] = shown('mtsKindModal') && !shown('rtsReplacedModal') && calls.length === 0;
      mtsKindCancel(); o[pre + 'Cancel'] = calls.length === 0 && !shown('mtsKindModal');
      fill(pre); calls = [];
      fn('rts', false, true); await new Promise(r => setTimeout(r, 50)); mtsKindChoose('new'); await new Promise(r => setTimeout(r, 300));
      o[pre + 'New'] = calls.map(c => c.action + ':' + (c.p.dest || '') + ':' + (c.p.clinic || '') + ':' + (c.p.status || '') + ':' + (c.p.notes || ''));
      o[pre + 'NewToast'] = o.lastToast; o[pre + 'NoReplAsk'] = !shown('rtsReplacedModal');
      fill(pre); calls = [];
      fn('rts', false, true); await new Promise(r => setTimeout(r, 50)); mtsKindChoose('repair'); await new Promise(r => setTimeout(r, 300));
      o[pre + 'Repair'] = calls.map(c => c.action + ':' + (c.p.dest || '') + ':' + (c.p.clinic || '') + ':' + (c.p.status || '')); o[pre + 'RepairToast'] = o.lastToast; o[pre + 'NoReplAsk2'] = !shown('rtsReplacedModal');
    }
    return o;
  });
  for (const pre of ['ci', 'mwCi']) {
    ok(r[pre + 'Asked'], pre + ': From MTS asks New App / Repair only (no "already replaced" question, nothing saved yet)');
    ok(r[pre + 'Cancel'], pre + ': Cancel saves nothing');
    ok(JSON.stringify(r[pre + 'New']) === JSON.stringify(['check_in:needs_sorting:MTS::New app from MTS', 'update_status:::Returned from MTS:']) && r[pre + 'NoReplAsk'], pre + ': New App = Needs Sorting check-in under MTS, then Returned from MTS: ' + JSON.stringify(r[pre + 'New']));
    ok(JSON.stringify(r[pre + 'Repair']) === JSON.stringify(['check_in:rts:MTS:']) && r[pre + 'NoReplAsk2'], pre + ': Repair = TRT Stock check-in under MTS, nothing else: ' + JSON.stringify(r[pre + 'Repair']));
  }
  ok(/Held Units/.test(r.ciNewToast) && /Needs Work/.test(r.ciRepairToast), 'toasts say where each went: ' + r.ciNewToast + ' | ' + r.ciRepairToast);
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

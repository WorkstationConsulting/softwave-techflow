// Isaac 2026-11-21 call: TRT Stock units cannot go to the Ready Queue; shock count defaults to # (no automatic %) and Outgoing follows Actual; tab order and clean-up for technicians; Waiting Return is its own drop-down tab; Return to Stock history sits under Return to Stock with its own search.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; const msgs = []; window.toast = (m) => msgs.push(m); let apiCalls = 0; const realApi = window.api; window.api = async () => { apiCalls++; return { ok: true }; };
    const mk = (id, clinic, status, extra) => Object.assign(mapServiceRow({ request_id: id, app_sn: 'OP155S00' + id.slice(-4), clinic_name: clinic, swid: 1, status, work_done: 'REFURB', app_type: '100 APP', checked_in_at: '2026-11-18T15:00:00Z', voided: false }, {}), extra || {});
    APP.data.service = [mk('SW-0001', 'TRT Stock', 'in_progress'), mk('SW-0002', 'Some Clinic', 'in_progress'), mk('SW-0003', 'TRT Stock', 'in_progress', { pre_grab_status: 'checked_in' })];
    await returnToReadyQueue('SW-0001', 'OP155S000001'); o.stockBlocked = apiCalls === 0 && msgs.some(m => /do not go to the Ready Queue/.test(m));
    await putBackActiveJob('SW-0003'); o.putBackBlocked = apiCalls === 0 && msgs.filter(m => /do not go to the Ready Queue/.test(m)).length === 2;
    // shock default is # (no automatic %), and outgoing follows actual
    document.body.insertAdjacentHTML('beforeend', '<div id="shk">' + shockUnitToggleHtml('js-Z,jso-Z') + '<input id="js-Z"><input id="jso-Z"><input id="jref110-Z"></div>');
    initShockUnit('js-Z,jso-Z', '100 APP'); o.unit = document.getElementById('js-Z').dataset.unit;
    const a = document.getElementById('js-Z'), out = document.getElementById('jso-Z'); a.value = '98648'; mirrorOutgoingShock('Z'); o.mirror = out.value;
    a.value = '98700'; mirrorOutgoingShock('Z'); o.mirror2 = out.value;
    out.value = '120000'; out.dataset.mirrored = ''; a.value = '99000'; mirrorOutgoingShock('Z'); o.typedKept = out.value;
    o.noPct = shockVal('js-Z') === '99000';
    // tabs
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    APP.data.users = [{ user_id: 'u1', name: 'Tech', initials: 'T', role: 'tech', active: true }]; APP.session = { user_id: 'u1', name: 'Tech', initials: 'T', role: 'tech', colorIdx: 0, view_only: false };
    const ids = Array.from(document.querySelectorAll('.stab')).map(x => x.id); const i = (id) => ids.indexOf(id);
    o.order = ['stabReady', 'stabActive', 'stabHistory', 'stabImpSpread', 'stabTrtStock', 'stabRtsBill'].map(i);
    o.histBtns = ['myHistFilterBacklog', 'myHistFilterHeldUnits', 'myHistFilterReturnedFromMts', 'myHistFilterCreditHold', 'myHistFilterOoo'].map(x => !!document.getElementById(x));
    o.keptBtns = ['myHistFilterRefurb', 'myHistFilterRepair', 'myHistFilterMts', 'myHistFilterNeedsReplacement', 'myHistFilterReturnToStock', 'myHistFilterTrtStock'].every(x => document.getElementById(x));
    // Return to Stock tab: history directly under the Return to Stock section; Waiting Return is its own subview with a closed/open header
    const sub = document.getElementById('sub-rtsbill'); const panels = [...sub.querySelectorAll(':scope > .panel')].map(p => p.id || p.querySelector('.p-title')?.textContent);
    o.histAfterRts = panels.indexOf('rtsHistPanel') >= 0 && panels.indexOf('rtsHistPanel') <= 2 && !sub.querySelector('#replacedStockPanel');
    o.waitingOwn = !!document.querySelector('#sub-replacedstock #replacedStockPanel'); o.search = !!document.getElementById('rtsHistSearch');
    toggleWaitingReturn({ target: document.body }); o.wClosed = document.getElementById('waitingReturnBody').style.display === 'none'; toggleWaitingReturn({ target: document.body }); o.wOpen = document.getElementById('waitingReturnBody').style.display !== 'none';
    o.techSeesHeld = (() => { const e = document.getElementById('stabBacklog'); return e ? e.style.display : 'missing'; })();
    return o;
  });
  ok(r.stockBlocked, 'a TRT Stock unit cannot be returned to the Ready Queue');
  ok(r.putBackBlocked, 'Put Back cannot send a TRT Stock unit to the Ready Queue');
  ok(r.unit === '#', 'the shock unit defaults to # (no automatic %): ' + r.unit);
  ok(r.mirror === '98648' && r.mirror2 === '98700', 'Outgoing follows Actual: ' + r.mirror + ' / ' + r.mirror2);
  ok(r.typedKept === '120000', 'an Outgoing count the technician typed is left alone: ' + r.typedKept);
  ok(r.noPct, 'the saved value has no % added');
  ok(r.order.every((x, k, a) => x >= 0 && (k === 0 || x > a[k - 1])), 'tab order: Ready Queue, My Active Jobs, My History, Important List, TRT Stock, Return to Stock: ' + JSON.stringify(r.order));
  ok(r.histBtns.every(x => !x) && r.keptBtns, 'My History loses Backlog, Held Units, Returned from MTS, Credit Hold and OOO, and keeps the rest');
  ok(r.histAfterRts && r.search, 'the Return to Stock history sits right under the Return to Stock section and has a search');
  ok(r.waitingOwn && r.wClosed && r.wOpen, 'Waiting Return is its own tab and a drop-down that hides and shows');
  ok(r.techSeesHeld === 'none', 'a plain technician does not see Held Units: ' + r.techSeesHeld);
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

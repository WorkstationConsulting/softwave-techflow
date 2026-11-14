// TRT Stock list (Isaac 2026-11-14): admins can tick Ready units and move them to Needs Work/Review in one go. Nobody else sees the boxes. Nothing moves until confirmed; only the ticked Ready units change.
// node tools/tests/test_trt_stock_select.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async () => {
    const out = {}; const toasts = []; window.toast = (m) => toasts.push(String(m)); window.logAudit = async () => {};
    const host = document.createElement('div'); host.innerHTML = '<div id="trtStockList"></div><span id="trtStockCount"></span><input id="trtStockSearch"><select id="trtStockConditionFilter"><option value=""></option></select>'; document.body.appendChild(host);
    const mk = (id, sn, clinic) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: clinic, swid: 0, status: 'stocked', work_done: 'REFURB', app_type: '100 APP', checked_in_at: '2026-11-10T10:00:00Z', voided: false }, {});
    APP.data.service = [mk('SW-S1', 'OP155990001', 'TRT Stock'), mk('SW-S2', 'OP155990002', 'TRT Stock'), mk('SW-S3', 'OP155990003', 'TRT Stock'), mk('SW-S4', 'OP155990004', 'TRT Stock')];
    const state = { OP155990001: 'ready', OP155990002: 'ready', OP155990003: 'needs_work', OP155990004: 'ready' };
    const setState = () => { APP.data.stockState = {}; Object.entries(state).forEach(([sn, c]) => { APP.data.stockState[sn] = { app_sn: sn, condition: c }; }); }; setState();
    window.__updates = []; sb.from = (t) => { const q = new Proxy({}, { get: (_, k) => { if (k === 'then') return (res) => res({ data: [{ stock_record_id: 'r-' + t }], error: null }); if (k === 'update') return (o) => { window.__updates.push([t, o]); return q; }; return () => q; } }); return q; };
    // the real advanceStockCondition would hit the database; keep its effect on our fake state
    window.advanceStockCondition = async (sn, cond) => { state[sn] = cond; window.__updates.push(['advance', sn, cond]); };
    window.refreshServiceData = async () => { setState(); };
    for (const role of ['tech', 'admin']) {
      APP.session = { user_id: 'u-' + role, name: role, initials: 'X', role, colorIdx: 0, view_only: false };
      renderTrtStockTab(); const html = document.getElementById('trtStockList').innerHTML;
      out[role] = { boxes: (html.match(/type="checkbox"[^>]*Select to move/g) || []).length, bar: !!document.getElementById('trtStockSelBar') };
    }
    // as admin: tick two Ready units, decline, then accept
    APP.session = { user_id: 'u-admin', name: 'admin', initials: 'X', role: 'admin', colorIdx: 0, view_only: false }; renderTrtStockTab();
    const boxes = [...document.querySelectorAll('#trtStockList input[type=checkbox]')]; out.boxCount = boxes.length;
    boxes[0].click(); boxes[1].click(); out.barText = (document.getElementById('trtStockSelBar') || {}).innerText || '';
    window.confirm = () => false; window.__updates.length = 0; await trtStockMoveSelected(); out.declined = window.__updates.length === 0 && trtStockSel.size === 2;
    window.confirm = (m) => { out.asked = m; return true; }; await trtStockMoveSelected();
    out.moved = window.__updates.filter(u => u[0] === 'advance').map(u => u[1] + ':' + u[2]); out.finalState = JSON.stringify(state); out.toast = toasts[toasts.length - 1]; out.selAfter = trtStockSel.size;
    // a tech calling the function directly is refused
    APP.session = { user_id: 'u-tech', name: 'tech', initials: 'X', role: 'tech', colorIdx: 0, view_only: false }; trtStockSel.add('OP155990004'); window.__updates.length = 0; await trtStockMoveSelected(); out.techUpdates = window.__updates.length; out.techToast = toasts[toasts.length - 1];
    return out; });
  await br.close();
  ok(r.tech.boxes === 0 && !r.tech.bar, 'a technician sees no tick boxes and no bar');
  ok(r.admin.boxes === 3 && r.admin.bar, 'an admin sees a tick box on each of the 3 Ready units (not on the Needs Work one), and the bar: ' + r.admin.boxes);
  ok(/2 Ready units selected/.test(r.barText), 'ticking two shows "2 Ready units selected": ' + r.barText.replace(/\s+/g, ' ').slice(0, 80));
  ok(r.declined, 'pressing Move and then saying no changes nothing and keeps the ticks');
  ok(JSON.stringify(r.moved) === JSON.stringify(['OP155990001:needs_work', 'OP155990002:needs_work']), 'saying yes moves exactly the two ticked units to Needs Work: ' + JSON.stringify(r.moved));
  ok(/"OP155990004":"ready"/.test(r.finalState) && /"OP155990003":"needs_work"/.test(r.finalState), 'the unticked Ready unit stays Ready: ' + r.finalState);
  ok(/2 units moved/.test(r.toast) && r.selAfter === 0, 'it says how many moved and clears the ticks: ' + r.toast);
  ok(r.techUpdates === 0 && /Only admins/.test(r.techToast), 'a technician calling it directly is refused and nothing changes: ' + r.techToast);
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

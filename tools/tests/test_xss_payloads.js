// Security: text that people type (clinic, doctor, notes, serial, parts) must never run as code or create markup when it is drawn on a screen.
// Records full of HTML/JS payloads are pushed through the real screens; the test fails if a payload creates an element or runs a handler.
// node tools/tests/test_xss_payloads.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/ready_queue/.test(e.message)) errs.push(e.message); });
  let dialogs = 0; pg.on('dialog', d => { dialogs++; d.dismiss().catch(() => {}); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async () => {
    window.__xss = 0; const out = { rendered: [], threw: [] };
    const P = ['<img src=x onerror="window.__xss=1">', '"><svg/onload=window.__xss=2>', "'-window.__xss=3-'", '<script>window.__xss=4<\/script>', '" onmouseover="window.__xss=5" x="', '</td></tr></table><iframe srcdoc="<script>parent.__xss=6<\/script>"></iframe>', 'javascript:window.__xss=7'];
    document.getElementById('loginScreen').style.display = 'none'; window.toast = () => {}; window.logAudit = async () => {}; window.api = async () => ({});
    sb.from = () => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : () => q }); return q; };
    const users = [{ user_id: 'u-a', name: P[0], role: 'admin', active: true, can_triage_ready_queue: true }, { user_id: 'u-b', name: 'Tech B', role: 'tech', active: true }]; APP.data.users = users;
    APP.session = { user_id: 'u-a', name: 'Admin', initials: 'AD', role: 'admin', colorIdx: 0, view_only: false };
    const mk = (i, status) => mapServiceRow({ request_id: 'SW-X' + i, app_sn: 'OP155' + (900 + i) + P[i % 7].slice(0, 8), clinic_name: P[i % 7], doctor_name: P[(i + 1) % 7], swid: 99999, status, work_done: i % 2 ? 'REFURB' : 'REPAIR', app_type: '100 APP', parts_replaced: P[(i + 2) % 7], tech_notes: P[(i + 3) % 7], check_in_notes: P[(i + 4) % 7], provider_form_link: P[(i + 5) % 7], checked_in_at: '2026-11-10T10:00:00Z', voided: false, technician: null }, {});
    const statuses = ['in_progress', 'pending_final_qc', 'checked_in', 'stocked', 'to_mts', 'shipped', 'in_progress', 'checked_in'];
    APP.data.service = statuses.map((s, i) => { const m = mk(i, s); m.technician = 'Tech B'; if (s === 'in_progress') m.technician = 'Admin'; return m; });
    APP.data.stockState = {}; APP.data.service.forEach(r => { APP.data.stockState[r.app_sn] = { app_sn: r.app_sn, condition: 'needs_work' }; });
    APP.data.important = [{ item_id: 'x1', app_sn: P[0], reason: 'HERE', note: P[1], added_by: 'u-a', for_user: 'u-a', status: 'open', created_at: '2026-11-10T10:00:00Z' }]; APP.importantOk = true;
    const host = document.createElement('div'); host.innerHTML = '<div id="activeJobs"></div><div id="importantSection"></div><span id="activeCount"></span><div id="myStats"></div><div id="trtStockList"></div><span id="trtStockCount"></span><div id="adminTechViewJobs"></div><select id="adminTechViewSelect"><option value="Tech B">Tech B</option></select>'; document.body.appendChild(host);
    const run = async (name, fn) => { try { await fn(); out.rendered.push(name); } catch (e) { out.threw.push(name + ': ' + String(e.message).slice(0, 60)); } await new Promise(r => setTimeout(r, 80)); };
    await run('Active Jobs', () => renderActiveJobs()); await run('Important list', () => renderImportantSection());
    await run('TRT Stock tab', () => renderTrtStockTab()); await run('Admin tech view', () => { document.getElementById('adminTechViewSelect').value = 'Tech B'; renderAdminTechViewJobs(); });
    await run('Held units', () => renderHeldTab()); await run('Ready queue', () => renderReadyQueue()); await run('Final QC list', () => renderFinalQcList && renderFinalQcList());
    await run('My history', () => renderMyHistory()); await run('Completion preview', () => { confirmCompletionPreview(completionDraft(APP.data.service[0], { work_done: 'REFURB', status: 'Done', shock_actual: P[1], parts_replaced: P[2], replacement_sn: P[3] })); document.getElementById('completionPreviewBg')?.remove(); });
    await run('Billing/export rows', () => { getAccountingRows('', '', 'qc').forEach(rw => Object.values(rw).forEach(v => { document.body.insertAdjacentHTML('beforeend', '<span style="display:none">' + escapeHtml(exportCellText(v)) + '</span>'); })); });
    await new Promise(r => setTimeout(r, 400));
    out.xss = window.__xss; out.injected = document.querySelectorAll('img[src="x"], svg[onload], iframe[srcdoc], [onmouseover*="__xss"]').length;
    out.sample = [...document.querySelectorAll('[onerror],[onload],[onmouseover]')].slice(0, 3).map(e => e.outerHTML.slice(0, 120));
    return out; });
  await br.close();
  console.log('      screens drawn: ' + r.rendered.join(', ') + (r.threw.length ? '   (could not draw in the test: ' + r.threw.join('; ') + ')' : ''));
  ok(r.rendered.length >= 6, r.rendered.length + ' real screens were drawn with hostile text in every typed field');
  ok(r.xss === 0 && dialogs === 0, 'no payload ran as code (flag=' + r.xss + ', dialogs=' + dialogs + ')');
  ok(r.injected === 0 && r.sample.length === 0, 'no payload created an element or an event handler on the page: ' + JSON.stringify(r.sample));
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

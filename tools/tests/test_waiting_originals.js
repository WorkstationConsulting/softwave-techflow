// Waiting on the original (Isaac 2026-11-15). Rules asserted (server stubbed, nothing real is read or written):
//  * every job sent out as REPLACEMENT FOR APP NOT HERE from 2026-11-15 on is on the Awaiting Original Return list with the clinic's serial "Not known yet" and the serial we sent;
//  * older jobs are not listed; a job whose original has been recorded against that serial we sent is no longer listed;
//  * when Taylor checks in a unit from that clinic the question opens with Yes ticked and the serial we sent filled in;
//  * the list sits first inside Return to Stock and Return to Stock is the last tab;
//  * every accounting export is written to the Audit Log; an Important List entry opens its details when clicked.
// node tools/tests/test_waiting_originals.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/ready_queue/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async () => {
    const out = {}; window.toast = () => {}; const audits = []; window.logAudit = async (...a) => { audits.push(a); };
    const ls = document.getElementById('loginScreen'); if (ls) ls.style.display = 'none';
    APP.session = { user_id: 'u-adm', name: 'Admin', role: 'admin', view_only: false };
    APP.data.users = [{ user_id: 'u-a', name: 'Tech A', role: 'tech', active: true }];
    const mk = (id, sn, clinic, repl, checkedIn) => { const m = mapServiceRow({ request_id: id, app_sn: sn, clinic_name: clinic, swid: 99999, status: 'checked_in', work_done: 'REPLACEMENT FOR APP NOT HERE', app_type: '100 APP', checked_in_at: checkedIn, replacement_sn: repl, voided: false }, {}); m.technician = 'Tech A'; return m; };
    APP.data.service = [mk('W1', '', 'Evolve Chiropractic', 'OP155990801', '2026-11-16T15:00:00Z'), mk('W2', '', 'Old Clinic', 'OP155990802', '2026-10-01T15:00:00Z'), mk('W3', '', 'Done Clinic', 'OP155990803', '2026-11-16T15:00:00Z')];
    const dbRows = [{ id: 1, received_serial: 'OP155111111', received_from_clinic: 'Done Clinic', replaced_by_serial: 'OP155990803', replaced_clinic: 'Done Clinic', created_by: 'u-a', created_at: '2026-11-17T10:00:00Z' }];
    sb.from = (t) => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: t === 'clinic_replaced_stock' ? dbRows : [], error: null }) : () => q }); return q; };
    const host = document.createElement('div'); host.innerHTML = '<table><tbody id="replacedStockBody"></tbody></table><span id="replacedStockCount"></span><input id="replacedStockSearch"><input id="ciClinic">'; document.body.appendChild(host);
    await renderReplacedStockTab(); const body = document.getElementById('replacedStockBody').innerHTML;
    out.listed = /Evolve Chiropractic/.test(body) && body.includes('Clinic serial (when given)') && /OP155990801/.test(body); out.oldHidden = !/Old Clinic/.test(body); out.doneHidden = !/OP155990803<\/td><td>Done Clinic<\/td><td>Tech A/.test(body.replace(/<tr>.*?OP155111111.*?<\/tr>/, '')) ; out.count = document.getElementById('replacedStockCount').textContent;
    // Taylor
    const e = document.getElementById('ciClinic'); e.value = 'Evolve Chiropractic'; openRtsReplacedAsk(() => {}, 'ci');
    out.askYes = document.getElementById('rtsReplYes').checked; out.askSn = document.getElementById('rtsReplSn').value; out.hint = document.getElementById('rtsReplHint').textContent;
    e.value = 'Some Other Clinic'; openRtsReplacedAsk(() => {}, 'ci'); out.askOther = document.getElementById('rtsReplYes').checked; closeModal('rtsReplacedModal');
    // Taylor types the serial the clinic gave: it is recorded against the serial we sent
    window.__ins = []; const ob = sb.from; sb.from = (t) => { const q = ob(t); if (t === 'clinic_replaced_stock') { const orig = q.insert; return new Proxy({}, { get: (_, k) => k === 'insert' ? (row) => { window.__ins.push(row); return Promise.resolve({ error: null }); } : (k === 'then' ? (res) => res({ data: dbRows, error: null }) : () => q) }); } return q; };
    await renderReplacedStockTab(); document.getElementById('rpsn-w-W1').value = 'op155s009999'; await saveWaitingOriginalSerial('W1'); out.saved = window.__ins[0] || null;
    // layout
    const tabs = [...document.querySelectorAll('#view-mywork .stab, .stab')].map(x => x.id).filter(Boolean); out.lastTab = tabs[tabs.length - 1];
    out.nav = ['admin', 'billing', 'cs'].map(role => { const secs = NAV_SECTIONS[role]; const wf = secs.find(x => x.section === 'WORKFLOW'); const op = secs.find(x => x.section === 'OPERATIONS'); return role + ':' + !!(wf && wf.items.some(i => i.id === 'cs')) + ':' + !!(op && op.items.some(i => i.id === 'cs')); });
    const sub = document.getElementById('sub-rtsbill'); const kids = sub ? [...sub.children] : []; out.panelOrder = kids.map(k => k.id || (k.querySelector('.p-title') || {}).textContent || '?');out.panelFirst = kids.length >= 3 && /^Return to Stock$/.test(out.panelOrder[0]) && out.panelOrder[1] === 'replacedStockPanel' && /history/i.test(out.panelOrder[2]);
    // export log
    out.exportLogs = audits.length;
    // details
    APP.data.priorityAlerts = [{ alert_id: 'a1', app_sn: 'OP155777001', clinic: 'Delta Clinic', reason: 'REPLACING APP NOT HERE — lost', priority_set: 'Overnight', created_by: 'Cs', timestamp: '2026-11-15T10:00:00Z', picked_up_by: '', resolved: false }];
    APP.data.service = []; importantShowDetails('a1'); const m = document.getElementById('importantDetailBg'); out.detail = !!m && /Delta Clinic/.test(m.innerText) && /lost/.test(m.innerText) && /Not received yet/.test(m.innerText);
    return out; });
  await br.close();
  ok(r.listed, 'a new REPLACEMENT FOR APP NOT HERE job is listed: clinic, an empty clinic serial box, the serial we sent');
  ok(r.oldHidden, 'a job from before 2026-11-15 is not listed');
  ok(r.doneHidden && r.count === '2', 'a job whose original was recorded is not listed as waiting (count 2 = 1 waiting + 1 recorded row): ' + r.count);
  ok(r.askYes === true && r.askSn === 'OP155990801' && /Evolve Chiropractic/.test(r.hint), 'Taylor typing that clinic gets Yes ticked, the serial we sent filled in, and a line saying why');
  ok(r.askOther === false, 'a clinic we are not waiting on gets the normal question');
  ok(r.saved && r.saved.received_serial === 'OP155S009999' && r.saved.replaced_by_serial === 'OP155990801' && r.saved.received_from_clinic === 'Evolve Chiropractic', 'Taylor typing the clinic serial records it against the serial we sent: ' + JSON.stringify(r.saved));
  ok(JSON.stringify(r.nav) === JSON.stringify(['admin:true:false', 'billing:true:false', 'cs:true:false']), 'the Important List is in the Workflow section (not Operations) for admin, Final QC and customer service: ' + JSON.stringify(r.nav));
  ok(r.lastTab === 'stabRtsBill', 'Return to Stock is the last tab: ' + r.lastTab);
  ok(r.panelFirst, 'inside Return to Stock the order is Return to Stock, Awaiting Original Return, then the history: ' + JSON.stringify(r.panelOrder));
  ok(r.detail, 'an Important List entry opens its details with the full reason and where it is');
  const src = require('fs').readFileSync(file, 'utf8');
  ok(/logAudit\('system', 'Accounting export downloaded'/.test(src), 'the accounting export writes an Audit Log entry');
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

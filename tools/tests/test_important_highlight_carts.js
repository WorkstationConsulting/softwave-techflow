// Isaac 2026-11-25 feedback: (1) the cartridge count shows on the Important List row and on the job's card, not only in the details window; (2) a job that belongs to an Important List entry is highlighted
// red in My Active Jobs again, including jobs with no serial of their own (Used / New App, replacement for an app not here, prefix-only entry); (3) Add to active jobs builds the job even when the entry has no app type yet.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {}; window.confirm = () => true;
    APP.session = { user_id: 'u1', name: 'Megan', role: 'tech', view_only: false }; APP.data.users = [{ user_id: 'u1', name: 'Megan', role: 'tech', active: true }];
    const al = (id, reason, extra) => Object.assign({ alert_id: id, timestamp: '2026-11-25T15:00:00Z', created_by: 'Taylor', clinic: 'Baker Family Chiro', app_sn: '', app_type: '500 S APP', priority_set: 'Overnight', reason, resolved: false, picked_up_by_id: 'u1', picked_up_by: 'Megan', cart_count: '2 Blue, 1 Clear' }, extra || {});
    const job = (id, clinic, sn) => ({ request_id: id, app_sn: sn || '', clinic, status: 'In Progress', technician: 'Megan', checked_in_at: '2026-11-25T14:00:00Z', date: '2026-11-25', voided: false, app_type: '500 S APP', work_done: '', priority: 'Overnight', tech_notes: '', swid: '1' });
    APP.data.workTypes = ['REFURB', 'REPLACEMENT FOR APP NOT HERE'];
    APP.data.priorityAlerts = [al('u', 'USED APPLICATOR', { clinic: 'Baker Family Chiro' }), al('p', 'HERE', { clinic: 'Barrington Back and Body', app_sn: 'OP155S' }), al('s', 'HERE', { clinic: 'Serial Clinic', app_sn: 'OP155S004444', cart_count: '' })];
    APP.data.service = [job('SW-NOSN', 'Baker Family Chiro', ''), job('SW-PFX', 'Barrington Back and Body', ''), job('SW-FULL', 'Barrington Back and Body', 'OP155S007777'), job('SW-SER', 'Serial Clinic', 'OP155S004444'), job('SW-OTHER', 'Unrelated Clinic', '')];
    try { await renderActiveJobs(); } catch (e) { o.err = e.message; }
    const card = id => document.getElementById('jcard-' + id);
    const red = id => { const c = card(id); return !!c && /flag-s|danger/.test(c.getAttribute('style') || ''); };
    o.red = { nosn: red('SW-NOSN'), pfx: red('SW-PFX'), full: red('SW-FULL'), ser: red('SW-SER'), other: red('SW-OTHER') };
    o.strip = card('SW-NOSN') ? (card('SW-NOSN').querySelector('.alert-strip') || { innerText: '' }).innerText.replace(/\s+/g, ' ') : '';
    o.stripSer = card('SW-SER') ? (card('SW-SER').querySelector('.alert-strip') || { innerText: '' }).innerText.replace(/\s+/g, ' ') : '';
    // the Important List table row
    renderImportantSpreadsheetTable();
    const rowText = [...document.querySelectorAll('#impSpreadBody tr, #mwImpSpreadBody tr')].map(t => t.innerText.replace(/\s+/g, ' ')).join(' | ');
    o.row = /Cartridges: 2 Blue, 1 Clear/.test(rowText); o.rowBold = !!document.querySelector('#mwImpSpreadBody td b, #impSpreadBody td b');
    // Add to active jobs with no app type on the entry
    APP.data.service = []; APP.data.priorityAlerts = [al('n', 'NEW APPLICATOR', { app_type: '', picked_up_by_id: 'u1' })];
    const calls = []; window.api = async (a, p) => { calls.push({ a, p }); if (a === 'check_in') { const row = { request_id: 'SW-NEW', app_sn: p.app_sn, clinic: p.clinic, status: 'Checked In' }; APP.data.service.push(Object.assign({}, row, { technician: '', checked_in_at: new Date().toISOString(), voided: false })); return row; } if (a === 'grab_order') { const s = APP.data.service.find(x => x.request_id === p.request_id); s.status = 'In Progress'; s.technician = p.technician; return s; } return {}; };
    sb.from = () => { const q = new Proxy(function () {}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : () => q, apply: () => q }); return q; };
    window.renderActiveJobs = () => {}; window.refreshPriorityAlerts = async () => {};
    await importantAddToActive('n'); o.calls = calls.map(c => c.a + ':' + (c.p.app_type === '' ? 'notype' : c.p.app_type)); o.adhoc = document.getElementById('sub-adhoc').classList.contains('on');
    return o;
  });
  ok(!r.err, 'Active Jobs renders ' + (r.err || ''));
  ok(r.red.nosn && r.red.pfx && r.red.ser, 'jobs that belong to an Important List entry are red, with or without a serial of their own: ' + JSON.stringify(r.red));
  ok(!r.red.full && !r.red.other, 'a job with its own full serial that is not on the list, and an unrelated clinic, stay plain: ' + JSON.stringify(r.red));
  ok(/On Important List/.test(r.strip) && /USED APPLICATOR/.test(r.strip) && /Cartridges: 2 Blue, 1 Clear/.test(r.strip), 'the card says why it is on the list and shows the cartridges: ' + r.strip);
  ok(/On Important List/.test(r.stripSer) && !/Cartridges/.test(r.stripSer), 'an entry with no cartridges shows no cartridge line: ' + r.stripSer);
  ok(r.row && r.rowBold, 'the Important List row shows the cartridges in bold without opening the details');
  ok(r.calls[0] === 'check_in:notype' && /^grab_order/.test(r.calls[1]) && !r.adhoc, 'Add to active jobs builds the job even when the entry has no app type (the tech picks it on the card), no Ad-Hoc form: ' + JSON.stringify(r.calls));
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

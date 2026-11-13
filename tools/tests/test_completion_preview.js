// Record summary and billing line preview before a job is sent on (Isaac 2026-11-13).
//  - Sending a job on opens the preview first; nothing is saved until Confirm; "Go back and edit" saves nothing.
//  - The billing type it shows agrees with the billing type the database actually gave the real billing lines.
// node tools/tests/test_completion_preview.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const rows = await q("select s.*, b.billing_type from service_requests s join billing_entries b on b.request_id=s.request_id and not coalesce(b.voided,false) where not coalesce(s.voided,false) and s.work_done is not null order by s.checked_in_at desc limit 1800");
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  await pg.evaluate(() => {
    const ls = document.getElementById('loginScreen'); if (ls) ls.style.display = 'none';   // the test never logs in, so the login screen is switched off
    const toasts = []; window.toast = (m) => toasts.push(String(m)); window.__toasts = toasts; window.__calls = [];
    window.api = async (n, p) => { window.__calls.push([n, p]); return { request_id: p && p.request_id }; };
    sb.from = () => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : () => q }); return q; };
    APP.session = { user_id: 'u-t', name: 'Tech A', initials: 'TA', role: 'tech', colorIdx: 0, view_only: false }; APP.data.users = [{ user_id: 'u-t', name: 'Tech A', role: 'tech', active: true }];
    const mk = (id, sn, clinic, work) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: clinic, doctor_name: 'Dr Test', swid: 99999, status: 'in_progress', work_done: work, app_type: '100 APP', checked_in_at: '2026-11-10T10:00:00Z', voided: false }, {});
    APP.data.service = [mk('SW-P1', 'OP155009911', 'Some Clinic', 'CHECKED/CLEANED'), mk('SW-P2', 'OP155009912', 'TRT Stock', 'CHECKED/CLEANED'), mk('SW-P3', 'OP155009913', 'Some Clinic', 'REPLACEMENT FOR APP NOT HERE')];
    window.__mount = (id, work) => { document.getElementById('host-' + id)?.remove(); const d = document.createElement('div'); d.id = 'host-' + id; d.innerHTML = '<select id="jt-' + id + '"><option>100 APP</option></select><select id="jw-' + id + '"><option>' + work + '</option></select><input id="jpl-' + id + '" value="https://example.com/f"><select id="jout-' + id + '"><option value="">-</option><option value="return_to_customer|HERE">Return Same Unit</option></select>'; document.body.appendChild(d); document.getElementById('jt-' + id).value = '100 APP'; document.getElementById('jw-' + id).value = work; document.getElementById('jout-' + id).value = 'return_to_customer|HERE'; };
  });
  const open = async (id, work) => { await pg.evaluate(([id, work]) => { window.__calls.length = 0; window.__mount(id, work); window.__done = false; saveInlineUpdate(id, true).then(() => { window.__done = true; }); }, [id, work]); await pg.waitForSelector('#completionPreviewBg', { timeout: 4000 }).catch(() => null); return pg.evaluate(() => { const b = document.getElementById('completionPreviewBg'); return b ? { text: b.innerText.replace(/\s+/g, ' '), calls: window.__calls.length } : null; }); };
  const p1 = await open('SW-P1', 'CHECKED/CLEANED');
  ok(!!p1 && /Check this before it is sent on/.test(p1.text) && /Nothing is saved until you confirm/.test(p1.text), 'sending a job on opens the preview first');
  ok(p1 && p1.calls === 0, 'nothing has been saved while the preview is open');
  ok(p1 && /Clinic Some Clinic/.test(p1.text) && /Serial OP155009911/.test(p1.text) && /Work done CHECKED\/CLEANED/.test(p1.text) && /Technician Tech A/.test(p1.text), 'it shows the clinic, serial, work done and technician as they will read in the history: ' + (p1 && p1.text.slice(0, 160)));
  ok(p1 && /Type Customer service/.test(p1.text) && /Status Billed when Final QC passes/.test(p1.text) && /Billed to Some Clinic/.test(p1.text), 'a clinic job shows a customer service line billed when Final QC passes');
  await pg.click('#cpBack'); await pg.waitForTimeout(200);
  const back = await pg.evaluate(() => ({ calls: window.__calls.length, done: window.__done, open: !!document.getElementById('completionPreviewBg') }));
  ok(back.calls === 0 && back.done && !back.open, 'Go back and edit saves nothing and closes the preview');
  const p2 = await open('SW-P1', 'CHECKED/CLEANED'); await pg.click('#cpConfirm'); await pg.waitForTimeout(300);
  const conf = await pg.evaluate(() => ({ calls: window.__calls.map(c => c[0]), status: (window.__calls.find(c => c[0] === 'update_status') || [])[1]?.status }));
  ok(conf.calls.includes('update_status') && conf.status === 'Done', 'Confirm sends it on exactly as before (update_status, status Done): ' + JSON.stringify(conf));
  const p3 = await open('SW-P2', 'CHECKED/CLEANED'); await pg.click('#cpBack'); await pg.waitForTimeout(200);
  ok(p3 && /Type TRT Stock service \(\$0\)/.test(p3.text) && /Billed to TRT Stock/.test(p3.text) && /Billed as soon as you confirm/.test(p3.text), 'a stock job shows a TRT Stock service line billed as soon as it is confirmed: ' + (p3 && p3.text.slice(-150)));
  const p4 = await open('SW-P3', 'REPLACEMENT FOR APP NOT HERE'); await pg.click('#cpBack'); await pg.waitForTimeout(200);
  ok(p4 && /Type Customer replacement/.test(p4.text), 'a replacement shows a customer replacement line');
  // truthfulness against the real billing lines
  const real = await pg.evaluate((rows) => { let n = 0, renamed = 0; const bad = []; for (const x of rows) { const m = mapServiceRow(x, {}); const d = completionDraft(m, { work_done: x.work_done, status: 'Done' }); const exp = { TRT_STOCK_SERVICE: 'TRT Stock service ($0)', CUSTOMER_REPLACEMENT: 'Customer replacement', CUSTOMER_UPGRADE: 'Customer upgrade', CUSTOMER_NEW_APP: 'Customer new app', CUSTOMER_SERVICE: 'Customer service' }[x.billing_type]; if (!exp) continue; if (x.billing_type === 'TRT_STOCK_SERVICE' && !clinicIsTrtStock(m.clinic)) { renamed++; continue; }   // a stock unit later sent out under a clinic's name: at completion time its record still read TRT Stock
 n++; if (d.type !== exp) bad.push(x.request_id + ' ' + x.clinic_name + ' ' + x.work_done + ' db=' + x.billing_type + ' preview=' + d.type); } return { n, renamed, bad: bad.length, sample: bad.slice(0, 8) }; }, rows);
  ok(real.n > 500 && real.bad / real.n < 0.02, 'the billing type the preview shows matches the real billing line on ' + (real.n - real.bad) + ' of ' + real.n + ' units (' + real.bad + ' differ; ' + real.renamed + ' stock units later renamed to a clinic are left out' + (real.bad ? ': ' + real.sample.join(' | ') : '') + ')');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

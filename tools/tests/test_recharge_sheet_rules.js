// Recharge sheet wording rules (Isaac 2026-11-15), asserted on the sheet the page generates (stubbed jobs, nothing real).
//  * a TRT Stock unit shows TRT Stock as the customer, a clinic job shows the clinic;
//  * remaining shots on levels 10 and 16 = the actual shot count (same on both) unless typed;
//  * replacing the electrode is not a defect: Defect Yes only when another part was replaced, and that part is listed.
// node tools/tests/test_recharge_sheet_rules.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/ready_queue/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(() => {
    const out = {}; window.toast = () => {}; let last = '';
    window.Blob = function (parts) { last = parts.join(''); this.parts = parts; }; URL.createObjectURL = () => 'x'; window.open = () => null;
    APP.session = { user_id: 'u', name: 'T', role: 'admin', view_only: false };
    const mk = (id, clinic, parts, shots) => { const m = mapServiceRow({ request_id: id, app_sn: 'OP155S0' + id, clinic_name: clinic, swid: 99999, status: 'checked_in', work_done: 'REFURB', app_type: '100 APP', checked_in_at: '2026-11-10T10:00:00Z', voided: false, parts_replaced: parts, actual_shock_count: shots }, {}); return m; };
    APP.data.service = [mk('S1', 'Alpha Clinic', 'electode-replaced', '48329'), mk('S2', 'TRT Stock', 'electode-replaced', '51000'), mk('S3', 'Beta Clinic', 'motor-replaced, electode-replaced', '40000')];
    const run = (rid, clinic) => { generateMtsPdf({ request_id: rid, app_sn: 'x', clinic, series: 'OW100S', tech: 'T', started_at: '2026-11-10T10:00:00Z', data: {}, steps: {} }); return last.replace(/&nbsp;/g, ' '); };
    const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    out.s1 = text(run('S1', 'Alpha Clinic')); out.s2 = text(run('S2', 'TRT Stock')); out.s3 = text(run('S3', 'Beta Clinic'));
    out.s1defectNo = /No\s*(<[^>]*>[^<]*<\/span>)?/.test(run('S1', 'Alpha Clinic'));
    out.s1html = run('S1', 'Alpha Clinic'); out.s3html = run('S3', 'Beta Clinic');
    return out; });
  await br.close();
  ok(/Customer:\s*Alpha Clinic/.test(r.s1), 'a clinic job shows the clinic as the customer');
  ok(/Customer:\s*TRT Stock/.test(r.s2), 'a TRT Stock unit shows TRT Stock');
  ok(/Level 10 :\s*48329/.test(r.s1) && /Level 16 :\s*48329/.test(r.s1), 'remaining shots on 10 and 16 are the actual shot count');
  const box = (h, label) => { const i = h.indexOf(label + ' <span'); return i < 0 ? '' : h.slice(i, i + 330); };
  ok(!/Defect:\s*[a-z]/i.test(r.s1), 'electrode replaced only: no defect text');
  ok(/motor replaced/.test(r.s3), 'another part replaced: it is listed as the defect: ' + (r.s3.match(/Defect:.{0,60}/) || [''])[0]);
  const tick = (h, which) => { const i = h.indexOf(which + ' <span style="display:inline-block;width:10px'); return i < 0 ? null : /position:absolute/.test(h.slice(i, i + 260).split('</span>')[0] + '</span>' + h.slice(i, i + 260).split('</span>')[1]); };
  ok(tick(r.s1html, 'No') === true && tick(r.s1html, 'Yes') === false, 'electrode only: "No" is ticked, "Yes" is not');
  ok(tick(r.s3html, 'Yes') === true && tick(r.s3html, 'No') === false, 'a part replaced: "Yes" is ticked, "No" is not');
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

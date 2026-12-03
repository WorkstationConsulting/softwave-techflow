// LIVE DATA, READ ONLY (12/03/2026). Rule: a handled Important List entry never loses its work. Every entry handled since 11/23 shows its job, unless it is a cart order
// (no unit to follow) or the job for that customer was removed from Active Jobs. A "No job found" outside those two cases fails the release gate.
// Run: node tools/tests/test_important_history_live.js [file]
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => {
  const r = await fetch(`https://api.supabase.com/v1/projects/${env.supabaseRef}/database/query`, { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql, read_only: true }) });
  const j = await r.json(); if (!r.ok) throw new Error(JSON.stringify(j).slice(0, 300)); return j;
};
(async () => {
  const jobs = await q(`select s.request_id, s.app_sn, s.replacement_sn, s.clinic_name, s.status, s.voided, u.name technician, s.created_at, s.checked_in_at, s.tech_notes, s.check_in_notes, b.tracking_number, b.confirmed_shipped_at
    from service_requests s left join users u on u.user_id=s.technician left join billing_entries b on b.request_id=s.request_id where s.created_at > now() - interval '200 days'`);
  const alerts = await q(`select * from priority_alerts where resolved and resolved_at >= '2026-11-23' and coalesce(clinic_name,'') !~* '\\ytest\\y'`);
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage();
  await pg.route(/supabase\.co/, r => r.abort());
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const bad = await pg.evaluate(({ jobs, alerts }) => {
    const norm = (v) => plainText(String(v || '')).trim().toLowerCase();
    APP.session = { user_id: 'x', name: 'x', role: 'admin', view_only: false };
    APP.data.service = jobs.map(j => ({ ...j, clinic: escapeHtml(j.clinic_name || ''), status: j.voided ? 'Voided' : (STATUS_FROM_DB[j.status] || j.status), tracking: j.tracking_number || '' }));
    return alerts.filter(p => {
      const a = { alert_id: p.alert_id, timestamp: p.created_at, clinic: escapeHtml(p.clinic_name || ''), app_sn: p.app_sn || '', app_type: p.app_type || '', reason: p.reason || '', priority_set: p.priority_set, resolved: true, picked_up_by_id: p.picked_up_by };
      const cell = String(importantJobCell).startsWith('function importantJobCell(sn)') ? importantJobCell(a.app_sn) : importantJobCell(a);
      if (!/No job found|imp-job-none/.test(cell)) return false;
      if (/CART/i.test(a.app_type) && !a.app_sn.trim()) return false;
      return !jobs.some(j => j.voided && norm(j.clinic_name) === norm(p.clinic_name) && String(j.created_at).slice(0, 10) >= String(p.created_at).slice(0, 10));
    }).map(p => p.alert_id + ' ' + p.clinic_name + ' ' + (p.app_sn || ''));
  }, { jobs, alerts });
  await br.close();
  console.log((bad.length ? 'FAIL  ' : 'PASS  ') + `${alerts.length} handled entries since 11/23; without a job and without a reason: ${bad.length}` + (bad.length ? '\n      ' + bad.join('\n      ') : ''));
  console.log(bad.length ? '1 FAILED' : 'ALL PASS'); process.exit(bad.length ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

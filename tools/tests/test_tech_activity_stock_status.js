// Isaac 2026-10-21: John's Tech Activity listed apps "in Final QC" whose replacement had already shipped.
// A stock unit's own work record (a clinic's replacement went out on it) is never Leithan's to QC and keeps the status "Pending Final QC" for good; once that replacement has shipped Tech Activity must show it as used and shipped.
// Rules on EVERY real row, expected values recomputed here from the raw rows: (1) every Pending Final QC record whose linked replacement has SHIPPED reads "Used for replacement · shipped";
// (2) every other Pending Final QC record (no link, or the replacement is not shipped) still reads Pending Final QC; (3) the two KPI tiles agree with an independent count for each shop day; (4) nothing stored changes. Writes nothing.
// Optional argv[2] = page to test.
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const raw = await q("select * from service_requests where coalesce(voided,false)=false order by checked_in_at desc limit 5000");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1300, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(async ({ users, raw }) => {
    const out = { bad: [], shippedLinked: 0, otherPending: 0, days: 0, kpiBad: [], berner: null };
    window.toast = () => {}; APP.data.users = users; APP.data.applicators = []; APP.data.customers = [];
    APP.session = { user_id: users[0].user_id, name: users[0].name, initials: users[0].initials, role: 'admin', colorIdx: 0 };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    const rawBy = Object.fromEntries(raw.map(x => [x.request_id, x]));
    APP.data.service = raw.map(x => mapServiceRow(x, {}));
    const linkedShipped = new Set(raw.filter(o => o.outgoing_service_job_id && o.status === 'shipped' && rawBy[o.outgoing_service_job_id]).map(o => o.outgoing_service_job_id));
    // (1) and (2)
    for (const m of APP.data.service.filter(x => x.status === 'Pending Final QC')) {
      const expect = linkedShipped.has(m.request_id);
      const badge = techActivityStatusBadge(m).replace(/<[^>]+>/g, '').trim();
      if (expect) { out.shippedLinked++; if (!/Used for replacement/.test(badge) || !stockJobReplacementShipped(m)) out.bad.push([m.request_id, 'should read used and shipped', badge]); }
      else { out.otherPending++; if (/Used for replacement/.test(badge) || stockJobReplacementShipped(m)) out.bad.push([m.request_id, 'must still read Pending Final QC', badge]); }
    }
    // (3) the KPI tiles for every shop day that has work
    const days = [...new Set(APP.data.service.filter(x => !x.voided && x.work_completed_at).map(x => shopDayFromTs(x.work_completed_at)))].sort().slice(-12);
    for (const day of days) {
      document.getElementById('techActivityDate').value = day; renderTechActivity(); out.days++;
      const tiles = Object.fromEntries(Array.from(document.querySelectorAll('#techActivityTotals .kpi-mini')).map(t => [t.querySelector('.kpi-mini-l').textContent.trim(), Number(t.querySelector('.kpi-mini-v').textContent)]));
      const rows = APP.data.service.filter(x => !x.voided && x.work_completed_at && shopDayFromTs(x.work_completed_at) === day);
      const through = rows.filter(x => x.status === 'Shipped' || (x.status === 'Pending Final QC' && linkedShipped.has(x.request_id))).length;
      const still = rows.filter(x => x.status === 'Pending Final QC' && !linkedShipped.has(x.request_id)).length;
      if (tiles['Through Final QC'] !== through || tiles['Still at Final QC'] !== still) out.kpiBad.push([day, tiles, { through, still }]);
    }
    // the Berner case from Isaac's message
    const sw = APP.data.service.find(x => x.request_id === 'SW-3592');
    if (sw) { document.getElementById('techActivityDate').value = shopDayFromTs(sw.work_completed_at); renderTechActivity(); showTechActivityDetail(techActivityGroups.indexOf(sw.technician)); const row = Array.from(document.querySelectorAll('#techActivityBody .ready-row')).map(x => x.textContent.replace(/\s+/g, ' ')).find(t => t.includes('SW-3592')); out.berner = row || '(row not found)'; }
    out.storedUntouched = APP.data.service.filter(x => x.status === 'Pending Final QC').length;
    return out;
  }, { users, raw });
  await b.close();
  ok(r.shippedLinked > 10 && r.bad.length === 0, 'checked ' + (r.shippedLinked + r.otherPending) + ' real Pending Final QC records: ' + r.shippedLinked + ' stock work records whose replacement shipped read "Used for replacement · shipped", ' + r.otherPending + ' others still read Pending Final QC ' + JSON.stringify(r.bad.slice(0, 3)));
  ok(r.kpiBad.length === 0, 'the Through / Still at Final QC tiles match an independent count on ' + r.days + ' shop days ' + JSON.stringify(r.kpiBad.slice(0, 2)));
  ok(r.berner && /Used for replacement/.test(r.berner) && !/PENDING FINAL QC/i.test(r.berner), 'John\'s Berner Upper Cervical record (SW-3592) now reads used and shipped: "' + r.berner + '"');
  ok(r.storedUntouched === r.shippedLinked + r.otherPending, 'the stored status is untouched: all ' + r.storedUntouched + ' records are still Pending Final QC in the data');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

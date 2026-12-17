// Isaac 12/17/2026: the History search opens the short Service History card first; the long timeline is one button away (and back). Writes are STUBBED. Real rows.
const fs = require('fs'), path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const shot = process.env.SHOT_DIR;
const q = async (sql) => { const r = await (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json(); if (!Array.isArray(r)) throw new Error(JSON.stringify(r).slice(0, 300)); return r; };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id,name,initials,role,active,can_room_qc,can_final_qc,can_stage_ship,can_triage_ready_queue,color_index,view_only from users");
  const raw = await q("select * from service_requests where voided is not true order by checked_in_at desc limit 900");
  const bySn = {}; raw.forEach(r => { if (r.app_sn) (bySn[r.app_sn] = bySn[r.app_sn] || []).push(r); });
  const multi = Object.keys(bySn).filter(k => bySn[k].filter(r => r.work_done && r.parts_replaced).length >= 2).slice(0, 1)[0] || 'OP155S003358';
  const none = (raw.find(r => r.app_sn && !r.work_done && !r.parts_replaced && !r.tech_notes && bySn[r.app_sn].every(x => !x.work_done && !x.parts_replaced && !x.tech_notes)) || {}).app_sn;
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage({ viewport: { width: 1280, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1800);
  await pg.evaluate(([users, raw]) => {
    const me = users.find(u => u.name === 'Isaac'); APP.data.users = users; APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0, view_only: false };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    APP.data.service = raw.map(r => mapServiceRow(r, {})); window.toast = () => {};
    window.api = async (n, p) => n === 'get_applicator' ? { applicator: { app_sn: p.app_sn, current_owner_clinic: 'Test clinic', app_type: '500 S APP', refurb_count: 1, repair_count: 1 }, history: raw.filter(r => r.app_sn === p.app_sn), mts: [] } : [];
    sb.from = () => { const q = new Proxy(function () {}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : () => q, apply: () => q }); return q; };
    window.searchHistory = () => {}; goTo('history');
  }, [users, raw]);
  const open = async (sn) => { await pg.evaluate((sn) => showAppHistory(sn), sn); await pg.waitForTimeout(600); return pg.evaluate(() => ({ shown: document.getElementById('historyDetailModal').classList.contains('show'), text: document.getElementById('historyDetailModalBody').innerText, summary: !!document.querySelector('#historyDetailModalBody .hist-summary'), timeline: !!document.querySelector('#historyDetailModalBody .tl-item, #historyDetailModalBody .tl-group, #historyDetailModalBody [class*="tl-"]') })); };
  let r = await open(multi);
  ok(r.shown && r.summary && /Most recent service/.test(r.text) && /Full timeline/.test(r.text), 'the search opens the short summary first for ' + multi);
  ok(r.text.split('\n').length < 60, 'it is short (' + r.text.split('\n').length + ' lines)');
  if (shot) await pg.screenshot({ path: path.join(shot, 'summary.png') });
  await pg.evaluate(() => document.querySelector('#historyDetailModalBody .jh-full').click()); await pg.waitForTimeout(300);
  r = await pg.evaluate(() => ({ summary: !!document.querySelector('#historyDetailModalBody .hist-summary'), back: /Summary/.test(document.getElementById('historyDetailModalBody').innerText), tl: document.getElementById('historyDetailModalBody').innerHTML.includes('tl-') }));
  ok(!r.summary && r.back && r.tl, 'Full timeline shows the complete timeline with a way back');
  if (shot) await pg.screenshot({ path: path.join(shot, 'timeline.png') });
  await pg.evaluate(() => showHistorySummary()); r = await pg.evaluate(() => !!document.querySelector('#historyDetailModalBody .hist-summary')); ok(r, 'Summary button goes back');
  if (none) { r = await open(none); ok(!r.summary && r.timeline, 'a unit with nothing to summarise opens the timeline directly (' + none + ')'); }
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

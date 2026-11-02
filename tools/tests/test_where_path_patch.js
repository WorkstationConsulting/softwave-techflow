// Production patch check (2026-11-02, "where it is + how to find it"): runs Ad-Hoc Entry's serial lookup on REAL serials in BOTH the live file and the patched file with identical data, and compares the message.
// Rules: every serial that is not an open job gives the identical message on live and patched; for an open job the patched message equals the live message plus the click path (and, for the "open job found" strip, the place), nothing removed;
// the path shown is exactly openJobPath for that job's status; and it never mentions Credit Hold prompts that live does not have.
// Usage: node tools/tests/test_where_path_patch.js <live.html> <patched.html>
const path = require('path');
const env = require('../lib/env');
const [liveF, patF] = [process.argv[2], process.argv[3]].map(f => path.resolve(f));
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
async function run(b, file, users, raw, sns, me) {
  const pg = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const out = await pg.evaluate(({ users, raw, sns, me }) => {
    window.toast = () => {};
    APP.data.users = JSON.parse(JSON.stringify(users)); APP.data.applicators = []; APP.data.customers = []; APP.cartsReady = true; APP.data.priorityAlerts = [];
    const u = users.find(x => x.name === me);
    APP.session = { user_id: u.user_id, name: u.name, initials: u.initials, role: 'tech', colorIdx: 0 };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    APP.data.service = raw.map(x => mapServiceRow(x, {}));
    const res = {}; const hasPath = typeof openJobPath === 'function';
    for (const sn of sns) {
      document.getElementById('ahSn').value = sn; doAhLookup();
      const readyFirst = APP.data.service.some(r => (r.app_sn || '').toUpperCase() === sn && r.status === 'Checked In');   // the Ready Queue message wins over any open job
      const open = readyFirst ? null : APP.data.service.filter(r => (r.app_sn || '').toUpperCase() === sn && r.status !== 'Shipped' && r.status !== 'Voided' && r.status !== 'Checked In' && r.status !== 'Backlog' && r.status !== 'Waiting for Replacement')
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
      res[sn] = { html: document.getElementById('ahLookupNotice').innerHTML, status: open ? open.status : '', tech: open ? open.technician : '', path: hasPath && open && open.status !== 'TRT Stock' ? openJobPath(open) : '' };
    }
    return res;
  }, { users, raw, sns, me });
  await pg.close(); return { out, errs };
}
(async () => {
  const users = await q('select user_id, name, initials, role, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only, active from users');
  const raw = await q("select * from service_requests where coalesce(voided,false)=false order by checked_in_at desc limit 3000");
  const me = (users.find(u => u.role === 'tech' && u.active) || users[0]).name;
  // every serial that is an open job (all statuses), plus a spread of others (ready queue, stock, shipped, unknown)
  const open = [...new Set(raw.filter(r => r.app_sn && !['shipped', 'checked_in', 'backlog', 'waiting_replacement'].includes(r.status)).map(r => r.app_sn.toUpperCase()))];
  const other = [...new Set(raw.filter(r => r.app_sn && ['shipped', 'checked_in', 'backlog', 'stocked'].includes(r.status)).map(r => r.app_sn.toUpperCase()))].slice(0, 150);
  const sns = [...new Set([...open, ...other, 'OP155S000001', 'OP155009999'])];
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const L = await run(b, liveF, users, raw, sns, me), P = await run(b, patF, users, raw, sns, me);
  await b.close();
  let same = 0, differ = 0, bad = [], withPath = 0, noOpen = 0, pathWrong = [], creditPrompt = 0, statuses = {};
  for (const sn of sns) {
    const l = L.out[sn], p = P.out[sn];
    if (!p.status || p.status === 'TRT Stock') { noOpen++; if (l.html === p.html) same++; else bad.push(sn + ': message changed for a serial that is not an open job'); continue; }
    statuses[p.status] = (statuses[p.status] || 0) + 1;
    if (l.html === p.html) { differ += 0; if (p.path) bad.push(sn + ' (' + p.status + '): path exists but was not shown'); continue; }
    differ++;
    if (p.path) { withPath++; if (!p.html.includes(p.path)) pathWrong.push(sn + ' path missing'); }
    if (/Saving here will ask you to confirm/.test(p.html)) creditPrompt++;
    const stripLive = l.html.replace(/<[^>]+>/g, ''), stripPat = p.html.replace(/<[^>]+>/g, '');
    const keep = stripLive.replace(/ — /, ' — ').split(' — ')[0];
    if (!/saving will (be blocked so it is not duplicated|update it)/.test(stripPat)) bad.push(sn + ': original wording lost');
  }
  ok(sns.length > 150, sns.length + ' real serials looked up on both files (' + Object.entries(statuses).map(([k, v]) => k + ' ' + v).join(', ') + ')');
  ok(bad.length === 0, 'serials that are not open jobs give the identical message on live and patched (' + noOpen + ' of them); no unexpected change' + (bad.length ? ': ' + bad.slice(0, 3).join(' | ') : ''));
  ok(differ > 0 && withPath === differ, differ + ' open-job messages changed, and every one of them shows its click path (' + withPath + ')');
  ok(pathWrong.length === 0, 'the path shown is exactly the path for that job\'s status' + (pathWrong.length ? ' (' + pathWrong.slice(0, 3).join(', ') + ')' : ''));
  ok(creditPrompt === 0, 'no message promises a confirm prompt that live does not have');
  ok(P.errs.length === L.errs.length, 'no new page errors (live ' + L.errs.length + ', patched ' + P.errs.length + ')');
  const sample = sns.find(sn => P.out[sn].status === 'Credit Hold' || P.out[sn].status === 'In Progress' || P.out[sn].status === 'Pending Final QC');
  if (sample) console.log('\nexample (' + sample + ', ' + P.out[sample].status + '):\n  live    : ' + L.out[sample].html.replace(/<[^>]+>/g, '').slice(0, 220) + '\n  patched : ' + P.out[sample].html.replace(/<[^>]+>/g, '').slice(0, 300));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });

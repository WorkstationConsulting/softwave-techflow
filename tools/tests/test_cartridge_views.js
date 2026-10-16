// Cartridges in AND out show in every place a job's details are shown: the popup opened by clicking a Client History row, the Full Service History timeline (check-in and shipped entries),
// Taylor's intake drawer, and the Final QC detail. Checked against the database's own values on real shipped jobs. Writes nothing. Optional argv[1] = page to test.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const service = await q("select * from service_requests where checked_in_at > now() - interval '150 days' and not voided order by checked_in_at desc limit 3000");
  const billing = await q("select request_id, cartridges_sent, tracking_number, confirmed_shipped_at from billing_entries");
  const bb = {}; billing.forEach(b => { bb[b.request_id] = b; });
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1500, height: 1000 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async ({ users, service, bb }) => {
    window.toast = () => {};
    const me = users.find(u => u.name === 'Isaac'); APP.data.users = users; APP.data.applicators = [];
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0 };
    const rows = service.map(x => { const m = mapServiceRow(x, {}); const bl = bb[x.request_id]; m.cartridges_sent = (bl && bl.cartridges_sent) || ''; m.tracking = (bl && bl.tracking_number) || ''; return m; });
    APP.data.service = rows;
    const text = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.textContent.replace(/\s+/g, ' '); };
    // jobs that have BOTH values, clean of characters that html would change
    const clean = (v) => v && !/[&<>"']/.test(v);
    const both = rows.filter(x => clean(x.cartridges_received) && clean(x.cartridges_sent) && x.cartridges_sent !== '0' && x.cartridges_received !== '0').slice(0, 25);
    const onlyIn = rows.filter(x => clean(x.cartridges_received) && x.cartridges_received !== '0' && !x.cartridges_sent).slice(0, 10);
    const none = rows.filter(x => !x.cartridges_received && !x.cartridges_sent).slice(0, 10);
    const out = { nBoth: both.length, work: [], timeline: [], intake: [], finalqc: [], noneLeak: 0, onlyInSentShown: 0 };
    for (const x of both) {
      const t = text(buildWorkDoneHtml(x));
      out.work.push(t.includes('Cartridges received') && t.includes(x.cartridges_received) && t.includes('Cartridges sent') && t.includes(x.cartridges_sent));
      const tlIn = text(renderTimelineEvent({ ...x, _kind: 'checkin', work_done: x.work_completed_at ? 'Checked In' : x.work_done }));
      const tlWork = text(renderTimelineEvent({ ...x, _kind: 'work', date: '2026-01-01' }));
      out.timeline.push(tlIn.includes('Cartridges Received: ' + x.cartridges_received) && tlWork.includes('Cartridges Sent: ' + x.cartridges_sent));
      const ti = text(buildJobIntakeHtml(x));
      out.intake.push(ti.includes('Cartridges received') && ti.includes(x.cartridges_received));
      const tf = text(buildFinalQcDetailHtml(x));
      out.finalqc.push(tf.includes('Cartridges received') && tf.includes('Cartridges sent') && tf.includes(x.cartridges_sent));
    }
    for (const x of onlyIn) { const t = text(buildWorkDoneHtml(x)); if (/Cartridges sent/.test(t)) out.onlyInSentShown++; }
    for (const x of none) { const t = text(buildWorkDoneHtml(x)) + text(buildJobIntakeHtml(x)); if (/Cartridges (received|sent)/.test(t)) out.noneLeak++; }
    // a hostile value must not become markup
    const evil = Object.assign({}, both[0] || rows[0], { cartridges_received: '<' + 'img src=x onerror=alert(1)>', cartridges_sent: '<b>x</b>' });
    out.escaped = !/<img/i.test(buildWorkDoneHtml(evil)) && !/<img/i.test(renderTimelineEvent({ ...evil, _kind: 'checkin' })) && !/<b>x<\/b>/.test(buildWorkDoneHtml(evil));
    return out;
  }, { users, service, bb });
  await b.close();
  const all = (a) => a.length > 0 && a.every(Boolean);
  ok(r.nBoth >= 5, 'the sample has real jobs with cartridges both in and out (' + r.nBoth + ' of them)');
  ok(all(r.work), 'row-click details popup: shows "Cartridges received" and "Cartridges sent" with the exact values (' + r.work.filter(Boolean).length + '/' + r.work.length + ')');
  ok(all(r.timeline), 'Full Service History timeline: the check-in entry says Cartridges Received and the shipped entry says Cartridges Sent (' + r.timeline.filter(Boolean).length + '/' + r.timeline.length + ')');
  ok(all(r.intake), 'Taylor\'s intake drawer shows Cartridges received (' + r.intake.filter(Boolean).length + '/' + r.intake.length + ')');
  ok(all(r.finalqc), 'Final QC detail shows both (' + r.finalqc.filter(Boolean).length + '/' + r.finalqc.length + ')');
  ok(r.onlyInSentShown === 0, 'a job that has not shipped shows no empty "Cartridges sent" line');
  ok(r.noneLeak === 0, 'a job with no cartridges logged shows no cartridge lines at all');
  ok(r.escaped, 'typed text is shown as text, never as markup');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

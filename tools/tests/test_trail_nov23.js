// Isaac 2026-11-23: the steps say where a unit was sorted from, where Taylor sent it at check-in, and show the Important List add and assign steps in red.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(() => {
    APP.data.users = [{ user_id: 'u-i', name: 'Isaac' }, { user_id: 'u-t', name: 'Taylor' }, { user_id: 'u-r', name: 'Robert' }];
    const h = (action, detail, actor) => { const d = document.createElement('div'); d.innerHTML = stepHtml({ created_at: '2026-11-23T18:00:00Z', actor: actor || 'u-i', action, detail }, 1); const s = d.firstChild; return { text: s.innerText.replace(/\s+/g, ' '), imp: s.classList.contains('mv-imp') }; };
    return {
      sorted: h('Sorted → Active Jobs', 'from Needs Sorting'), sortedOld: h('Sorted → Active Jobs', ''), claim: h('Job claimed', 'from Ready Queue'), claimOld: h('Job claimed', ''),
      ci: h('Unit checked in', 'to Ready Queue', 'u-t'), ciOld: h('Unit checked in', null, 'u-t'), added: h('Added to Important List', 'REPLACING APP NOT HERE'), assigned: h('Important board entry assigned', 'OP155S001 → Robert'), unassigned: h('Important board entry assigned', 'OP155S001 → unassigned'), plain: h('Job claimed', '')
    };
  });
  ok(/sorted it to Active Jobs from Needs Sorting/.test(r.sorted.text), 'sorted: ' + r.sorted.text);
  ok(/sorted it to Active Jobs$/.test(r.sortedOld.text), 'older record without a place still reads fine: ' + r.sortedOld.text);
  ok(/added it to Active Jobs from Ready Queue/.test(r.claim.text) && /grabbed the job to work on it/.test(r.claimOld.text), 'grab: ' + r.claim.text + ' | ' + r.claimOld.text);
  ok(/Checked in by Taylor . sent it to Ready Queue/.test(r.ci.text) && /^11\/23 \d+:\d+ [AP]Ms*Checked in by Taylor$/.test(r.ciOld.text), 'check-in: ' + r.ci.text + ' | ' + r.ciOld.text);
  ok(r.added.imp && /put it on the Important List \(REPLACING APP NOT HERE\)/.test(r.added.text), 'added, in red: ' + r.added.text);
  ok(r.assigned.imp && /assigned it to Robert/.test(r.assigned.text) && /took the Important List assignment off/.test(r.unassigned.text), 'assigned: ' + r.assigned.text + ' | ' + r.unassigned.text);
  ok(!r.sorted.imp && !r.plain.imp, 'ordinary steps are not red');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

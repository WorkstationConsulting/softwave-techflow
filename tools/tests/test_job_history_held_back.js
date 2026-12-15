// Rule (2026-12-15, held back at Tobiloba's request): while the side panel is switched off, Active Jobs shows what it showed before the panel: a History button that opens a drop-down under the job, no panel, no
// "No earlier record" tag, nothing beside the form, and nothing overflowing. Real rows, read-only.
const path = require('path'), env = require('../lib/env');
const q = async (sql) => { const r = await (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json(); if (!Array.isArray(r)) throw new Error(JSON.stringify(r)); return r; };
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const jobs = await q('select * from service_requests'), users = await q('select user_id,name,initials,role,active from users');
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const errs = []; const writes = [];
  for (const width of [1536, 960]) {
    const pg = await br.newPage({ viewport: { width, height: 900 } }); pg.on('pageerror', e => errs.push(e.message));
    await pg.route(/supabase\.co/, r => { if (r.request().method() !== 'GET') writes.push(r.request().method()); r.abort(); }); await pg.goto(require('url').pathToFileURL(file).href, { waitUntil: 'load' }); await pg.waitForTimeout(1200);
    const r = await pg.evaluate(async ({ jobs, users }) => {
      window.toast = () => {}; const me = users.find(u => u.role === 'tech' && u.active); APP.session = { user_id: me.user_id, name: me.name, role: 'tech' }; APP.data.users = users;
      APP.data.service = jobs.map(j => mapServiceRow(j, {}));
      const base = APP.data.service.filter(x => x.app_sn === 'OP155002634' && historyIsLive(x)).sort((a, b) => String(b.checked_in_at).localeCompare(a.checked_in_at))[0];
      APP.data.service.forEach(x => { if (x.technician === me.name && x.status === 'In Progress') x.status = 'Shipped'; });
      base.status = 'In Progress'; base.technician = me.name; base.work_done = 'REFURB';
      document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').style.display = 'flex'; goTo('mywork'); setMwMode('work', true); document.getElementById('sub-active').style.display = 'block';
      await renderActiveJobs(); await new Promise(r => setTimeout(r, 400));
      const c = document.querySelector('.job-card'), btn = c.querySelector('.job-hist-btn'), box = c.querySelector('.job-hist');
      const out = { flag: JOB_HISTORY_PANEL, tags: document.querySelectorAll('.jh-new').length, withHist: document.querySelectorAll('.with-hist').length, hasBtn: !!btn, hasBox: !!box };
      btn.click(); await new Promise(r => setTimeout(r, 200));
      const cs = getComputedStyle(box);
      out.opened = box.classList.contains('open'); out.position = cs.position; out.panelBits = box.querySelectorAll('.jh-scroll,.jh-collapse,.jh-title').length; out.text = box.textContent.length; out.after = { withHist: document.querySelectorAll('.with-hist').length, padRight: getComputedStyle(c).paddingRight, over: document.documentElement.scrollWidth > innerWidth };
      btn.click(); await new Promise(r => setTimeout(r, 100)); out.closed = !box.classList.contains('open') && box.innerHTML === '';
      await renderActiveJobs(); out.redraw = document.querySelectorAll('.with-hist').length;
      return out;
    }, { jobs, users });
    await pg.close();
    ok(r.flag === false, width + 'px: the panel switch is off');
    ok(r.tags === 0 && r.withHist === 0, width + 'px: no "No earlier record" tag and no panel layout on any card');
    ok(r.hasBtn && r.hasBox, width + 'px: the History button and its box are there');
    ok(r.opened && r.position === 'static' && r.panelBits === 0 && r.text > 20, width + 'px: the button opens the old drop-down under the job (' + r.position + ', ' + r.text + ' characters)');
    ok(r.after.withHist === 0 && r.after.padRight !== '390px' && r.after.padRight !== '320px' && !r.after.over, width + 'px: nothing is pushed to the side and nothing overflows');
    ok(r.closed && r.redraw === 0, width + 'px: it closes again and a redraw adds no panel');
  }
  await br.close();
  ok(writes.length === 0, 'nothing was written to the database ' + JSON.stringify(writes));
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join('|'));
  console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL PASS'); process.exitCode = fails ? 1 : 0;
})().catch(e => { console.log('ERR', e.message); process.exitCode = 1; });

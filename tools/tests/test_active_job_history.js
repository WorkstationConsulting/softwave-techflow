// Rule: the open Active Jobs card shows its history beside it by itself (one card open at a time, remembered when someone closes or hides it). The panel lists the serial's earlier records and part counts exactly, never changes anything, never disturbs the
// job form, and stays as it was when the screen redraws. Real rows, real browser; the database is a stand-in that records any write.
const env = require('../lib/env'); const path = require('path');
const { chromium } = env.playwright;
const q = async (sql) => { const r = await (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json(); if (!Array.isArray(r)) throw new Error(JSON.stringify(r)); return r; };
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };

(async () => {
  const jobs = await q('select * from service_requests');
  const users = await q('select user_id,name,initials,role,active from users');
  const busiest = await q("select upper(trim(app_sn)) sn, count(*) n from service_requests where not voided and app_sn ~ '[0-9]{4,}\\s*$' group by 1 order by n desc, 1 limit 40");
  const open = await q("select upper(trim(app_sn)) sn from service_requests where status='in_progress' and not voided and app_sn ~ '[0-9]{4,}\\s*$'");
  const sns = [...new Set([...open, ...busiest].map(x => x.sn))];
  const list = sns.map(s => "'" + s.replace(/'/g, "''") + "'").join(',');
  const audit = await q(`select created_at,actor,action,detail,request_id,app_sn,category from audit_log where upper(app_sn) in (${list}) or request_id in (select request_id from service_requests where upper(trim(app_sn)) in (${list}) or upper(trim(replacement_sn)) in (${list}))`);

  const br = await chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(require('url').pathToFileURL(file).href, { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  await pg.evaluate(() => { JOB_HISTORY_PANEL = true; });   // the panel is held back from the live site; this test is about the panel

  const r = await pg.evaluate(async ({ jobs, users, sns, audit }) => {
    const out = { fails: [] }; const bad = (m) => { if (out.fails.length < 40) out.fails.push(m); };
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    const writes = []; let auditReads = 0; window.toast = () => {};
    const chain = (table) => { const c = { _or: '', _neq: null,
      select() { return c }, eq() { return c }, neq(k, v) { c._neq = [k, v]; return c }, is() { return c }, in() { return c }, not() { return c }, gte() { return c }, lte() { return c }, gt() { return c }, lt() { return c }, like() { return c }, ilike() { return c }, order() { return c }, limit() { return c }, range() { return c },
      or(s) { c._or = s; return c },
      insert(p) { writes.push(['insert', table]); return c }, update(p) { writes.push(['update', table]); return c }, upsert() { writes.push(['upsert', table]); return c }, delete() { writes.push(['delete', table]); return c },
      maybeSingle() { return Promise.resolve({ data: null, error: null }) }, single() { return c.maybeSingle() },
      then(res, rej) { let data = [];
        if (table === 'audit_log') { auditReads++; const sn = (/app_sn\.eq\.([^,]+)/.exec(c._or) || [])[1], ids = ((/request_id\.in\.\(([^)]*)\)/.exec(c._or) || [])[1] || '').split(',');
          data = audit.filter(a => ((sn && String(a.app_sn || '').toUpperCase() === sn) || ids.includes(a.request_id)) && a.category !== 'record'); }
        return Promise.resolve({ data, error: null, count: 0 }).then(res, rej) } }; return c };
    sb.from = chain; sb.rpc = async (name) => { writes.push(['rpc', name]); return { data: null, error: null } };

    APP.data.repairParts = ['no-problem-found', 'motor-board', 'cable', 'handle'];
    APP.data.users = users; const me = users.find(u => u.role === 'tech' && u.active);
    APP.session = { user_id: me.user_id, name: me.name, role: 'tech' };
    APP.data.service = jobs.map(j => mapServiceRow(j, {}));
    // Put the newest live record of each chosen serial on this technician's list, in memory only.
    const mine = [];
    sns.forEach(sn => { const rec = APP.data.service.filter(x => historyIsLive(x) && String(x.app_sn || '').trim().toUpperCase() === sn).sort((a, b) => String(b.checked_in_at).localeCompare(String(a.checked_in_at)))[0]; if (rec) { rec.status = 'In Progress'; rec.technician = me.name; mine.push(rec); } });
    APP.data.service.filter(x => x.technician === me.name && x.status === 'In Progress' && !mine.includes(x)).forEach(x => { x.status = 'Shipped'; });
    const base = mine[0];
    const noSn = Object.assign({}, base, { request_id: 'SW-TNOSN', app_sn: '', status: 'In Progress' });
    const partSn = Object.assign({}, base, { request_id: 'SW-TPART', app_sn: 'OP155S', status: 'In Progress' });
    const hostile = Object.assign({}, base, { request_id: 'SW-TBAD', app_sn: '"><img src=x onerror=window.__pwn=1>1234', status: 'In Progress' });
    APP.data.service.push(noSn, partSn, hostile);
    const box = document.getElementById('activeJobs');
    await renderActiveJobs(); await wait(300);
    out.cards = box.querySelectorAll('.job-card').length; out.expected = mine.length + 3;

    // 1. A button where the unit has been in before, a quiet note where it has not, neither without a complete serial. One card is already open, with its history beside it.
    const seen = (m) => jobHistorySeen(String(m.app_sn).trim().toUpperCase(), m.request_id);
    mine.forEach(m => { const card = document.getElementById('jcard-' + m.request_id); if (!!document.getElementById('jhbtn-' + m.request_id) !== seen(m)) bad('History button wrong for ' + m.app_sn); if (!!card.querySelector('.jh-new') === seen(m)) bad('the no-earlier-record note is wrong for ' + m.app_sn); });
    ['SW-TNOSN', 'SW-TPART'].forEach(id => { if (document.getElementById('jhbtn-' + id) || document.getElementById('jh-' + id)) bad('History offered on a job without a complete serial: ' + id); });
    const openForms = () => [...box.querySelectorAll('.job-inline-update.open')].map(e => e.id.slice(3)), openPanels = () => [...box.querySelectorAll('.job-hist.open')].map(e => e.id.slice(3));
    const has = (id) => { const p = document.getElementById('jh-' + id); return !!p && jobHistoryRecords(p.dataset.sn, id).length > 0; };
    if (openForms().length !== 1) bad('expected one card open on arrival, got ' + openForms().length);
    if (openPanels().join() !== openForms().filter(has).join()) bad('the open panel does not follow the open card: ' + openPanels().join() + ' / ' + openForms().join());
    const withHist = mine.filter(m => has(m.request_id)), P = withHist[0], Q = withHist[1];
    if (!openForms().includes(P.request_id)) toggleJobCard(P.request_id);
    if (openPanels().join() !== P.request_id) bad('opening a card did not show its history');
    toggleJobCard(Q.request_id);
    if (openPanels().join() !== Q.request_id || openForms().join() !== Q.request_id) bad('opening another card did not move the history with it');
    toggleJobCard(Q.request_id); await renderActiveJobs();
    if (openForms().length || openPanels().length) bad('a card the person closed reopened by itself on redraw');
    toggleJobCard(Q.request_id); toggleJobHistory(Q.request_id); toggleJobCard(P.request_id);
    if (openPanels().length) bad('hiding the history was not remembered for the next card');
    await renderActiveJobs(); if (openPanels().length) bad('a hidden history came back on redraw');
    toggleJobHistory(P.request_id);
    if (openPanels().join() !== P.request_id || localStorage.getItem('tf_jobhist_hidden') !== '0') bad('showing the history again did not stick');
    toggleJobCard(P.request_id);

    // 2. For every serial the panel lists exactly the earlier records (counted here from the raw rows), counts each part the same way, hides system text, and keeps the full history one click away.
    let compared = 0;
    for (const m of mine) {
      const btn = document.getElementById("jhbtn-" + m.request_id), panel = document.getElementById("jh-" + m.request_id);
      if (!btn) { compared++; continue; }   // never been in before: nothing to list
      btn.click();
      if (!document.getElementById("ju-" + m.request_id).classList.contains("open")) bad("the History button did not open the card for " + m.app_sn);
      const sn = String(m.app_sn).trim().toUpperCase();
      const want = jobs.filter(j => !j.voided && j.request_id !== m.request_id && String(j.app_sn || "").trim().toUpperCase() === sn && [j.work_done, j.parts_replaced, j.tech_notes].some(v => String(v || "").trim()));
      const counts = {}; want.forEach(j => new Set(String(j.parts_replaced || "").split(",").map(x => x.trim().toLowerCase().replace(/^(electode|elctrode|eletrode|electrod)(?=$|[- ])/, "electrode")).filter(x => x && !/^no[- ]?problem[- ]?found$/.test(x))).forEach(k => counts[k] = (counts[k] || 0) + 1));
      const shown = panel.querySelectorAll(".jh-last, .jh-earlier").length;
      if (shown !== want.length) bad(sn + ": panel lists " + shown + " records, the rows say " + want.length);
      const got = [...panel.querySelectorAll(".jh-count")].map(e => parseInt(e.textContent, 10)).sort(), exp = Object.values(counts).sort();
      if (got.join() !== exp.join()) bad(sn + ": part counts " + got.join() + " but the rows say " + exp.join());
      if (/Added from the Important List|Tech Marked As Unknown|Came from |\b\d{4}-\d{2}-\d{2}\b|undefined|\bnull\b|NaN/.test(panel.querySelector(".jh-scroll").textContent.replace(/https?:\S+/g, ""))) bad(sn + ": system text, an ISO date or an empty value is showing");
      if (!want.length && !panel.querySelector(".jh-none")) bad(sn + ": nothing says there is no earlier service");
      panel.querySelector(".jh-full").click(); await wait(40);
      const popup = document.querySelector("#serialHistoryBg .modal-title"); if (!popup || popup.textContent !== sn) bad(sn + ": Full history did not open that serial"); else compared++;
      document.getElementById("serialHistoryBg")?.remove();
      if (!panel.classList.contains("open") || btn.getAttribute("aria-expanded") !== "true" || !panel.closest(".job-card").classList.contains("with-hist")) bad("panel did not open for " + sn);
      if (panel.querySelector(".wip-label,.wip-val")) bad("history contains form fields, which would confuse the job form");
      panel.querySelector(".jh-collapse").click();
      if (panel.classList.contains("open") || panel.innerHTML || btn.getAttribute("aria-expanded") !== "false" || panel.closest(".job-card").classList.contains("with-hist")) bad("panel did not close for " + sn);
    }
    out.compared = compared; out.total = mine.length;

    // 3. A redraw while someone is typing keeps the form AND the panel exactly as they were.
    const A = P, B = Q;
    toggleJobCard(A.request_id);
    const notes = () => document.getElementById('jn-' + A.request_id), shock = () => document.getElementById('js-' + A.request_id);
    notes().value = 'half typed note'; shock().value = '123,456';
    document.querySelector('#jp-' + A.request_id + ' .hf-btn').click(); const parts = getRepairTags('jp-' + A.request_id);
    if (!document.getElementById('jh-' + A.request_id).classList.contains('open')) document.getElementById('jhbtn-' + A.request_id).click(); await wait(200);
    const panel = document.getElementById('jh-' + A.request_id);
    const cards = panel.querySelectorAll('details'); cards.forEach(d => d.open = true);
    const openCount = panel.querySelectorAll('details[open]').length; const sc = panel.querySelector(".jh-scroll"); sc.style.height = "150px"; sc.scrollTop = 60; const top = sc.scrollTop;
    const before = panel.innerHTML, readsBefore = auditReads;
    await renderActiveJobs(); await renderActiveJobs(); await wait(200);
    const after = document.getElementById('jh-' + A.request_id);
    if (after !== panel) bad('the open panel was rebuilt on redraw');
    if (!after.classList.contains('open') || after.innerHTML !== before) bad('the panel changed on redraw');
    if (after.querySelectorAll('details[open]').length !== openCount) bad('opened history entries closed on redraw');
    if (after.querySelector(".jh-scroll").scrollTop !== top) bad("scroll position lost");
    if (!after.closest(".job-card").classList.contains("with-hist")) bad("the side layout was lost on redraw");
    if (auditReads !== readsBefore) bad('the redraw loaded the history again');
    if (document.getElementById('jhbtn-' + A.request_id).getAttribute('aria-expanded') !== 'true') bad('button lost its open state');
    if (document.getElementById('jh-' + B.request_id).classList.contains('open')) bad('a second panel opened by itself');
    if (!document.getElementById('ju-' + A.request_id).classList.contains('open')) bad('the job form closed on redraw');
    if (notes().value !== 'half typed note' || shock().value !== '123,456') bad('typed text lost on redraw');
    if (getRepairTags('jp-' + A.request_id) !== parts) bad('chosen parts lost on redraw');
    if (box.querySelectorAll('.job-card').length !== out.expected) bad('card count changed after redraw');
    const ids = [...box.querySelectorAll('[id]')].map(e => e.id); if (new Set(ids).size !== ids.length) bad('duplicate ids on the screen');

    // 4. A corrected serial shows the new serial only; a job that leaves takes its panel with it.
    const oldSn = A.app_sn; A.app_sn = B.app_sn; await renderActiveJobs();
    { const p = document.getElementById('jh-' + A.request_id), shown = p.querySelector('.jh-serial .mono'); if (p.classList.contains('open') && (!shown || shown.textContent !== String(B.app_sn).trim().toUpperCase())) bad('after a corrected serial the panel still shows the old one'); }
    A.app_sn = oldSn; await renderActiveJobs();
    A.status = 'Shipped'; await renderActiveJobs();
    if (document.getElementById('jh-' + A.request_id)) bad('a job that left the list kept its panel');
    A.status = 'In Progress';

    // 5. A hostile serial stays text.
    await renderActiveJobs();
    const bp = document.getElementById('jh-SW-TBAD');
    if (bp && bp.querySelector('img')) bad('markup in a serial ran inside the panel');
    if (bp) { document.getElementById('jhbtn-SW-TBAD')?.click(); if (bp.querySelector('img')) bad('markup in a serial ran in the history'); }

    // 6. Nothing was written.
    out.writes = writes.filter(w => !(w[0] === 'rpc' && /^(get_|list_|current_)/.test(w[1])));
    return out;
  }, { jobs, users, sns, audit });

  ok(r.cards === r.expected, 'every job is drawn (' + r.cards + ' of ' + r.expected + ')');
  ok(r.compared === r.total && r.total >= 20, 'the panel matches the real rows for ' + r.compared + ' of ' + r.total + ' real serials');
  r.fails.forEach(f => ok(false, f));
  ok(!r.fails.length, 'button, open and close, redraw while typing, corrected serial and hostile text all behave');
  ok(r.writes.length === 0, 'nothing was written to the database ' + JSON.stringify(r.writes.slice(0, 5)));
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join(' | '));

  // Pictures for a person to check: desktop and narrow.
  await pg.evaluate(async () => {
    await renderActiveJobs();
    const box = document.getElementById('activeJobs'); [...box.querySelectorAll('.job-card')].slice(2).forEach(c => c.remove());
    document.body.appendChild(box); [...document.body.children].forEach(c => { if (c !== box) c.style.display = 'none'; }); box.style.cssText = 'display:block;padding:16px;max-width:1180px';
    if (!box.querySelector('.job-hist.open')) box.querySelector('.job-hist-btn')?.click();
  });
  await pg.waitForTimeout(400); await pg.locator('#activeJobs').screenshot({ path: 'C:/tmp/jobhist_wide.png' });
  await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(300);
  await pg.locator('#activeJobs').screenshot({ path: 'C:/tmp/jobhist_narrow.png' });
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();

// Rule: only an admin can correct a provider form link; nothing is written until it is confirmed; the old link is always kept and can
// be opened; another person's change is never overwritten; a link never changes without its correction record. Real rows, stand-in database.
const env = require('../lib/env'); const path = require('path');
const { chromium } = env.playwright;
const q = async (sql) => { const r = await (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json(); if (!Array.isArray(r)) throw new Error(JSON.stringify(r)); return r; };
const file = path.resolve(process.argv[2] || path.join(__dirname, '../../apps/techflow/src/index.html'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };

(async () => {
  const jobs = await q('select * from service_requests');
  const users = await q('select user_id,name,initials,role,active from users');
  const apps = await q('select * from applicators');
  const br = await chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1600, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(require('url').pathToFileURL(file).href, { waitUntil: 'load' }); await pg.waitForTimeout(1200);

  await pg.evaluate(({ jobs, users, apps }) => {
    window.__db = { rows: {}, fixes: [], writes: [], failRecord: false, audits: [] }; window.__toasts = []; window.toast = (m) => __toasts.push(String(m));
    jobs.forEach(j => __db.rows[j.request_id] = Object.assign({}, j));
    const chain = (table) => { const c = { _eq: {}, _is: {}, _patch: null, _ins: null,
      select() { return c }, neq() { return c }, in() { return c }, not() { return c }, gte() { return c }, lte() { return c }, gt() { return c }, lt() { return c }, like() { return c }, ilike() { return c }, or() { return c }, order() { return c }, limit() { return c }, range() { return c },
      eq(k, v) { c._eq[k] = v; return c }, is(k, v) { c._is[k] = v; return c },
      update(p) { c._patch = p; return c }, insert(p) { c._ins = p; return c }, upsert() { __db.writes.push(['upsert', table]); return c }, delete() { __db.writes.push(['delete', table]); return c },
      maybeSingle() { const r = __db.rows[c._eq.request_id]; return Promise.resolve({ data: table === 'service_requests' && r ? Object.assign({}, r) : null, error: null }) }, single() { return c.maybeSingle() },
      then(res, rej) { let out = { data: [], error: null };
        if (c._ins) { if (table === 'correction_records' && __db.failRecord) out = { data: null, error: { message: 'no' } }; else { __db.writes.push(['insert', table, c._ins]); if (table === 'correction_records') __db.fixes.unshift(Object.assign({ corrected_at: new Date().toISOString() }, c._ins)); if (table === 'audit_log') __db.audits.push(c._ins); } }
        else if (c._patch) { const r = __db.rows[c._eq.request_id]; const match = r && !!r.voided === !!c._eq.voided && (!('provider_form_link' in c._eq) || r.provider_form_link === c._eq.provider_form_link) && (!('provider_form_link' in c._is) || r.provider_form_link == null);
          if (match) { Object.assign(r, c._patch); __db.writes.push(['update', table, c._patch]); out.data = [{ request_id: r.request_id }]; } }
        else if (table === 'correction_records') out.data = __db.fixes;
        return Promise.resolve(out).then(res, rej) } }; return c };
    sb.from = chain; sb.rpc = async () => ({ data: null, error: null }); window.refreshServiceData = async () => {};
    APP.data.users = users; APP.data.applicators = apps; APP.data.service = jobs.map(j => mapServiceRow(j, {}));
    const app = document.getElementById('app'); if (app) app.style.display = 'flex'; const ls = document.getElementById('loginScreen'); if (ls) ls.style.display = 'none';
  }, { jobs, users, apps });

  const as = async (role, viewOnly) => { await pg.evaluate(async ({ role, viewOnly }) => { const u = APP.data.users.find(x => x.role === 'admin' && x.active); APP.session = { user_id: u.user_id, name: u.name, role, view_only: viewOnly }; goTo('history'); await new Promise(r => setTimeout(r, 900)); }, { role, viewOnly }); };
  const count = () => pg.evaluate(() => ({ cells: document.querySelectorAll('#historySheet td[data-pf]').length, pencils: document.querySelectorAll('#historySheet .pf-edit').length, grid: /Grid View/.test(document.body.textContent) }));

  for (const [role, vo] of [['tech', false], ['cs', false], ['billing', false], ['admin', true]]) { await as(role, vo); const n = await count(); ok(n.cells > 0 && n.pencils === 0, 'no pencil for ' + role + (vo ? ' (view only)' : '') + ' (' + n.cells + ' rows)'); }
  await as('admin', false); const n = await count();
  ok(n.pencils > 0 && n.pencils === n.cells, 'an admin has a pencil on every row (' + n.pencils + ' of ' + n.cells + ')');
  ok(!n.grid, 'Grid View is gone');
  // the pencil must be seen in full, also beside a Form button, in the compact and the roomy layout
  const clipped = () => pg.evaluate(() => [...document.querySelectorAll('#historySheet .pf-edit')].filter(b => b.offsetParent && b.closest('td').querySelector('a')).map(b => { const c = b.closest('td').getBoundingClientRect(), r = b.getBoundingClientRect(); return r.right > c.right - 1 || r.width < 20; }));
  const c1 = await clipped(); ok(c1.length > 0 && !c1.some(Boolean), 'the pencil is fully visible beside the Form button (' + c1.filter(Boolean).length + ' cut off of ' + c1.length + ')');

  // a shipped row that has a web link with an & in it if there is one: the old value must be kept exactly
  const id = await pg.evaluate(() => { const ids = [...document.querySelectorAll('#historySheet td[data-pf]')].map(t => t.dataset.pf); return ids.find(i => /^https?:.*&/.test(__db.rows[i].provider_form_link || '')) || ids.find(i => /^https?:/.test(__db.rows[i].provider_form_link || '')); });
  const old = await pg.evaluate(id => __db.rows[id].provider_form_link, id);
  const state = () => pg.evaluate(id => ({ link: __db.rows[id].provider_form_link, writes: __db.writes.length, fixes: __db.fixes.length, modal: !!document.getElementById('formLinkBg'), toast: __toasts[__toasts.length - 1] || '' }), id);
  const cell = 'td[data-pf="' + id + '"]';
  const open = async () => { await pg.click(cell + ' .pf-edit'); await pg.waitForSelector('#pfNew'); };
  const fill = async (link, reason) => { await pg.fill('#pfNew', link); await pg.fill('#pfReason', reason); await pg.click('#formLinkBg button:has-text("Review change")'); };
  const NEW = 'https://example.invalid/forms/right-one?a=1&b=2';

  await open(); await fill(NEW, ''); let s = await state(); ok(s.writes === 0 && /why/i.test(s.toast), 'a reason is required');
  await fill('javascript:alert(1)', 'x'); s = await state(); ok(s.writes === 0 && /https/.test(s.toast), 'only a web link is accepted');
  await fill(old, 'x'); s = await state(); ok(s.writes === 0 && /already/.test(s.toast), 'the same link is not a correction');
  await fill(NEW, 'wrong form attached'); s = await state(); ok(s.writes === 0 && await pg.locator('#pfSave').count() === 1, 'reviewing writes nothing; it asks to confirm');
  await pg.click('#formLinkBg button:has-text("Back")'); ok(await pg.inputValue('#pfNew') === NEW, 'Back keeps what was typed');
  await pg.click('#formLinkBg button:has-text("Cancel")'); s = await state(); ok(!s.modal && s.writes === 0 && s.link === old, 'Cancel writes nothing');

  await open(); await fill(NEW, 'wrong form attached'); await pg.evaluate(id => { __db.rows[id].provider_form_link = 'https://example.invalid/someone-else'; }, id); await pg.click('#pfSave'); await pg.waitForTimeout(300);
  s = await state(); ok(s.link === 'https://example.invalid/someone-else' && s.fixes === 0 && /Not saved/.test(s.toast), "another person's change is not overwritten");
  await pg.evaluate(({ id, old }) => { __db.rows[id].provider_form_link = old; }, { id, old });

  await as('admin', false); await open(); await fill(NEW, 'wrong form attached'); await pg.evaluate(() => { __db.failRecord = true; }); await pg.click('#pfSave'); await pg.waitForTimeout(300);
  s = await state(); ok(s.link === old && s.fixes === 0 && /Not saved/.test(s.toast), 'if the correction record cannot be written the old link is put back');
  await pg.evaluate(() => { __db.failRecord = false; __db.writes = []; document.getElementById('formLinkBg').remove(); });

  await open(); await fill(NEW, 'wrong form <b>attached</b>'); await pg.dblclick('#pfSave'); await pg.waitForTimeout(400); await pg.evaluate(() => document.querySelectorAll('.modal-bg.show').forEach(m => m.classList.remove('show')));   // the instant stand-in lets the second click fall on the row behind
  s = await state();
  const rec = await pg.evaluate(() => ({ fix: __db.fixes[0], n: __db.fixes.length, ups: __db.writes.filter(w => w[0] === 'update'), audit: __db.audits.length, other: __db.writes.filter(w => !(w[0] === 'update' && w[1] === 'service_requests') && !(w[0] === 'insert' && (w[1] === 'correction_records' || w[1] === 'audit_log'))) }));
  ok(s.link === NEW && !s.modal, 'confirming saves the new link');
  ok(rec.n === 1 && rec.fix.original_value === old && rec.fix.corrected_value === NEW && rec.fix.entity_id === id && rec.fix.field_name === 'provider_form_link' && !!rec.fix.corrected_by, 'one correction record holds the exact old and new link, even on a double click');
  ok(rec.ups.length === 1 && JSON.stringify(Object.keys(rec.ups[0][2])) === '["provider_form_link"]', 'only the link column of the job changed');
  ok(rec.audit === 1 && rec.other.length === 0, 'it is in the audit log and nothing else was written');
  const hrefs = await pg.$$eval(cell + ' a', a => a.map(x => x.getAttribute('href'))); ok(hrefs.length === 1 && hrefs[0] === NEW, 'the Form button opens the new link');
  await pg.click(cell + ' .pf-prev');
  const view = await pg.evaluate(() => ({ hrefs: [...document.querySelectorAll('#formLinkBg a')].map(a => a.getAttribute('href')), bold: !!document.querySelector('#formLinkBg .modal-body b'), text: document.getElementById('formLinkBg').textContent }));
  ok(view.hrefs.includes(old) && view.hrefs.includes(NEW) && /wrong form <b>/.test(view.text) && !view.bold, 'the previous link can be opened, with who, when and why (typed text stays text)');
  await pg.click('#formLinkBg button:has-text("Close")');
  for (const role of ['tech', 'billing']) { await as(role, false); ok(await pg.locator(cell + ' .pf-prev').count() === 1, role + ' can also open the previous link'); }
  const csv = await pg.evaluate(id => historyFields(APP.data.service.find(r => r.request_id === id), APP.data.service, APP.ui.hsIx).form.value, id);
  ok(csv === NEW.replace('&', '&amp;'), 'exports read the corrected link');

  await as('admin', false); await open(); await fill('', 'no form belongs to this job'); await pg.click('#pfSave'); await pg.waitForTimeout(300);
  s = await state(); ok(s.link === null && s.fixes === 2 && await pg.locator(cell + ' a').count() === 0 && await pg.locator(cell + ' .pf-prev').count() === 1, 'a link can be removed, and both earlier values stay reachable');
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join(' | '));
  await as('admin', false); await pg.evaluate(() => { const w = document.querySelector('#historySheet td[data-pf] .pf-prev'); if (w) w.scrollIntoView({ block: 'center', inline: 'center' }); });
  await pg.screenshot({ path: 'C:/tmp/pf_sheet.png' });
  await pg.click(cell + ' .pf-edit'); await pg.waitForSelector('#pfNew'); await fill(NEW, 'wrong form attached'); await pg.screenshot({ path: 'C:/tmp/pf_confirm.png' });
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();

// (1) customer service sees Lookup and it opens; (6) Actual Shock Count accepts typed N/A and nothing odd; the outgoing count stays numbers-only; numbers/% behave as before.
// Real Chromium, real keyboard events, real users from production. Writes nothing. Optional argv[2] = file.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const service = await q("select * from service_requests where checked_in_at > now() - interval '60 days' order by checked_in_at desc limit 800");
  const cs = users.find(u => u.role === 'cs' && u.active);
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  // --- customer service menu
  const nav = await pg.evaluate(async ({ users, service, csUser }) => {
    window.toast = () => {};
    APP.data.users = users; APP.data.applicators = []; APP.data.service = service.map(r => mapServiceRow(r, {}));
    APP.session = { user_id: csUser.user_id, name: csUser.name, initials: csUser.initials, role: 'cs', colorIdx: 0 };
    buildNav();
    const items = [...document.querySelectorAll('.nav-item')].map(n => n.textContent.trim().replace(/\s+/g, ' '));
    let opened = null, e = null;
    try { goTo('seriallookup'); await new Promise(r => setTimeout(r, 400)); opened = document.getElementById('view-seriallookup').classList.contains('on'); } catch (x) { e = String(x); }
    return { items, opened, e };
  }, { users, service, csUser: cs });
  ok(nav.items.some(i => /Lookup/.test(i)), 'customer service menu now has Lookup: ' + nav.items.join(' | '));
  ok(nav.items.some(i => /Client History/.test(i)) && nav.items.some(i => /Important Spreadsheet/.test(i)), 'the rest of their menu is unchanged');
  ok(nav.opened === true && !nav.e, 'Lookup opens for customer service ' + (nav.e || ''));
  // --- N/A in Actual Shock Count
  await pg.evaluate(() => {
    const ls = document.getElementById('loginScreen'); if (ls) ls.style.display = 'none';
    document.querySelectorAll('#quShock,#quShockOut').forEach(e => e.remove());
    document.body.insertAdjacentHTML('beforeend', '<div id="zz"><input id="js-T1"><input id="jso-T1"><input id="quShock"><input id="quShockOut"></div><div class="unit-toggle" data-for-group="js-T1,jso-T1"><button>#</button><button class="on">%</button></div><div class="unit-toggle" data-for-group="quShock,quShockOut"><button>#</button><button class="on">%</button></div>');
    initShockUnit('js-T1,jso-T1', '100 APP'); initShockUnit('quShock,quShockOut', '100 APP');
  });
  const typeInto = async (id, text) => { await pg.evaluate((i) => { document.getElementById(i).value = ''; }, id); await pg.click('#' + id); await pg.keyboard.type(text); await pg.evaluate(() => document.activeElement.blur()); return pg.inputValue('#' + id); };
  const val = async (id) => pg.evaluate((i) => shockVal(i), id);
  ok(await typeInto('js-T1', 'N/A') === 'N/A', 'Actual Shock Count: typing N/A gives N/A');
  ok(await val('js-T1') === 'N/A', 'its saved value is exactly N/A (no % added)');
  ok(await typeInto('js-T1', 'n/a') === 'N/A', 'lower case n/a becomes N/A');
  ok(await typeInto('js-T1', 'abc') === '', 'other letters are refused');
  ok(await typeInto('js-T1', 'N5') === '', 'N then a number: the number is refused and the lone N is cleared on leaving (nothing mixed is saved)');
  ok(await typeInto('js-T1', '5N') === '5%', 'a number then N: the N is refused, the percent stays');
  { const v = await typeInto('js-T1', 'N'); ok(v === '', 'a lone N is cleared when you leave the field (no half-values saved), got "' + v + '"'); }
  { const v = await typeInto('js-T1', '42'); const w = await val('js-T1'); ok(v === '42%' && w === '42%', 'a normal percent still works: 42 -> 42%, got "' + v + '" saved "' + w + '"'); }
  await pg.evaluate(() => { const bt = document.querySelectorAll('.unit-toggle button'); setShockUnit(bt[0], '#', 'js-T1,jso-T1'); });
  { const v = await typeInto('js-T1', '340000'); ok(v === '340000', 'a raw shot count still works in # mode, got "' + v + '"'); }
  ok(await typeInto('quShock', 'N/A') === 'N/A', 'the quick-update Actual Shock Count takes N/A too');
  ok(await typeInto('jso-T1', 'N/A') === '', 'Outgoing Shock Count does NOT take N/A (numbers only, as before)');
  ok(await typeInto('quShockOut', 'N/A') === '', 'quick-update Outgoing Shock Count does NOT take N/A');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

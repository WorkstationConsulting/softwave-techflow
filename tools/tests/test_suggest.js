// Suggestions while typing in the two lookups, on real production rows. Optional argv[2] = path of the file to test (defaults to the source).
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q(`SELECT user_id,name,initials,role,active,can_room_qc,can_final_qc,can_stage_ship,can_triage_ready_queue,color_index,view_only FROM users`);
  const raw = await q(`SELECT * FROM service_requests WHERE voided IS NOT TRUE ORDER BY checked_in_at DESC LIMIT 1200`);
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1100, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2000);
  await pg.evaluate(([users, raw]) => {
    const me = users.find(u => u.name === 'Isaac'); APP.data.users = users; APP.deviceAuthed = false;
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0 };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    APP.data.service = raw.map(r => mapServiceRow(r, {})); APP.data.applicators = APP.data.applicators || []; APP.data.customers = APP.data.customers || []; buildNav();
  }, [users, raw]);
  const box = () => pg.evaluate(() => { const b = [...document.querySelectorAll('.lk-suggest')].find(x => x.style.display !== 'none'); return b ? [...b.querySelectorAll('.lk-sg')].map(r => r.innerText.replace(/\n/g, ' | ')) : []; });

  // Client History VLOOKUP
  await pg.evaluate(() => { goTo('history'); const s = document.getElementById('vlookupField'); s.value = 'clinic'; });
  await pg.click('#vlookupValue'); await pg.keyboard.type('amaz', { delay: 40 }); await pg.waitForTimeout(200);
  let items = await box();
  ok(items.some(x => /Amazing Grace Aesthetics/.test(x)), 'typing "amaz" suggests Amazing Grace Aesthetics: ' + JSON.stringify(items.slice(0, 3)));
  ok(items.every(x => /record/.test(x)), 'each suggestion says how many records the clinic has');
  await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(500);
  ok(await pg.evaluate(() => document.getElementById('vlookupValue').value) === 'Amazing Grace Aesthetics', 'arrow down + Enter picks it');
  ok(/Amazing Grace Aesthetics/.test(await pg.evaluate(() => document.getElementById('vlookupResult').innerText)), 'and runs the lookup straight away');
  ok((await box()).length === 0, 'the list closes after picking');
  // click to pick, escape to close
  await pg.fill('#vlookupValue', ''); await pg.click('#vlookupValue'); await pg.keyboard.type('grac', { delay: 40 }); await pg.waitForTimeout(200);
  items = await box(); ok(items.length > 0, 'a part of a word ("grac") suggests clinics (' + items.length + ')');
  await pg.keyboard.press('Escape'); ok((await box()).length === 0, 'Escape closes the list');
  await pg.keyboard.type('e', { delay: 40 }); await pg.waitForTimeout(150);
  const first = (await box())[0] || ''; await pg.click('.lk-sg'); await pg.waitForTimeout(500);
  ok(first && (await pg.evaluate(() => document.getElementById('vlookupResult').innerText)).length > 0, 'clicking a suggestion picks it and shows the result');
  // other fields
  await pg.evaluate(() => { document.getElementById('vlookupField').value = 'app_sn'; document.getElementById('vlookupValue').value = ''; });
  await pg.click('#vlookupValue'); await pg.keyboard.type('OP15500393', { delay: 30 }); await pg.waitForTimeout(200);
  items = await box(); ok(items.some(x => /OP155003932/.test(x)), 'app serial: "OP15500393" suggests OP155003932 with its clinic: ' + JSON.stringify(items.slice(0, 2)));
  await pg.evaluate(() => { document.getElementById('vlookupField').value = 'doctor'; document.getElementById('vlookupField').dispatchEvent(new Event('change')); document.getElementById('vlookupValue').value = ''; });
  const doc = raw.find(r => r.doctor_name && r.doctor_name.length > 4 && !/^(rts|trt|n\/?a)/i.test(r.doctor_name));
  if (doc) { await pg.click('#vlookupValue'); await pg.keyboard.type(doc.doctor_name.slice(0, 4), { delay: 30 }); await pg.waitForTimeout(200); items = await box(); ok(items.length > 0, 'doctor: "' + doc.doctor_name.slice(0, 4) + '" suggests doctors: ' + JSON.stringify(items.slice(0, 2))); }

  // the Lookup screen: serials and clinics together
  await pg.evaluate(() => { goTo('seriallookup'); document.getElementById('serialLookupInput').value = ''; });
  await pg.click('#serialLookupInput'); await pg.keyboard.type('amazing', { delay: 40 }); await pg.waitForTimeout(200);
  items = await box(); ok(items.some(x => /Amazing Grace Aesthetics/.test(x)), 'Lookup screen: "amazing" suggests the clinic: ' + JSON.stringify(items.slice(0, 2)));
  await pg.fill('#serialLookupInput', ''); await pg.click('#serialLookupInput'); await pg.keyboard.type('OP155003932'.slice(0, 9), { delay: 30 }); await pg.waitForTimeout(200);
  items = await box(); ok(items.some(x => /OP155003932/.test(x)), 'Lookup screen: a serial fragment suggests the serial: ' + JSON.stringify(items.slice(0, 2)));
  await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(1200);
  ok(/Amazing Grace/.test(await pg.evaluate(() => document.getElementById('serialLookupResult').innerText)), 'picking it shows the unit');
  // a one-letter box suggests nothing; no box left over
  await pg.fill('#serialLookupInput', ''); await pg.click('#serialLookupInput'); await pg.keyboard.type('a'); await pg.waitForTimeout(150);
  ok((await box()).length === 0, 'one letter suggests nothing');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();

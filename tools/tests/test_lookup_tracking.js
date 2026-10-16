// Lookup finds a record by serial, clinic name or tracking number. Fake rows only; writes nothing. Optional argv[2] = file.
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1300, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(() => {
    const out = {};
    const mk = (id, o) => Object.assign(mapServiceRow({ request_id: id, app_sn: 'OP155S990101', clinic_name: 'ZZ LOOKUP CLINIC', swid: 99999, status: 'shipped', technician: null, work_done: 'REPAIR', app_type: '100 S APP', checked_in_at: '2026-10-07T15:00:00Z', voided: false, priority: 'regular' }, {}), o);
    APP.data.service = [mk('SW-L1', { tracking: '1Z999AA10123456784' }), mk('SW-L2', { app_sn: '', replacement_sn: 'OP155S990102', work_done: 'REPLACEMENT FOR APP NOT HERE', tracking: '1Z999AA10123456784' }), mk('SW-L3', { app_sn: 'OP155S990103', clinic_name: 'ZZ OTHER', tracking: '1Z000000000000000' }), mk('SW-L4', { app_sn: 'OP155S990104', clinic_name: 'ZZ VOID', tracking: '1Z999AA10123456784', status: 'Voided' })];
    document.body.insertAdjacentHTML('beforeend', '<input id="serialLookupInput"><div id="serialLookupResult"></div>');
    const run = (q) => { document.getElementById('serialLookupInput').value = q; submitSerialLookup(); return document.getElementById('serialLookupResult').innerText.replace(/\s+/g, ' '); };
    out.trk = run('1z999aa10123456784'); out.trkSpaced = run(' 1Z999AA1 0123456784 '); out.clinic = run('zz lookup'); out.none = run('1Z111111111111111'); out.short = run('1Z99');
    out.serial = run('OP155S990103');
    return out;
  });
  ok(/2 records with tracking/.test(r.trk) && /OP155S990101/.test(r.trk) && /Replacement OP155S990102/.test(r.trk), 'a tracking number (any case) finds both records that carry it, and names a replacement-only record: ' + r.trk.slice(0, 160));
  ok(!/990104|ZZ VOID/.test(r.trk), 'a voided record is not listed');
  ok(/2 records with tracking/.test(r.trkSpaced), 'spaces inside a pasted tracking number are ignored');
  ok(/matching/.test(r.clinic) && /ZZ LOOKUP CLINIC/.test(r.clinic), 'clinic name search still works: ' + r.clinic.slice(0, 100));
  ok(/No serial or clinic found/.test(r.none) && /No serial or clinic found/.test(r.short), 'an unknown or too-short tracking number finds nothing');
  ok(/OP155S990103/.test(r.serial), 'serial search still works');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

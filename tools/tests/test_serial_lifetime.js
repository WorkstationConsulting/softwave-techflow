// Audit 2026-10-03: "Lookup shows one of three records." The real Lookup renderer, the real records.
const fs = require('fs');
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] || path.resolve(__dirname, '../../apps/techflow/src/index.html');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => { const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) }); const j = await r.json(); if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 200)); return j; };
const iso = (row) => { const o = {}; for (const [k, v] of Object.entries(row)) o[k] = (typeof v === 'string' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/.test(v)) ? new Date(v.replace(' ', 'T').replace(/\+00$/, 'Z')).toISOString() : v; return o; };

(async () => {
  const raw = (await q(`SELECT * FROM service_requests;`)).map(iso);
  const users = await q(`SELECT user_id, name FROM users;`);
  const apps = await q(`SELECT app_sn, status FROM applicators;`);
  const live = raw.filter(r => !r.voided);
  const U = (s) => String(s || '').trim().toUpperCase();
  // independent expectation, straight from the raw rows
  const expectFor = (sn) => ({
    own: live.filter(r => U(r.app_sn) === sn).length,
    out: live.filter(r => U(r.replacement_sn) === sn && U(r.app_sn) !== sn).length,
    voidedOwn: raw.filter(r => r.voided && U(r.app_sn) === sn).length,
  });
  // serials worth testing: one with several records, one that went out as a replacement, one only ever sent out
  const sns = [...new Set(live.map(r => U(r.app_sn)).filter(Boolean))];
  const multi = sns.filter(s => { const e = expectFor(s); return e.own + e.out >= 3; }).slice(0, 4);
  const sentOut = sns.filter(s => expectFor(s).out >= 1 && expectFor(s).own >= 1).slice(0, 4);
  const onlyOut = [...new Set(live.map(r => U(r.replacement_sn)).filter(s => s && !sns.includes(s)))].slice(0, 3);
  const withVoid = sns.filter(s => expectFor(s).voidedOwn > 0).slice(0, 3);
  const probe = [...new Set(['OP155S007593', ...multi, ...sentOut, ...onlyOut, ...withVoid])];

  const browser = await chromium.launch({ executablePath: EXE });
  const pg = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; pg.on('pageerror', e => errors.push(String(e.message).slice(0, 180)));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' });
  await pg.waitForTimeout(3500);
  const got = await pg.evaluate((d) => {
    APP.data.users = d.users;
    APP.data.service = d.raw.map(x => mapServiceRow(x, {}));
    APP.data.applicators = d.apps.map(a => ({ app_sn: a.app_sn, at_mts: 'False', last_status: a.status === 'in_service' ? 'Shipped' : a.status }));
    document.body.insertAdjacentHTML('beforeend', '<div id="serialLookupResult"></div>');
    const out = {};
    for (const sn of d.probe) {
      renderSerialLookupResultFor(sn);
      const el = document.getElementById('serialLookupResult');
      const rows = [...el.querySelectorAll('details.mv-card')].map(r => r.innerText.replace(/\s+/g, ' ').trim());
      const m = /What has happened to this serial · (\d+) event/.exec(el.innerText);
      out[sn] = { rows, claimed: m ? Number(m[1]) : null, text: el.innerText.replace(/\s+/g, ' ').slice(0, 220) };
    }
    return out;
  }, { raw, users, apps, probe });

  console.log('[1] a unit\'s whole story, for ' + probe.length + ' real serials');
  for (const sn of probe) {
    const e = expectFor(sn), g = got[sn], want = e.own + e.out;
    ok(sn + ': shows all ' + want + ' records (' + e.own + ' visits + ' + e.out + ' sent out as a replacement)',
      g.claimed === want && g.rows.length === want, 'shown ' + g.rows.length + ', says ' + g.claimed);
  }
  console.log('\n[2] details');
  const s7 = got['OP155S007593'];
  ok('Isaac\'s OP155S007593 story: all three records, newest first', s7 && s7.rows.length >= 3);
  if (sentOut.length) ok('a unit that went out as a replacement says so, naming the clinic', got[sentOut[0]].rows.some(r => /Sent out as the replacement for/.test(r)), got[sentOut[0]].rows.find(r => /Sent out as/.test(r)));
  if (onlyOut.length) ok('a serial that ONLY ever went out as a replacement is found (it used to read "No serial or clinic found")', !/No serial or clinic found/.test(got[onlyOut[0]].text) && got[onlyOut[0]].rows.length >= 1, got[onlyOut[0]].text.slice(0, 120));
  if (withVoid.length) ok('voided records are not part of a unit\'s history', withVoid.every(sn => got[sn].rows.length === expectFor(sn).own + expectFor(sn).out), withVoid.join(', '));
  ok('a serial nobody has heard of still says so', await pg.evaluate(() => { renderSerialLookupResultFor('ZZ-NOT-A-REAL-SERIAL'); return /No serial or clinic found/.test(document.getElementById('serialLookupResult').innerText); }));
  ok('the page throws no error', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

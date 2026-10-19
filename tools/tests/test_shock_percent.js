// A "%" on a number above 100 is a raw shock count that picked up a percent sign. The accounting export used to scale it by the unit's rated capacity ("100000%" on a 100-series unit became 100,000,000).
// Rules asserted on EVERY live row, with the expected values recomputed here independently of the code under test. Writes nothing. Optional argv[2] = page to test.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const service = await q("select * from service_requests where not voided order by checked_in_at desc limit 5000");
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async ({ users, service }) => {
    window.toast = () => {};
    const me = users.find(u => u.name === 'Isaac'); APP.data.users = users; APP.data.applicators = [];
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0 };
    const out = { rows: [], shockVal: {}, shockText: {}, timeline: '' };
    for (const x of service) for (const f of ['actual_shock_count', 'outgoing_shock_count']) {
      const raw = String(x[f] || '').trim(); if (!raw) continue;
      out.rows.push({ id: x.request_id, f, raw, app: x.app_type || '', norm: normalizeShockCount(raw, x.app_type) });
    }
    // shockVal on a real input
    document.getElementById('loginScreen').style.display = 'none';
    document.body.insertAdjacentHTML('beforeend', '<input id="zzShock">');
    const t = (val, unit) => { const el = document.getElementById('zzShock'); el.value = val; el.dataset.unit = unit; return shockVal('zzShock'); };
    for (const [v, u] of [['100000', '%'], ['42', '%'], ['100', '%'], ['101', '%'], ['150000', '#'], ['42%', '#'], ['', '%']]) out.shockVal[v + '|' + u] = t(v, u);
    for (const v of ['1292%', '42%', '100%', '100.5%', '', 'N/A', '321 shocks', '351,400%', '12.5%']) out.shockText[v] = shockText(v);
    const tl = (e) => { const d = document.createElement('div'); d.innerHTML = renderTimelineEvent(e); return d.textContent.replace(/\s+/g, ' '); };
    out.timeline = tl({ _kind: 'work', date: '2026-10-16', work_done: 'REFURB', clinic: 'ZZ', shock_reported: '321 shocks', shock_actual: '321%', shock_outgoing: '351400%' });
    return out;
  }, { users, service });
  await b.close();
  const capOf = (app) => { const t = (app || '').trim().toUpperCase(); if (!t) return null; if (t.startsWith('1 MIL')) return 1000000; const m = t.match(/^(\d+)/); return m ? parseInt(m[1], 10) * 1000 : null; };
  const pctRows = r.rows.filter(x => /^\d[\d,]*(\.\d+)?\s*%$/.test(x.raw.replace(/,/g, '').replace(/\s*(shocks?|shots?)\s*$/i, '')) && /%$/.test(x.raw.trim()));
  const big = pctRows.filter(x => parseFloat(x.raw.replace(/,/g, '')) > 100), small = pctRows.filter(x => parseFloat(x.raw.replace(/,/g, '')) <= 100);
  ok(big.length > 20, 'the data really contains percent-signed counts above 100 (' + big.length + ' of them): the check is not vacuous');
  ok(big.every(x => x.norm.value === String(Math.round(parseFloat(x.raw.replace(/,/g, '')))) && !x.norm.flagged), 'RULE: every "N%" with N above 100 exports as the plain number N, never scaled, never flagged (' + big.length + ' real values)');
  const old = (x) => { const c = capOf(x.app); return c == null ? null : Math.round(c * parseFloat(x.raw) / 100); };
  const wasWrong = big.filter(x => old(x) != null && old(x) > Math.max(capOf(x.app), 1e6)).length;
  ok(true, 'for reference: under the old rule ' + wasWrong + ' of those values would have exported above the unit\'s own rated capacity');
  const expSmall = (x) => { const c = capOf(x.app); return c == null ? 'NEEDS CORRECTION' : String(Math.round(c * parseFloat(x.raw) / 100)); };
  ok(small.length > 20 && small.every(x => x.norm.value === expSmall(x)), 'RULE: real percents (0-100%) convert exactly as before, by the unit\'s rated capacity (' + small.length + ' real values, recomputed independently)');
  const plain = r.rows.filter(x => /^\d+$/.test(x.raw));
  ok(plain.length > 100 && plain.every(x => x.norm.value === x.raw), 'RULE: a plain count is untouched (' + plain.length + ' real values)');
  const conv = pctRows.filter(x => parseFloat(x.raw.replace(/,/g, '')) <= 100 && capOf(x.app) != null);
  ok(conv.every(x => parseInt(x.norm.value, 10) <= capOf(x.app)), 'RULE: a converted percent never exceeds the unit\'s rated capacity');
  ok(r.shockVal['100000|%'] === '100000' && r.shockVal['101|%'] === '101', 'a number above 100 typed while the toggle is on % is saved as a count, with no percent sign: ' + JSON.stringify([r.shockVal['100000|%'], r.shockVal['101|%']]));
  ok(r.shockVal['42|%'] === '42%' && r.shockVal['100|%'] === '100%', 'real percents still get their % (42 -> 42%, 100 -> 100%)');
  ok(r.shockVal['150000|#'] === '150000' && r.shockVal['42%|#'] === '42' && r.shockVal['|%'] === '', '# mode and blank behave as before');
  ok(r.shockText['1292%'] === '1292' && r.shockText['351,400%'] === '351,400' && r.shockText['42%'] === '42%' && r.shockText['100%'] === '100%' && r.shockText['N/A'] === 'N/A' && r.shockText['321 shocks'] === '321 shocks' && r.shockText[''] === '', 'shockText: ' + JSON.stringify(r.shockText));
  ok(/Sent Out Shock Count: 351400(?!%)/.test(r.timeline) && /Shock: 321 shocks → 321(?!%)/.test(r.timeline), 'the Full Service History timeline no longer shows the stray percent sign: "' + (/Shock:[^S]*Sent Out Shock Count: \S+/.exec(r.timeline) || [''])[0] + '"');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

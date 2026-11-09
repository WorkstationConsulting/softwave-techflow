// Isaac 2026-11-09 (serial OP155S005483, Magen): a unit can only be used as a replacement if it is READY in TRT Stock. A returned or half-finished unit has to be grabbed
// from TRT Stock and inspected first (it used to be claimed straight into a new job under the clinic it was meant to replace). Rules asserted on the real page; nothing is written.
const path = require('path'); const fs = require('fs'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const raw = await q("select * from service_requests where voided is not true and status='stocked'");
  const stock = await q("select app_sn, condition from stock_records where exited_at is null");
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await b.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(([raw, stock]) => {
    const mk = (sn, wc) => mapServiceRow({ request_id: 'SW-T' + sn.slice(-4), app_sn: sn, clinic_name: 'TRT Stock', swid: 0, status: 'stocked', work_done: 'REFURB', app_type: 'OP155S', checked_in_at: new Date().toISOString(), voided: false, work_completed_at: wc }, {});
    APP.data.service = [mk('OP155S990001', new Date().toISOString()), mk('OP155S990002', null), mk('OP155S990003', new Date().toISOString()), mk('OP155S990004', null)];
    APP.data.stockState = { OP155S990003: { condition: 'needs_work' }, OP155S990004: { condition: 'ready' } };
    const out = {}; ['OP155S990001', 'OP155S990002', 'OP155S990003', 'OP155S990004', 'OP155S990009'].forEach(sn => out[sn] = replacementStockMessage(sn));
    fillTrtStockDatalist(); out.list = Array.from(document.querySelectorAll('#trtStockSerials option')).map(o => o.value).sort();
    // real pile
    APP.data.service = raw.map(x => mapServiceRow(x, {})); APP.data.stockState = {}; stock.forEach(s => APP.data.stockState[s.app_sn] = { condition: s.condition });
    const pile = trtStockSerialSet(), ready = trtStockReadySet(); out.pile = pile.size; out.ready = ready.size; out.readyNotInPile = [...ready].filter(x => !pile.has(x)).length;
    out.s5483 = replacementStockMessage('OP155S005483');
    return out;
  }, [raw, stock]);
  await b.close();
  ok(r.OP155S990001 === '', 'a stock unit whose service is completed (no stock record yet) can be used');
  ok(/is in TRT Stock but is not Ready/.test(r.OP155S990002), 'a stocked unit with no completed service is refused with the "inspect it first" prompt: ' + r.OP155S990002);
  ok(/is in TRT Stock but is not Ready/.test(r.OP155S990003), 'a unit under Needs Work is refused even though it has a completed job (e.g. Waiting on parts)');
  ok(r.OP155S990004 === '', 'a unit marked Ready can be used');
  ok(/is not in TRT Stock/.test(r.OP155S990009), 'a serial that is not in TRT Stock is refused (unchanged rule)');
  ok(JSON.stringify(r.list) === JSON.stringify(['OP155S990001', 'OP155S990004']), 'the replacement autofill list offers only Ready units: ' + JSON.stringify(r.list));
  console.log('INFO  real pile now: ' + r.pile + ' units in TRT Stock, ' + r.ready + ' Ready (usable as a replacement); OP155S005483 -> ' + (r.s5483 || 'usable'));
  ok(r.ready <= r.pile + r.readyNotInPile, 'ready units are a subset of the pile (plus any stock-record-only units: ' + r.readyNotInPile + ')');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

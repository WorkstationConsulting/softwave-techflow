// Meagan 2026-11-23 (OP155S008503): removing a replacement job puts its stock unit back in the TRT Stock pile (same condition), once, and only when it left because of that job.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage(); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    APP.session = { user_id: 'u-m', name: 'Meagan', role: 'tech' }; window.refreshServiceData = async () => {};
    let state; const inserts = [];
    sb.from = (tb) => { const ch = { tb, flags: [] }; const q = new Proxy({}, { get: (_, k) => k === 'insert' ? (row) => { if (tb === 'stock_records') inserts.push(row); return q; } : k === 'is' ? () => { ch.flags.push('open'); return q; } : k === 'not' ? () => { ch.flags.push('closed'); return q; } : k === 'then' ? (res) => res({ data: tb === 'stock_records' ? (ch.flags.includes('open') ? state.open : state.last) : [], error: null }) : () => q }); return q; };
    const job = { request_id: 'SW-4462', replacement_sn: 'OP155S008503', checked_in_at: '2026-11-23T20:39:44Z' };
    const run = async (st, svc) => { state = st; inserts.length = 0; APP.data.service = svc || []; const res = await restoreStockAfterVoid(job); return { res, n: inserts.length, cond: inserts[0] && inserts[0].condition }; };
    return {
      back: await run({ open: [], last: [{ condition: 'ready', exited_at: '2026-11-23T20:39:58Z' }] }),
      alreadyBack: await run({ open: [{ stock_record_id: 'x' }], last: [{ condition: 'ready', exited_at: '2026-11-23T20:39:58Z' }] }),
      leftEarlier: await run({ open: [], last: [{ condition: 'ready', exited_at: '2026-11-23T10:00:00Z' }] }),
      otherJobUses: await run({ open: [], last: [{ condition: 'ready', exited_at: '2026-11-23T20:39:58Z' }] }, [{ request_id: 'SW-4483', replacement_sn: 'OP155S008503', status: 'In Progress', voided: false, checked_in_at: '2026-11-23T21:06:00Z' }]),
      noReplacement: await (async () => { state = { open: [], last: [] }; return await restoreStockAfterVoid({ request_id: 'a', replacement_sn: '' }); })(),
    };
  });
  ok(r.back.res === true && r.back.n === 1 && r.back.cond === 'ready', 'the unit goes back in the pile with its old condition: ' + JSON.stringify(r.back));
  ok(r.alreadyBack.n === 0, 'not added twice if it is already in the pile');
  ok(r.leftEarlier.n === 0, 'a unit that left the pile before this job is not touched');
  ok(r.otherJobUses.n === 0, 'not returned while another live job still uses it');
  ok(r.noReplacement === false, 'a job with no replacement serial does nothing');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

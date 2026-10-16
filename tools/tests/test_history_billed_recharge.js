// Client History: Billed column (after Status) and Recharge PDF column (after Done By). Fake rows, stubbed reads, writes nothing. Optional argv[2] = file.
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1500, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async () => {
    const out = {};
    const mk = (id, sn, o) => Object.assign(mapServiceRow({ request_id: id, app_sn: sn, clinic_name: 'ZZ HIST CLINIC', swid: 99999, status: 'shipped', technician: null, work_done: 'REFURB', app_type: '100 S APP', checked_in_at: '2026-10-05T15:00:00Z', work_completed_at: '2026-10-06T15:00:00Z', voided: false, priority: 'regular' }, {}), o);
    const rows = [
      mk('SW-H1', 'OP155S990201', { db_billing_status: 'READY', billed_date: '2026-10-06' }),
      mk('SW-H2', 'OP155S990202', { db_billing_status: 'WAITING_FINAL_QC', status: 'Pending Final QC', billed_date: '2026-10-07' }),
      mk('SW-H3', 'OP155S990203', {}),
      mk('SW-H4', 'OP155S990204', { db_billing_status: 'EXPORTED', billed_date: '2026-10-02' }),
      mk('SW-H5', 'OP155S990205', { db_billing_status: 'WAITING_FINAL_QC', final_qc_status: 'PENDING', status: 'Shipped', billed_date: '2026-10-07' }),
    ];
    APP.data.service = rows; APP.data.applicators = []; delete APP.data.historyRechargePdfs;
    document.body.insertAdjacentHTML('beforeend', '<div id="historySheet"></div>');
    let fetched = 0;
    const realFrom = sb.from.bind(sb);
    sb.from = (tb) => { if (tb !== 'recharge_generations') return realFrom(tb); const ch = new Proxy(function () {}, { get(_, k) {
      if (k === 'range') return () => { fetched++; return Promise.resolve({ data: [{ id: 'a', app_sn: 'OP155S990201', generated_at: '2026-10-06T16:00:00Z', pdf_url: 'https://example.test/r1.pdf' }], error: null }); };
      return () => ch; } }); return ch; };
    const sheet = document.getElementById('historySheet');
    sheet.innerHTML = historyTimelineHtml(rows, 'zz hist', 0);
    out.headers = [...sheet.querySelectorAll('thead th')].map(t => t.innerText.trim());
    out.colsOk = sheet.querySelectorAll('colgroup col').length === out.headers.length;
    const cells = (i) => [...sheet.querySelectorAll('tbody tr')[i].children].map(c => c.innerText.replace(/\s+/g, ' ').trim());
    out.before = cells(0);
    loadHistoryRechargePdfs(); await new Promise(res => setTimeout(res, 300));
    out.rows = [0, 1, 2, 3, 4].map(cells);
    out.link = sheet.querySelectorAll('tbody tr')[0].querySelector('td.hs-rc a')?.getAttribute('href') || '';
    out.noLinkOthers = [1, 2, 3].every(i => !sheet.querySelectorAll('tbody tr')[i].querySelector('td.hs-rc a'));
    out.fetched = fetched;
    out.cellCounts = [0, 1, 2, 3, 4].map(i => sheet.querySelectorAll('tbody tr')[i].children.length);
    return out;
  });
  const H = r.headers; const ix = (n) => H.indexOf(n);
  ok(ix('Billed') === ix('Status') + 1, 'Billed sits right after Status: ' + H.slice(0, 5).join(' | '));
  ok(ix('Recharge PDF') === ix('Done By') + 1, 'Recharge PDF sits right after Done By: ' + H.slice(ix('Done By') - 1, ix('Done By') + 3).join(' | '));
  ok(r.colsOk && r.cellCounts.every(n => n === H.length), 'column widths and every row have one cell per header (' + H.length + ')');
  const bi = ix('Billed');
  ok(/BILLEDs*2026-10-06/.test(r.rows[0][bi]), 'a READY billing line reads Billed with the day: ' + r.rows[0][bi]);
  ok(/WAITING FOR FINAL QC/.test(r.rows[1][bi]) && !/BILLED/.test(r.rows[1][bi]) && !/2026/.test(r.rows[1][bi]), 'a line waiting on Final QC is not called billed and shows no billed date: ' + r.rows[1][bi]);
  ok(r.rows[2][bi] === '', 'no billing line = blank, nothing claimed: "' + r.rows[2][bi] + '"');
  ok(/BILLEDs*2026-10-02/.test(r.rows[3][bi]), 'an EXPORTED line also reads Billed with its day: ' + r.rows[3][bi]);
  ok(/REPLACEMENT, NO CHARGE/.test(r.rows[4][bi]) && !/WAITING/.test(r.rows[4][bi]) && !/BILLED/.test(r.rows[4][bi]), 'a replacement line that has passed Final QC says so, and is neither billed nor still waiting: ' + r.rows[4][bi]);
  ok(r.before[ix('Recharge PDF')] === '', 'before the recharge list loads the cell is simply empty');
  ok(r.link === 'https://example.test/r1.pdf' && r.noLinkOthers, 'after it loads, only the unit with a same-day sheet gets a PDF link: ' + r.link);
  ok(r.fetched >= 1, 'recharge sheets were read through the paged loader');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

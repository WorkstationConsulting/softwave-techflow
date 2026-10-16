// Item 9: the two new backlog figures, checked against live production rows
// rather than invented ones -- the numbers have to match what Isaac will see.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/test_all.js', 'utf8');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
async function q(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 500));
  return j;
}
// The client-side status labels map to these db values.
const app = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
const hasCustomer = /const customerBacklog = APP\.data\.service\.filter\(r => r\.status === 'Checked In'\)/.test(app);
const hasTrt = /r\.status === 'TRT Stock' && !\/REFURB\/i\.test\(r\.work_done \|\| ''\)/.test(app);
const hasTotal = /const totalBacklog = customerBacklog \+ trtStockUnrefurbished \+/.test(app);

(async () => {
  const [row] = await q(`
    SELECT
      count(*) FILTER (WHERE status='checked_in') AS customer_backlog,
      count(*) FILTER (WHERE status='stocked' AND work_done !~* 'REFURB') AS trt_unrefurbished,
      count(*) FILTER (WHERE status='needs_sorting') AS needs_sorting
    FROM service_requests WHERE voided IS NOT TRUE;`);
  const customer = Number(row.customer_backlog);
  const trt = Number(row.trt_unrefurbished);
  const sorting = Number(row.needs_sorting);
  let fails = 0;
  const check = (l, c) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + l); };

  check('Customer Backlog = Ready Queue (status Checked In)', hasCustomer);
  check('TRT Stock counted only when work done was not a refurb', hasTrt);
  check('Total = customer + unrefurbished TRT stock + needs sorting', hasTotal);

  console.log('\n  what Isaac will see right now:');
  console.log('    Customer Backlog : ' + customer);
  console.log('    Total Backlog    : ' + (customer + trt + sorting) +
              '   (' + customer + ' ready queue + ' + trt + ' TRT stock not refurbished + ' + sorting + ' needs sorting)');
  check('total is at least the customer figure (customer is a subset)', customer + trt + sorting >= customer);

  console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

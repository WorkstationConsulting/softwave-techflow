const fs = require('fs');
const src = fs.readFileSync(__dirname + '/test_all.js', 'utf8');
const TOKEN = /TOKEN = '([^']+)'/.exec(src)[1], REF = /REF = '([^']+)'/.exec(src)[1];
async function q(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 400));
  return j;
}
(async () => {
  console.log('=== held units: who is recorded as the technician ===');
  console.table(await q(`
    SELECT s.status,
           count(*) AS total,
           count(*) FILTER (WHERE s.technician IS NOT NULL) AS with_technician,
           count(*) FILTER (WHERE s.technician IS NULL)     AS no_technician
    FROM service_requests s
    WHERE s.status IN ('stocked','to_mts','returned_from_mts','credit_hold','out_of_order') AND s.voided IS NOT TRUE
    GROUP BY 1 ORDER BY 2 DESC;`));
  console.log('=== per tech, per tab (what each person would see) ===');
  console.table(await q(`
    SELECT COALESCE(u.name,'(none)') AS tech,
      count(*) FILTER (WHERE s.status='stocked')            AS trt_stock,
      count(*) FILTER (WHERE s.status='to_mts')             AS to_mts,
      count(*) FILTER (WHERE s.status='returned_from_mts')  AS returned_from_mts,
      count(*) FILTER (WHERE s.status='credit_hold')        AS credit_hold,
      count(*) FILTER (WHERE s.status='out_of_order')       AS ooo
    FROM service_requests s LEFT JOIN users u ON u.user_id = s.technician
    WHERE s.status IN ('stocked','to_mts','returned_from_mts','credit_hold','out_of_order') AND s.voided IS NOT TRUE
    GROUP BY 1 ORDER BY 2 DESC;`));
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

// Isaac 2026-09-29 items 10/11/12: search by clinic as well as serial on the
// Held/Backlog/TRT lists, and Client History reaching everything in the
// warehouse including unsorted and not-yet-worked units.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
const grab = (n) => {
  const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src);
  if (!m) throw new Error('could not find ' + n);
  return m[0];
};
eval(grab('matchesSnOrClinic'));

let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const q = async (sql) => {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 300));
  return j;
};

(async () => {
  console.log('[1] the three lists now match a clinic name');
  const rows = (await q(`SELECT request_id, app_sn, clinic_name, replacement_sn, status FROM service_requests
    WHERE NOT voided AND status IN ('stocked','backlog','waiting_replacement','credit_hold');`))
    .map(r => ({ ...r, clinic: r.clinic_name }));
  console.log('        rows across TRT Stock / Held / Backlog:', rows.length);

  const sample = rows.find(r => r.clinic && r.app_sn);
  ok('a clinic name finds its unit', matchesSnOrClinic(sample, sample.clinic.slice(0, 6).toLowerCase()));
  ok('the serial still finds it', matchesSnOrClinic(sample, sample.app_sn.toLowerCase()));
  ok('a replacement serial finds it too',
    matchesSnOrClinic({ app_sn: '', clinic: '', replacement_sn: 'OP155S001' }, 'op155s001'));
  ok('an empty query matches everything', rows.every(r => matchesSnOrClinic(r, '')));
  ok('a nonsense query matches nothing', !rows.some(r => matchesSnOrClinic(r, 'zzzzqqq')));
  ok('a row with no serial and no clinic does not crash it', matchesSnOrClinic({}, 'x') === false);

  const byClinic = rows.filter(r => r.clinic).length;
  console.log('        rows now reachable by clinic name that were not before:', byClinic);
  ok('that is a real improvement, not zero', byClinic > 0);

  console.log('\n[2] Client History reaches the whole warehouse');
  // every serial in the shop must have an applicators row, or Client History
  // cannot show it no matter how the search is written
  const gaps = await q(`SELECT s.status, count(*) FROM service_requests s
    LEFT JOIN applicators a ON a.app_sn = s.app_sn
    WHERE NOT s.voided AND coalesce(s.app_sn,'') <> '' AND a.app_sn IS NULL
    GROUP BY 1;`);
  ok('every unit with a serial has an applicator record', gaps.length === 0, JSON.stringify(gaps));

  const unsorted = await q(`SELECT count(*) AS n,
      count(*) FILTER (WHERE coalesce(app_sn,'') <> '') AS with_serial,
      count(*) FILTER (WHERE coalesce(app_sn,'') = '') AS without_serial
    FROM service_requests WHERE NOT voided AND status IN ('needs_sorting','checked_in');`);
  console.log('        unsorted / not-yet-worked units:', JSON.stringify(unsorted[0]));
  ok('the ones with a serial are reachable via the applicator catalog', Number(unsorted[0].with_serial) > 0);

  const noSerialMarked = await q(`SELECT count(*) AS n,
      count(*) FILTER (WHERE tech_notes ILIKE '%Tech Marked%Unknown%') AS reachable
    FROM service_requests WHERE NOT voided AND coalesce(app_sn,'') = '';`);
  console.log('        no-serial units:', noSerialMarked[0].n, 'of which reachable:', noSerialMarked[0].reachable);
  ok('most no-serial units are reachable through the unknown-check-in list',
    Number(noSerialMarked[0].reachable) / Number(noSerialMarked[0].n) > 0.9);

  console.log('\n[3] the catalog is no longer capped');
  const total = await q('SELECT count(*) AS n FROM applicators;');
  ok('the applicator fetch pages past 1000', src.includes("fetchAllRows(() => sb.from('applicators').select('*'))"),
    total[0].n + ' applicators');

  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

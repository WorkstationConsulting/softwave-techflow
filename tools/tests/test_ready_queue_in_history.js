// Isaac, still: "the client history still doesn't show apps in the ready queue".
// Rebuild Client History's pipeline exactly as the LIVE code does and ask, for
// every unit currently in the Ready Queue, whether it is findable.
const fs = require('fs');
const t = fs.readFileSync(__dirname + '/test_all.js', 'utf8');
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
const esc = (s) => String(s == null ? '' : s);

(async () => {
  const [apps, custs, svc] = await Promise.all([
    q("SELECT app_sn, current_customer_swid, created_at FROM applicators;"),
    q("SELECT swid, clinic_name FROM customers WHERE account_type='clinic';"),
    q(`SELECT request_id, swid, clinic_name, app_sn, status, work_completed_at, checked_in_at, created_at, tech_notes, voided
       FROM service_requests WHERE NOT voided;`),
  ]);

  const custMap = {}; custs.forEach(c => custMap[String(c.swid)] = { clinic: esc(c.clinic_name) });

  // refreshApplicatorsData's statsBySn -- note it keys off r.date, which the
  // client sets from work_completed_at, NOT the arrival date.
  const statsBySn = {};
  svc.forEach(r => {
    if (!r.app_sn) return;
    const date = (r.checked_in_at || '').slice(0, 10);   // mapServiceRow: date = checked_in_at
    const s = statsBySn[r.app_sn] || (statsBySn[r.app_sn] = { last: '', lastClinic: '' });
    if (!s.last || date > s.last) { s.last = date; s.lastClinic = r.clinic_name; }
  });

  const applicators = apps.map(a => {
    const c = custMap[String(a.current_customer_swid)];
    const st = statsBySn[a.app_sn] || { last: '', lastClinic: '' };
    const clinicName = st.lastClinic || (c && c.clinic) || '';   // the LIVE fixed line
    return { app_sn: a.app_sn, current_owner_clinic: clinicName ? esc(clinicName) : '',
      current_owner_swid: String(a.current_customer_swid ?? ''), last_serviced: st.last };
  });

  const search = (term) => {
    const s = term.toLowerCase();
    return applicators.filter(a => (a.app_sn || '').toLowerCase().includes(s)
      || (a.current_owner_clinic || '').toLowerCase().includes(s)
      || (a.current_owner_swid || '').toLowerCase().includes(s));
  };

  const ready = svc.filter(r => r.status === 'checked_in');
  console.log('units in the Ready Queue:', ready.length, '\n');

  let bySn = 0, byClinic = 0, neither = [];
  for (const r of ready) {
    const snOk = r.app_sn ? search(r.app_sn).length > 0 : false;
    const clOk = search(r.clinic_name).some(a => a.app_sn === r.app_sn);
    if (snOk) bySn++;
    if (clOk) byClinic++;
    if (!snOk || !clOk) neither.push({ r, snOk, clOk });
  }
  console.log('findable by SERIAL      :', bySn, 'of', ready.length);
  console.log('findable by CLINIC NAME :', byClinic, 'of', ready.length);

  console.log('\nthe ones that still fail:');
  neither.slice(0, 12).forEach(({ r, snOk, clOk }) => {
    const a = applicators.find(x => x.app_sn === r.app_sn);
    console.log('  ' + r.request_id + '  sn=' + (r.app_sn || '(none)') + '  clinic="' + r.clinic_name + '"');
    console.log('      by serial: ' + snOk + '   by clinic: ' + clOk);
    console.log('      applicator row: ' + (a ? 'clinic="' + a.current_owner_clinic + '"  last_serviced="' + a.last_serviced + '"' : 'NONE'));
  });

  // the "no query yet" browse list, which is what you see before typing
  const recent = applicators.filter(a => a.last_serviced)
    .sort((a, b) => (b.last_serviced || '').localeCompare(a.last_serviced || '')).slice(0, 25);
  const readyInBrowse = ready.filter(r => recent.some(a => a.app_sn === r.app_sn)).length;
  console.log('\nthe default browse list (before typing) shows ' + recent.length + ' units;');
  console.log('Ready Queue units among them: ' + readyInBrowse);
  console.log('applicators with NO last_serviced at all: ' + applicators.filter(a => !a.last_serviced).length);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

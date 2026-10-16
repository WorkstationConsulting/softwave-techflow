// Isaac 2026-09-28: a unit visible in Ready Queue and Serial Lookup does not
// show in Client History, by clinic name OR serial.
// Rebuild Client History's real data pipeline from live rows and find out what
// it can and cannot see.
const fs = require('fs');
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
    q("SELECT app_sn, app_type, status, current_customer_swid, created_at FROM applicators;"),
    q("SELECT swid, clinic_name, doctor_name FROM customers WHERE account_type='clinic';"),
    q("SELECT request_id, swid, clinic_name, app_sn, status, work_done, work_completed_at, voided FROM service_requests WHERE NOT voided;"),
  ]);
  console.log('applicators:', apps.length, '| clinic customers:', custs.length, '| service rows:', svc.length);

  // --- customers, exactly as refreshCustomersData builds them --------------
  const customers = custs.map(c => ({ swid: String(c.swid), clinic: esc(c.clinic_name), primary_doctor: esc(c.doctor_name) }));
  const custMap = {}; customers.forEach(c => custMap[c.swid] = c);

  // --- per-serial stats from service rows, as refreshApplicatorsData does --
  const statsBySn = {};
  svc.forEach(r => {
    if (!r.app_sn) return;
    const s = statsBySn[r.app_sn] || (statsBySn[r.app_sn] = { lastClinic: '', last: '' });
    const d = (r.work_completed_at || '').slice(0, 10);
    if (!s.last || d > s.last) { s.last = d; s.lastClinic = r.clinic_name; }
  });

  const build = (useBug) => apps.map(a => {
    const c = custMap[a.current_customer_swid];
    const st = statsBySn[a.app_sn] || { lastClinic: '', last: '' };
    // useBug = the shipped line: `c ? c.clinic_name : st.lastClinic`
    // fixed   = prefer the customer's real clinic, fall back to the service row
    const clinicName = useBug === 'bug' ? (c ? c.clinic_name : st.lastClinic)
      : useBug === 'custfirst' ? ((c && c.clinic) || st.lastClinic)
      : (st.lastClinic || (c && c.clinic) || '');
    return { app_sn: a.app_sn, current_owner_clinic: clinicName ? esc(clinicName) : '', current_owner_swid: String(a.current_customer_swid ?? '') };
  });

  const buggy = build('bug'), custFirst = build('custfirst'), fixed = build('svcfirst');
  const isPlaceholder = n => !n || n.startsWith('(Unlogged') || n === 'TRT Stock' || n === 'MTS Hold';
  const usable = l => l.filter(a => !isPlaceholder(a.current_owner_clinic)).length;
  console.log('\nunits with a REAL, searchable clinic name:');
  console.log('  today (shipped)        :', usable(buggy));
  console.log('  customer-first fix     :', usable(custFirst));
  console.log('  service-row-first fix  :', usable(fixed));

  const blankNow = buggy.filter(a => !a.current_owner_clinic).length;
  const blankFixed = fixed.filter(a => !a.current_owner_clinic).length;
  console.log('\nApplicators showing NO clinic in Client History today :', blankNow, 'of', apps.length);
  console.log('Applicators that would show no clinic once fixed      :', blankFixed);
  console.log('Units that GAIN a searchable clinic name from the fix :', blankNow - blankFixed);

  // which ones does the customer-match path actually affect?
  const matched = apps.filter(a => custMap[a.current_customer_swid]).length;
  console.log('\napplicators whose swid matches a customer row         :', matched);
  console.log('  ...of those, how many show a clinic today           :',
    buggy.filter(a => custMap[apps.find(x => x.app_sn === a.app_sn).current_customer_swid] && a.current_owner_clinic).length);

  // --- the real search, as search_history runs it --------------------------
  const search = (list, term) => {
    const s = term.toLowerCase();
    return list.filter(a => (a.app_sn || '').toLowerCase().includes(s)
      || (a.current_owner_clinic || '').toLowerCase().includes(s)
      || (a.current_owner_swid || '').toLowerCase().includes(s));
  };
  for (const term of ['Allexa', 'OP155001001']) {
    console.log('\nsearch "' + term + '"  ->  today: ' + search(buggy, term).length + ' hit(s), fixed: ' + search(fixed, term).length + ' hit(s)');
    search(fixed, term).slice(0, 3).forEach(a => console.log('    ' + a.app_sn + '  clinic=' + JSON.stringify(a.current_owner_clinic)));
  }

  // sample of clinics that vanish today
  const lost = fixed.filter((a, i) => a.current_owner_clinic && !buggy[i].current_owner_clinic);
  console.log('\nsample of units whose clinic is invisible today (' + lost.length + ' total):');
  lost.slice(0, 8).forEach(a => console.log('    ' + a.app_sn + '  ' + a.current_owner_clinic));
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

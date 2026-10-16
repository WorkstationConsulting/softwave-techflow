// Isaac 2026-09-29 follow-up: a formula under each KPI, and clinic before
// App SN in My History.
//
// The formulas are only worth having if they match the real calculation, so
// this checks each caption against the code that produces the number -- not
// against what the label sounds like it means.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

console.log('[1] every KPI has a formula');
const calls = [...src.matchAll(/miniKpi\('([^']*)',\s*([^,]+),\s*'([^']+)'(?:,\s*'([^']*)')?\)/g)]
  .map(m => ({ cls: m[1], value: m[2].trim(), label: m[3], formula: m[4] }));
console.log('        KPIs found:', calls.length);
ok('all eleven are there', calls.length === 11, calls.length + '');
const missing = calls.filter(c => !c.formula);
ok('none is left without one', missing.length === 0, missing.map(c => c.label).join(', '));
calls.forEach(c => console.log('   ' + c.label.padEnd(26) + c.formula));

console.log('\n[2] each formula matches the real calculation');
const body = src.slice(src.indexOf('const completedRows'), src.indexOf("document.getElementById('liveKpisCompact')"));
const get = (label) => (calls.find(c => c.label === label) || {}).formula || '';

ok('Current Backlog caption lists exactly the four statuses it sums',
  /\['Checked In', 'TRT Stock', 'Needs Sorting', 'Credit Hold'\]/.test(src)
  && get('Current Backlog') === 'Checked In + TRT Stock + Needs Sorting + Credit Hold');
ok('Customer Backlog caption says Checked In only, and warns it overlaps',
  /customerBacklog = APP\.data\.service\.filter\(r => r\.status === 'Checked In'\)/.test(src)
  && /Checked In only/.test(get('Customer Backlog')) && /not extra/.test(get('Customer Backlog')));
ok('Total Backlog caption matches its three parts',
  /totalBacklog = customerBacklog \+ trtStockUnrefurbished \+/.test(src)
  && get('Total Backlog') === 'Checked In + TRT Stock not yet refurbed + Needs Sorting');
ok('Avg Wait is check-in to grab',
  /businessDaysBetweenTs\(r\.checked_in_at, r\.grabbed_at\)/.test(body) && /check-in .* a tech grabbing it/.test(get('Avg Wait Before Pickup')));
ok('Avg Repair is grab to work finished',
  /businessDaysBetweenTs\(r\.grabbed_at, r\.work_completed_at\)/.test(body) && /grabbed .* work finished/.test(get('Avg Repair Time')));
ok('Avg Turnaround is check-in to work finished',
  /turnaroundOf = r => businessDaysBetweenTs\(r\.checked_in_at, r\.work_completed_at\)/.test(src)
  && /check-in .* work finished/.test(get('Avg Turnaround Today')));
ok('Received Today is scoped to Taylor, and says so',
  /checked_in_by === taylorId/.test(src) && /Taylor/.test(get('Received Today')));
ok('Oldest Waiting is measured from check-in on Ready Queue rows',
  /readyRows = APP\.data\.service\.filter\(r => r\.status === 'Checked In'/.test(src)
  && /Ready Queue/.test(get('Oldest Waiting Applicator')) && /check-in/.test(get('Oldest Waiting Applicator')));
ok('First Pass Yield describes a QC pass rate, not a work count',
  /firstPassCleanAll\/qcCompletedAll\.size/.test(src) && /Final QC/.test(get('First Pass Yield')));
ok('the weekly one says it runs from Sunday',
  /startOfWeek\.setDate\(now\.getDate\(\) - now\.getDay\(\)\)/.test(src) && /Sunday/.test(get('Avg Turnaround This Week')));
ok('no caption claims a unit is counted twice',
  !calls.some(c => /\+/.test(c.formula) && /Customer Backlog/.test(c.label)));

console.log('\n[3] it renders safely');
ok('the formula line is optional', src.includes("${formula ? `<div class=\"kpi-mini-f\">${formula}</div>` : ''}"));
ok('it has its own style', src.includes('.kpi-mini-f {'));
ok('quieter than the label above it', /\.kpi-mini-f \{[^}]*opacity: \.85/.test(src));

console.log('\n[4] My History columns');
ok('header is Clinic then App SN',
  src.includes('<th>Clinic</th><th>App SN</th><th>Work</th><th>Status</th><th>Checked In</th><th>Last Service</th>'));
// Changed 2026-10-03: the clinic cell is now ${clinicCell}, which is r.clinic except for a stock unit
// used for a replacement (TRT Stock, "used for replacement for <clinic>"). Clinic is still first.
ok('the cells follow the header', src.includes('<td>${clinicCell}</td><td class="sn">${r.app_sn}</td>')
  && /const clinicCell = stockFor[\s\S]{0,260}: r\.clinic;/.test(src));
ok('the old order is gone from My History',
  !src.includes('<th>App SN</th><th>Clinic</th><th>Work</th><th>Status</th><th>Checked In</th>'));
ok('other tables are untouched', (src.match(/<th>App SN<\/th><th>Clinic<\/th>/g) || []).length === 3);

console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
process.exit(bad === 0 ? 0 : 1);

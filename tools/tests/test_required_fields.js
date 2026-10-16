// Isaac 2026-09-29: make the remaining recharge field mandatory on a refurb,
// and require a real part on a repair. Runs the REAL validation branch against
// a stand-in DOM, for every work type, so nothing else starts blocking.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

// Lift the two guards out of saveInlineUpdate and run them for real.
const fn = /const actualShockVal = [\s\S]*?\n  \}\r?\n  \/\/ Isaac 2026-09-29: "make it compulsory[\s\S]*?\n  \}/.exec(src);
if (!fn) { console.log('FAIL  could not find the two guards'); process.exit(1); }
const guards = fn[0];

const run = ({ work, markDone = true, shock = '340000', elPos = '20777', ref110 = '100%', ref1116 = '100%', parts = '' }) => {
  const els = {
    'js-X': { value: shock }, 'jelpos-X': { value: elPos }, 'jelecsn-X': { value: '' },
    'jref110-X': { value: ref110 }, 'jref1116-X': { value: ref1116 },
  };
  let blocked = null;
  const body = guards.replace(/\breturn;/g, 'return _t;');
  const f = new Function('document', 'getRepairTags', 'toast', 'markDone', 'wu', 'w', 'id',
    'let _t=null;' + body + '; return _t;');
  blocked = f(
    { getElementById: (k) => els[k] || null },
    () => parts,
    (m) => { blocked = m; },
    markDone, work, work, 'X'
  );
  // toast captured the message; the function returns after calling it
  return blocked;
};
// simpler: capture via the toast callback
const check = (opts) => {
  let msg = null;
  const els = {
    'js-X': { value: opts.shock ?? '340000' }, 'jelpos-X': { value: opts.elPos ?? '20777' },
    'jelecsn-X': { value: '' }, 'jref110-X': { value: opts.ref110 ?? '100%' }, 'jref1116-X': { value: opts.ref1116 ?? '100%' },
  };
  const f = new Function('document', 'getRepairTags', 'toast', 'markDone', 'wu', 'w', 'id', guards + '; return null;');
  try {
    f({ getElementById: (k) => els[k] || null }, () => opts.parts ?? '', (m) => { msg = m; },
      opts.markDone ?? true, opts.work, opts.work, 'X');
  } catch (e) { return 'THREW: ' + e.message; }
  return msg;
};

console.log('[1] refurb needs every recharge figure');
ok('REFURB with everything filled passes', check({ work: 'REFURB', parts: 'motor-board' }) === null);
ok('REFURB missing Actual Shock Count is blocked', /Actual Shock Count/.test(check({ work: 'REFURB', shock: '' }) || ''));
ok('REFURB missing El_Pos is still blocked', /El_Pos/.test(check({ work: 'REFURB', elPos: '' }) || ''));
ok('REFURB missing Ref Drive 11-16 is still blocked', /Reference Drive/.test(check({ work: 'REFURB', ref1116: '' }) || ''));

console.log('\n[2] a repair needs a real part');
ok('REPAIR with a motor part passes', check({ work: 'REPAIR', parts: 'motor-board' }) === null);
ok('REPAIR with no parts at all is blocked', /other than the electrode/.test(check({ work: 'REPAIR', parts: '' }) || ''));
ok('REPAIR with ONLY an electrode part is blocked', /other than the electrode/.test(check({ work: 'REPAIR', parts: 'electrode-replaced' }) || ''));
ok('REPAIR with only no-problem-found is blocked', /other than the electrode/.test(check({ work: 'REPAIR', parts: 'no-problem-found' }) || ''));
ok('electrode PLUS a real part passes', check({ work: 'REPAIR', parts: 'electrode-replaced, motor-replaced' }) === null);
ok('REPAIR-REFURB is covered too', /other than the electrode/.test(check({ work: 'REPAIR-REFURB', parts: 'electrode-replaced' }) || ''));
ok('a housing part counts', check({ work: 'REPAIR', parts: 'strain-relief-repair' }) === null);
ok('a pressure sensor part counts', check({ work: 'REPAIR', parts: 'pressure-sensor-replaced' }) === null);

console.log('\n[3] nothing else starts blocking');
for (const w of ['CHECKED/CLEANED', 'RETURN TO STOCK', 'REPLACEMENT', 'REPLACEMENT FOR APP NOT HERE', 'REPAIR-SENT TO MTS', 'SCRAP'])
  ok(w + ' is unaffected', check({ work: w, parts: '', shock: '', elPos: '' }) === null);

console.log('\n[4] saving without transferring is never blocked');
ok('REFURB saved (not transferred) with empty fields is fine', check({ work: 'REFURB', markDone: false, shock: '', elPos: '' }) === null);
ok('REPAIR saved (not transferred) with no parts is fine', check({ work: 'REPAIR', markDone: false, parts: '' }) === null);

console.log('\n[5] the card shows it');
ok('Parts Replaced is marked required on a repair',
  src.includes("Parts Replaced / Reason${['REPAIR','REPAIR-REFURB'].includes(currentWork) ? ' *' : ''}"));
ok('Electrode Serial stays optional', src.includes('Electrode Serial <span style="color:var(--faint);font-weight:400">(optional, N/A if blank)</span>'));

console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
process.exit(bad === 0 ? 0 : 1);

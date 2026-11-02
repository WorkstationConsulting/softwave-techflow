// "Clinic that got the replacement" (Isaac 2026-11-02): runs the REAL rtsReplacedContinue + logClinicReplacedStock against a stubbed database.
// Rules: the clinic is saved with the row when the column exists; when it does not (migration 90 not run) the row is still saved without it, the check-in is never blocked, and the person is told;
// "No / N/A" never saves a clinic; no clinic typed saves none.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
const grab = (n) => { const m = new RegExp('(?:async )?function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src); if (!m) throw new Error('could not find ' + n); return m[0]; };
const els = {}; const el = (id) => (els[id] = els[id] || { value: '', checked: false, style: {} });
global.document = { getElementById: el, querySelector: () => null }; global.closeModal = () => {};
const toasts = []; global.toast = (t) => toasts.push(t);
global.APP = { session: { user_id: 'u1' } }; global.appSnLooksValid = () => true; global.clinicIsTrtStock = (c) => /^trt stock$/i.test(c || '');
let inserts = [], columnExists = true;
global.sb = { from: (t) => ({ insert: async (row) => { inserts.push(row); if (!columnExists && 'replaced_clinic' in row) return { error: { message: 'column "replaced_clinic" does not exist' } }; return { error: null }; } }) };
eval(['openRtsReplacedAsk', 'rtsReplacedContinue', 'logClinicReplacedStock'].map(grab).join('\n') + ';let rtsReplacedInfo=null,rtsReplacedAnswered=false,rtsReplacedPending=null;global.__ask=openRtsReplacedAsk;global.__set=(v)=>{rtsReplacedInfo=v};global.__cont=rtsReplacedContinue;global.__log=logClinicReplacedStock;global.__get=()=>rtsReplacedInfo;');
// the functions above close over their own copies of the three state variables, so drive them through the real continue handler
async function answer({ yes, serial, clinic }) {
  els.rtsReplYes = { checked: !!yes }; els.rtsReplNo = { checked: !yes }; els.rtsReplSn = { value: serial || '' }; els.rtsReplClinic = { value: clinic || '' };
  els.ciSn = { value: 'OP155S900123' }; els.ciClinic = { value: 'Fake Origin Clinic' };
  inserts = []; toasts.length = 0;
  __cont(); await __log({ request_id: 'SW-90101' }, 'ci');
}
(async () => {
  // the prompt is filled in with the clinic typed on the check-in form (Isaac 2026-11-02: "just have it populate the clinic name she types in")
  els.rtsReplacedModal = { classList: { add() {} } }; els.rtsReplClinic = { value: 'stale' }; els.ciClinic = { value: '  Fake Origin Clinic ' };
  __ask(() => {}, 'ci');
  ok('the prompt\'s Clinic name starts as the clinic typed on the check-in form', els.rtsReplClinic.value === 'Fake Origin Clinic');
  els.mwCiClinic = { value: 'Other Fake Clinic' }; __ask(() => {}, 'mwCi');
  ok('...and the same for Taylor\'s My Work check-in form', els.rtsReplClinic.value === 'Other Fake Clinic');
  els.ciClinic = { value: 'TRT Stock' }; __ask(() => {}, 'ci');
  ok('a clinic typed as "TRT Stock" is not used (it names no clinic)', els.rtsReplClinic.value === '');
  els.ciClinic = { value: 'Fake Origin Clinic' }; __ask(() => {});
  ok('opened with no form named: the field starts empty', els.rtsReplClinic.value === '');
  await answer({ yes: true, serial: 'OP155S900777', clinic: '  Fake Receiving Clinic ' });
  ok('yes + clinic: saved with the clinic (trimmed)', inserts.length === 1 && inserts[0].replaced_clinic === 'Fake Receiving Clinic' && inserts[0].replaced_by_serial === 'OP155S900777');
  await answer({ yes: true, serial: 'OP155S900777', clinic: '' });
  ok('yes, no clinic typed: no clinic column sent', inserts.length === 1 && !('replaced_clinic' in inserts[0]));
  await answer({ yes: false, serial: '', clinic: 'Should be ignored' });
  ok('No / N/A never saves a clinic', inserts.length === 1 && inserts[0].replaced_by_serial === 'N/A' && !('replaced_clinic' in inserts[0]));
  columnExists = false;
  await answer({ yes: true, serial: 'OP155S900777', clinic: 'Fake Receiving Clinic' });
  ok('column missing: the row is still saved, without the clinic', inserts.length === 2 && 'replaced_clinic' in inserts[0] && !('replaced_clinic' in inserts[1]) && inserts[1].replaced_by_serial === 'OP155S900777');
  ok('...and the person is told it needs migration 90', toasts.some(t => /migration 90/.test(t)));
  console.log(bad ? '\n' + bad + ' FAILED' : '\nALL PASSED'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });

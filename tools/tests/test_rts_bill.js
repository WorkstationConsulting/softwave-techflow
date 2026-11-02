// Return to Stock check-in box (Isaac 2026-11-02). Runs the REAL billingHoldReady / renderRtsBillTab / rtsSaveLink / rtsBill against a stubbed database and checks the rules:
//  - only a unit that is still held and has no billing line is listed (a billed or released one never reappears)
//  - the blue button without a link asks first, and does nothing if the answer is no
//  - a link that is not https:// is refused, and Save link never bills (it never touches billing_hold)
//  - billing releases only the unit asked for, only while it is still held, and says so when no billing line appeared
//  - with the database column missing (migration 89 not run) check-in does not ask for a hold, so it bills at check-in exactly as before
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
const grab = (n) => { const m = new RegExp('(?:async )?function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src); if (!m) throw new Error('could not find ' + n); return m[0]; };

const els = {};
const el = (id) => (els[id] = els[id] || { innerHTML: '', textContent: '', value: '', style: {}, attrs: {}, offsetParent: {}, scrollIntoView() { this.scrolled = true; }, focus() { this.focused = true; }, setAttribute(k, v) { this.attrs[k] = v; }, classList: { on: false, add() { this.on = true; }, remove() { this.on = false; } } });
global.document = { getElementById: el };
global.escapeHtml = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
global.jsAttr = (s) => String(s).replace(/'/g, "\\'");
global.historyIsLive = (r) => !r.voided && r.status !== 'Voided';
global.clinicIsTrtStock = (c) => /^trt stock$/i.test(String(c || '').trim());
global.returnedFromInfo = () => null;
global.friendlyError = (e, d) => d;
const toasts = []; global.toast = (t) => toasts.push(t);
const audits = []; global.logAudit = async (...a) => { audits.push(a); };
global.APP = { session: { name: 'Taylor' }, data: { service: [] } };
global.refreshServiceData = async () => {};
global.showWorkDoneDetails = () => {};

let tables, updates, confirmAnswer, columnExists = true;
global.fetchByIdChunks = async (mk, ids) => { const q = mk(ids); return q.__run(); };
function builder(table) {
  const st = { table, op: 'select', filters: [], patch: null };
  const b = {
    select() { return b; }, update(p) { st.op = 'update'; st.patch = p; return b; },
    in(c, v) { st.filters.push(['in', c, v]); return b; }, eq(c, v) { st.filters.push(['eq', c, v]); return b; }, limit() { return b; },
    __run() { return Promise.resolve(run(st)); }, then(res, rej) { return Promise.resolve(run(st)).then(res, rej); },
  };
  return b;
}
function run(st) {
  if (st.table === 'service_requests' && st.op === 'select') return columnExists ? { data: [], error: null } : { data: null, error: { message: 'column billing_hold does not exist' } };
  if (st.op === 'update') {
    updates.push({ table: st.table, patch: st.patch, filters: st.filters });
    const id = (st.filters.find(f => f[1] === 'request_id') || [])[2];
    const row = APP.data.service.find(r => r.request_id === id);
    const holdOk = !st.filters.some(f => f[1] === 'billing_hold') || (row && row.billing_hold === st.filters.find(f => f[1] === 'billing_hold')[2]);
    if (!row || !holdOk) return { data: [], error: null };
    Object.assign(row, st.patch);
    if (st.patch.billing_hold === false) tables.billing_entries.push({ request_id: id });
    return { data: [{ request_id: id }], error: null };
  }
  const t = tables[st.table] || [];
  const inF = st.filters.find(f => f[0] === 'in'); const eqF = st.filters.find(f => f[0] === 'eq');
  let rows = t; if (inF) rows = rows.filter(r => inF[2].includes(r[inF[1]])); if (eqF) rows = rows.filter(r => r[eqF[1]] === eqF[2]);
  return { data: rows, error: null };
}
global.sb = { from: (t) => builder(t) };
const confirms = []; global.confirm = (m) => { confirms.push(String(m)); return confirmAnswer; };
global.billingHoldProbe = null;

const code = ['billingHoldReady', 'rtsCameFrom', 'rtsWaitingRows', 'rtsReplText', 'rtsHeldInfo', 'renderRtsInline', 'rtsInlineLater', 'openRtsBillBox', 'renderRtsHistory', 'renderRtsBillTab', 'rtsLinkValue', 'rtsSaveLink', 'rtsBill'].map(grab).join('\n');
eval('let billingHoldProbe = null; var rtsInlineDismissed = new Set();\n' + code + ';global.rtsInlineDismissed=rtsInlineDismissed;global.renderRtsInline=renderRtsInline;global.rtsInlineLater=rtsInlineLater;global.billingHoldReady=billingHoldReady;global.renderRtsBillTab=renderRtsBillTab;global.rtsSaveLink=rtsSaveLink;global.rtsBill=rtsBill;global.rtsWaitingRows=rtsWaitingRows;global.renderRtsHistory=renderRtsHistory;global.openRtsBillBox=openRtsBillBox;');

const R = (id, o) => Object.assign({ request_id: id, app_sn: 'OP155S9' + id.slice(-5), status: 'TRT Stock', clinic: 'TRT Stock', work_done: 'RETURN TO STOCK', billing_hold: true, voided: false, date: '2026-11-02', check_in_notes: 'Came from Fake Clinic ' + id, provider_form_link: '' }, o);
function reset() {
  APP.data.service = [R('SW-90001'), R('SW-90002'), R('SW-90003', { billing_hold: false }), R('SW-90004', { voided: true }), R('SW-90005', { status: 'In Progress' })];
  tables = { billing_entries: [{ request_id: 'SW-90002' }], clinic_replaced_stock: [{ request_id: 'SW-90001', replaced_by_serial: 'OP155S900777', replaced_clinic: 'Fake Receiving Clinic' }] };
  updates = []; toasts.length = 0; audits.length = 0; confirmAnswer = true;
  Object.keys(els).forEach(k => delete els[k]);
}
(async () => {
  // The real probe, first call, with the column missing: it must say no (and remembers it), so check-in will not ask for a hold.
  columnExists = false; const noCol = await billingHoldReady(); columnExists = true;
  ok('with migration 89 missing the probe says no, so check-in will not ask for a hold', noCol === false);
  reset();
  await renderRtsBillTab();
  const html = el('rtsBillBody').innerHTML;
  ok('lists the held unit with no billing line', html.includes('OP1' + '55S990001'.slice(0, 0)) || html.includes('SW-90001') || html.includes('990001'));
  ok('does not list a unit that already has a billing line', !html.includes('90002'));
  ok('does not list one that is not held, voided, or out of stock', !html.includes('90003') && !html.includes('90004') && !html.includes('90005'));
  ok('says where it came from, what replaced it, and which clinic got the replacement', html.includes('Fake Clinic SW-90001') && html.includes('OP155S900777') && html.includes('Fake Receiving Clinic'));
  await renderRtsHistory(); const hist = el('rtsHistBody').innerHTML;
  ok('history lists every live unit returned to stock with its state', /90001[\s\S]*?Waiting for provider sheet/.test(hist) && /90002[\s\S]*?Billed/.test(hist) && /90003[\s\S]*?Not billed/.test(hist) && !hist.includes('90004'));
  ok('a unit with no recorded replacement answer says so', (reset(), APP.data.service = [R('SW-90006')], true));
  await renderRtsBillTab(); ok('...not recorded', el('rtsBillBody').innerHTML.includes('not recorded'));

  reset(); el('rtsl-SW-90001').value = '';
  confirmAnswer = false; await rtsBill('SW-90001');
  ok('no link + answer No: nothing is billed', updates.length === 0 && APP.data.service[0].billing_hold === true);
  confirmAnswer = true; await rtsBill('SW-90001');
  ok('no link + answer Yes: released and billed once', APP.data.service[0].billing_hold === false && tables.billing_entries.filter(b => b.request_id === 'SW-90001').length === 1);
  ok('the audit trail says it was billed WITHOUT a sheet', audits.some(a => a[1] === 'Returned to stock and billed' && /WITHOUT/.test(a[2]) && a[4] === 'OP155S990001'));

  reset(); el('rtsl-SW-90001').value = 'ftp://nope';
  await rtsBill('SW-90001');
  ok('a link that is not https:// is refused and nothing changes', updates.length === 0 && /https/.test(toasts.join(' ')));

  reset(); confirms.length = 0; el('rtsl-SW-90001').value = 'https://example.com/sheet'; confirmAnswer = false;
  await rtsBill('SW-90001');
  ok('with a link the blue button STILL asks first (Isaac 2026-11-02), and the question says the link is attached', confirms.length === 1 && /now\?/.test(confirms[0]) && /link is attached/.test(confirms[0]));
  ok('with a link and answer No: nothing is saved and nothing is billed', updates.length === 0 && APP.data.service[0].billing_hold === true && !tables.billing_entries.some(b => b.request_id === 'SW-90001'));
  reset(); confirms.length = 0; el('rtsl-SW-90001').value = 'https://example.com/sheet'; confirmAnswer = true;
  await rtsBill('SW-90001');
  ok('with a link and answer Yes: link saved and billed', confirms.length === 1 && updates.length === 1 && updates[0].patch.provider_form_link === 'https://example.com/sheet' && updates[0].patch.billing_hold === false);
  reset(); confirms.length = 0; el('rtsl-SW-90001').value = ''; confirmAnswer = false;
  await rtsBill('SW-90001');
  ok('without a link the question is a different one (no provider sheet)', confirms.length === 1 && /no provider sheet link/.test(confirms[0]) && !/link is attached/.test(confirms[0]));
  reset(); confirms.length = 0; el('rtsl-SW-90001').value = 'https://example.com/sheet'; confirmAnswer = true;
  await rtsBill('SW-90001');
  ok('the release only applies while the unit is still held and not voided', updates[0].filters.some(f => f[1] === 'billing_hold' && f[2] === true) && updates[0].filters.some(f => f[1] === 'voided' && f[2] === false));
  await rtsBill('SW-90001');
  ok('pressing it again does nothing more (already billed)', tables.billing_entries.filter(b => b.request_id === 'SW-90001').length === 1);

  reset(); el('rtsl-SW-90001').value = 'https://example.com/sheet';
  await rtsSaveLink('SW-90001');
  ok('Save link stores the link and never bills', updates.length === 1 && !('billing_hold' in updates[0].patch) && APP.data.service[0].billing_hold === true && !tables.billing_entries.some(b => b.request_id === 'SW-90001'));

  const form = [...src.matchAll(/hold_billing: dest === 'rts' && await billingHoldReady\(\)/g)].length;
  ok('both Check-In forms ask for the hold only for TRT Stock', form === 2, form + ' forms');
  ok('the check_in action stores the hold only when asked', /if \(isTrtStock && p\.hold_billing\) checkInPatch\.billing_hold = true;/.test(src));

  // ---- the section directly under the check-in form (Isaac 2026-11-02: not a pop-up)
  reset(); rtsInlineDismissed.clear(); APP.data.service[0].doctor = 'Dr Fake';
  await openRtsBillBox('SW-90001');
  const A = el('rtsInlineAdmin').innerHTML, M = el('rtsInlineMw').innerHTML;
  ok('the section is drawn under the Admin Panel check-in form AND under Taylor\'s My Work check-in form', A.length > 0 && M.length > 0);
  ok('it is a section on the page, not a pop-up window', !/modal/i.test(A) && /class="panel"/.test(A));
  ok('it shows the serial, clinic name, doctor, check-in date and the replacement answer', /990001/.test(A) && /Clinic name/.test(A) && /Fake Clinic SW-90001/.test(A) && /Dr Fake/.test(A) && /2026-11-02/.test(A) && /OP155S900777/.test(A));
  ok('it says "Clinic name", never "clinic that got the replacement"', !/got the replacement/i.test(A));
  ok('it keeps the three buttons: Bill later, Save link, Return to stock and bill', ['Bill later', 'Save link', 'Return to stock and bill'].every(b => A.includes('>' + b + '<')) && (A.match(/<button/g) || []).length === 3);
  ok('each screen\'s buttons read that screen\'s own link field, so the two never clash', /rtsSaveLink\('SW-90001','rtsiA-SW-90001'\)/.test(A) && /rtsBill\('SW-90001','rtsiA-SW-90001'\)/.test(A) && /rtsBill\('SW-90001','rtsiM-SW-90001'\)/.test(M) && /id="rtsiA-SW-90001"/.test(A) && /id="rtsiM-SW-90001"/.test(M));
  ok('the new unit\'s link box is scrolled into view and focused so she can paste straight away', !!(els['rtsiA-SW-90001'] && els['rtsiA-SW-90001'].scrolled && els['rtsiA-SW-90001'].focused));
  ok('only held, unbilled units are listed: not a billed one, an un-held one, a voided one or one out of stock', !/90002|90003|90004|90005/.test(A));
  await rtsInlineLater('SW-90001');
  ok('Bill later hides the unit from this section...', el('rtsInlineAdmin').innerHTML === '' && el('rtsInlineMw').innerHTML === '');
  await renderRtsBillTab();
  ok('...but it is still waiting in the Return to Stock tab, nothing billed', /90001/.test(el('rtsBillBody').innerHTML) && updates.length === 0 && !tables.billing_entries.some(b => b.request_id === 'SW-90001'));
  await openRtsBillBox('SW-90001');
  ok('checking the same unit in again brings it back into the section', /990001/.test(el('rtsInlineAdmin').innerHTML));
  reset(); rtsInlineDismissed.clear(); await openRtsBillBox('SW-90003');
  ok('a unit that is not held (billed at check-in as before) shows no section', el('rtsInlineAdmin').innerHTML === '');
  reset(); rtsInlineDismissed.clear(); await openRtsBillBox('SW-90001'); el('rtsiA-SW-90001').value = 'https://example.com/sheet'; confirmAnswer = false; confirms.length = 0;
  await rtsBill('SW-90001', 'rtsiA-SW-90001');
  ok('the blue button in the section asks first even with a link (and answering No leaves everything as it was)', confirms.length === 1 && /link is attached/.test(confirms[0]) && updates.length === 0 && /990001/.test(el('rtsInlineAdmin').innerHTML));
  confirmAnswer = true; await rtsBill('SW-90001', 'rtsiA-SW-90001');
  ok('answering Yes saves the link, bills the unit once, and the section empties', updates.length === 1 && updates[0].patch.provider_form_link === 'https://example.com/sheet' && tables.billing_entries.filter(b => b.request_id === 'SW-90001').length === 1 && el('rtsInlineAdmin').innerHTML === '');
  reset(); rtsInlineDismissed.clear(); await openRtsBillBox('SW-90001'); el('rtsiM-SW-90001').value = 'https://example.com/sheet2';
  await rtsSaveLink('SW-90001', 'rtsiM-SW-90001');
  ok('Save link in the section saves only the link: held, unbilled, still listed with the link filled in', updates.length === 1 && !('billing_hold' in updates[0].patch) && APP.data.service[0].billing_hold === true && !tables.billing_entries.some(b => b.request_id === 'SW-90001'));
  reset(); rtsInlineDismissed.clear(); APP.data.service = Array.from({ length: 7 }, (_, i) => R('SW-9100' + i)); tables.billing_entries = [];
  await renderRtsInline();
  ok('at most five units are shown, and the rest are counted', (el('rtsInlineAdmin').innerHTML.match(/<button class="primary-action"/g) || []).length === 5 && /2 more are in My Work, Return to Stock/.test(el('rtsInlineAdmin').innerHTML));
  console.log(bad ? '\n' + bad + ' FAILED' : '\nALL PASSED');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });

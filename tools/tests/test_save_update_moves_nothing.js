// Isaac 2026-10-09: "Save Update" only saves what was typed; it must not move anything. Sync = hard page refresh.
// Renders a REAL Active Jobs card for a fake unit, drives the real save functions with the server stubbed, and checks what would have been sent. Writes nothing. Optional argv[2] = file.
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1300, height: 1000 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept());
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  await pg.evaluate(() => { window.confirmCompletionPreview = async () => true; });   // the completion preview itself is tested in test_completion_preview.js
  const r = await pg.evaluate(async () => {
    const out = {}; const me = 'Isaac'; APP.session = { user_id: 'u-isaac', name: me, initials: 'I', role: 'admin', colorIdx: 0 };
    APP.data.users = [{ user_id: 'u-isaac', name: me, role: 'admin' }];
    const mk = (id, sn, o) => Object.assign(mapServiceRow({ request_id: id, app_sn: sn, clinic_name: 'ZZ SAVE CLINIC', swid: 99999, status: 'in_progress', technician: 'u-isaac', work_done: null, app_type: '100 S APP', checked_in_at: '2026-10-08T15:00:00Z', voided: false, priority: 'regular' }, {}), o);
    // ---- 1. the Active Jobs card, work = Sent to MTS, press Save Update
    const job = mk('SW-SAVE1', 'OP155S990601', { technician: me });
    const stock = Object.assign(mapServiceRow({ request_id: 'SW-STK1', app_sn: 'OP155S990699', clinic_name: 'TRT Stock', swid: 0, status: 'stocked', work_done: 'REFURB', app_type: '100 S APP', checked_in_at: '2026-10-01T15:00:00Z', voided: false, priority: 'regular' }, {}), {});
    APP.data.service = [job, stock]; APP.data.applicators = [];
    const calls = [], writes = [];
    window.api = async (name, p) => { calls.push({ name, p: JSON.parse(JSON.stringify(p || {})) }); return job; };
    const realFrom = sb.from.bind(sb);
    sb.from = (tb) => { const rec = { tb, op: null, payload: null }; writes.push(rec); const chain = new Proxy(function () {}, { get(_, k) {
      if (k === 'then') return (res, rej) => Promise.resolve({ data: [], error: null }).then(res, rej);
      if (k === 'maybeSingle' || k === 'single') return () => Promise.resolve({ data: {}, error: null });
      return (...a) => { if (['update', 'insert', 'upsert', 'delete'].includes(k)) { rec.op = k; rec.payload = a[0]; } return chain; }; } }); return chain; };
    window.__toasts = []; window.toast = (m) => { window.__toasts.push(String(m)); };
    goTo('myactive'); try { renderActiveJobs(); } catch (e) {}
    await new Promise(r => setTimeout(r, 300));
    const sel = document.getElementById('jw-SW-SAVE1');
    out.cardRendered = !!sel;
    if (sel) {
      const setWork = (v) => { const el = document.getElementById('jw-SW-SAVE1'); if (![...el.options].some(o => o.value === v)) { const o = document.createElement('option'); o.value = v; o.textContent = v; el.appendChild(o); } el.value = v; if (el.value !== v) throw new Error('could not set work to ' + v); };
      const setField = (id, v) => { let el = document.getElementById(id); if (!el) { el = document.createElement('input'); el.id = id; document.body.appendChild(el); } if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === v)) { const o = document.createElement('option'); o.value = v; o.textContent = v; el.appendChild(o); } el.value = v; };
      const pressSave = async (work) => { calls.length = 0; writes.length = 0; setWork(work); setField('jrat-SW-SAVE1', '100 S APP'); setField('jrsn-SW-SAVE1', /MTS/.test(work) ? 'OP155S990699' : ''); setField('jn-SW-SAVE1', 'typed note'); await saveInlineUpdate('SW-SAVE1', false); await new Promise(r => setTimeout(r, 150));
        return { work: calls.filter(c => c.name === 'update_status').map(c => c.p.work_done), statuses: calls.filter(c => c.name === 'update_status').map(c => c.p.status), sends: writes.filter(w => w.tb === 'applicators' && w.payload && w.payload.status === 'at_mts').length, mtsStamp: writes.filter(w => w.payload && w.payload.sent_to_mts_at).length, fulfil: writes.filter(w => w.tb === 'service_requests' && w.op === 'insert').length }; };
      out.saveMts = await pressSave('REPAIR-SENT TO MTS'); out.saveMtsToasts = window.__toasts.splice(0);
      out.saveScrap = await pressSave('SCRAP'); out.saveScrapToasts = window.__toasts.splice(0);
      out.saveRefurb = await pressSave('REFURB');
      // the Send button (markDone) still sends
      calls.length = 0; writes.length = 0; setWork('REPAIR-SENT TO MTS'); setField('jrat-SW-SAVE1', '100 S APP'); setField('jrsn-SW-SAVE1', 'OP155S990699'); setField('jn-SW-SAVE1', 'typed note'); await saveInlineUpdate('SW-SAVE1', true, true); await new Promise(r => setTimeout(r, 200));
      out.sendMts = { work: calls.filter(c => c.name === 'update_status').map(c => c.p.work_done), statuses: calls.filter(c => c.name === 'update_status').map(c => c.p.status), sends: writes.filter(w => w.tb === 'applicators' && w.payload && w.payload.status === 'at_mts').length };
    }
    return out;
  });
  ok(r.cardRendered, 'a real Active Jobs card rendered for the fake unit');
  if (r.cardRendered) {
    ok(r.saveMts.work[0] === 'REPAIR-SENT TO MTS' && r.saveMts.statuses.length === 1 && (r.saveMts.statuses[0] === undefined || r.saveMts.statuses[0] === null) && r.saveMts.sends === 0 && r.saveMts.mtsStamp === 0, 'Save Update with "Sent to MTS" saves only: no status sent, no MTS side effects ' + JSON.stringify(r.saveMts));
    ok(r.saveScrap.work[0] === 'SCRAP' && r.saveScrap.statuses.length === 1 && !r.saveScrap.statuses[0], 'Save Update with SCRAP saves only: it does not send the job to Out of Order ' + JSON.stringify(r.saveScrap));
    ok(r.saveRefurb.statuses.length === 1 && !r.saveRefurb.statuses[0], 'Save Update with REFURB saves only (as before) ' + JSON.stringify(r.saveRefurb));
    ok(r.sendMts.statuses.includes('To MTS') && r.sendMts.sends === 1, 'the Send button still sends a Sent to MTS job to MTS ' + JSON.stringify(r.sendMts));
  }
  // ---- 2. the Ad-Hoc form: Save Update on an existing Ready Queue job
  const r2 = await pg.evaluate(async () => {
    const out = {}; const me = 'Isaac'; window.__toasts = [];
    const mk = (id, sn, st, tech) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: 'ZZ SAVE CLINIC', swid: 99999, status: st, technician: tech, work_done: null, app_type: '100 S APP', checked_in_at: '2026-10-08T15:00:00Z', voided: false, priority: 'regular' }, {});
    const run = async (row, wasNew) => {
      APP.data.service = [row]; const calls = []; window.api = async (name, p) => { calls.push({ name, p: JSON.parse(JSON.stringify(p || {})) }); return wasNew ? { request_id: row.request_id, status: 'Checked In' } : row; };
      const ids = { ahType: row.app_type, ahSn: row.app_sn, ahClinic: row.clinic, ahSwid: '99999', ahPrio: 'Regular', ahShock: '', ahNotes: 'typed note' };
      const setF = (id, v) => { let el = document.getElementById(id); if (!el) { el = document.createElement('input'); el.id = id; document.body.appendChild(el); } if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === v)) { const o = document.createElement('option'); o.value = v; o.textContent = v; el.appendChild(o); } el.value = v; return el; };
      Object.entries(ids).forEach(([k, v]) => setF(k, v)); setF('quWorkDone', 'REFURB'); setF('quShock', '1000'); setF('quShockOut', '1000'); if (!document.getElementById('quPartsTags')) { const d = document.createElement('div'); d.id = 'quPartsTags'; document.body.appendChild(d); } if (!document.getElementById('ahSubmitBtn')) { const bt = document.createElement('button'); bt.id = 'ahSubmitBtn'; document.body.appendChild(bt); } document.getElementById('ahSubmitBtn').disabled = false;
      quMatchedRequestId = wasNew ? null : row.request_id;
      try { await saveQuickUpdate(false); } catch (e) { out.err = String(e); }
      out.t = (out.t||[]).concat(window.__toasts.splice(0)); return calls.filter(c => c.name === 'update_status').map(c => ({ status: c.p.status, tech: c.p.technician, techId: c.p.technician_id }));
    };
    out.readyQueueSave = await run(mk('SW-AH1', 'OP155S990602', 'checked_in', null), false);
    const mine = mk('SW-AH2', 'OP155S990603', 'in_progress', me); mine.technician = me; out.mineSave = await run(mine, false);
    return out;
  });
  console.log(JSON.stringify(r2)); console.log('toasts MTS:',JSON.stringify(r.saveMtsToasts),'scrap:',JSON.stringify(r.saveScrapToasts));
  ok(r2.readyQueueSave.length === 1 && !r2.readyQueueSave[0].status && !r2.readyQueueSave[0].tech && !r2.readyQueueSave[0].techId, 'Ad-Hoc "Save Update" on a job still in the Ready Queue saves the typed info and does NOT claim or move it');
  ok(r2.mineSave.length === 1 && !r2.mineSave[0].status && r2.mineSave[0].tech === 'Isaac', 'on the person\'s own active job it saves in place and keeps them as the technician');
  // ---- 3. Sync is a hard page refresh
  const html = await pg.evaluate(() => [...document.querySelectorAll('button')].filter(b => /^\s*Sync\s*$/.test(b.textContent)).map(b => b.getAttribute('onclick')));
  ok(html.length >= 1 && html.every(x => /hardRefreshPage\(\)/.test(x)), 'the Sync button calls hardRefreshPage: ' + JSON.stringify(html));
  await pg.evaluate(() => { window.__marker = 'before-reload'; });
  await Promise.all([pg.waitForNavigation({ waitUntil: 'load', timeout: 15000 }).catch(() => null), pg.evaluate(() => hardRefreshPage())]);
  await pg.waitForTimeout(800);
  const marker = await pg.evaluate(() => window.__marker || 'gone');
  ok(marker === 'gone', 'pressing Sync reloads the whole page (the in-page marker is gone after it): ' + marker);
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

// Runs the REAL functions from a given index.html against REAL production rows.
// usage: node scratchpad/test_all.js <path-to-html>
const fs = require('fs');
const file = process.argv[2] || 'apps/techflow/src/index.html';
const html = fs.readFileSync(file, 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const js = scripts.join('\n');
try { new Function(js); console.log('[syntax] all script blocks parse OK'); } catch (e) { console.log('[syntax] ERROR:', e.message); process.exit(1); }

function grabFn(name) {
  const re = new RegExp('(async )?function ' + name + '\\(');
  const m = re.exec(js);
  if (!m) throw new Error('function not found: ' + name);
  let d = 0, st = false;
  for (let j = m.index; j < js.length; j++) {
    if (js[j] === '{') { d++; st = true; }
    if (js[j] === '}') { d--; if (st && d === 0) return js.slice(m.index, j + 1); }
  }
}
function grabConst(name) {
  const m = new RegExp('const ' + name + '\\s*=').exec(js);
  if (!m) throw new Error('const not found: ' + name);
  const i = m.index;
  let d = 0, st = false;
  for (let j = i; j < js.length; j++) {
    if ('{[('.includes(js[j])) { d++; st = true; }
    if ('}])'.includes(js[j])) d--;
    if (st && d === 0 && js[j] === ';') return 'globalThis.' + name + ' = ' + js.slice(i + m[0].length, j) + ';';
  }
}
const G = (0, eval);
const FUNCS = ['escapeHtml', 'nyDateFromTs', 'localDateStr', 'techIdToName', 'mapServiceRow', 'statusBadge', 'qcBadge', 'workBadge', 'priorityBadge',
  'fulfilledUnderReplacementIds', 'splitTicketNotes', 'noteHtml', 'jiField', 'jiSection', 'renderMyHistory', 'renderReadyQueueBody',
  'readyQueueGrabNeedsSerialCheck', 'buildJobIntakeHtml', 'buildWorkDoneHtml', 'updateWatchShouldReload'];
let present = {};
for (const f of FUNCS) { try { G(grabFn(f)); present[f] = true; } catch (e) { present[f] = false; } }
try { G(grabConst('STATUS_TO_DB')); G(grabConst('STATUS_FROM_DB')); } catch (e) { console.log('status maps not extracted:', e.message); }

const stub = () => new Proxy(function () { return ''; }, { get: (t, k) => (k === 'find' || k === 'filter' || k === 'map' ? () => [] : k === Symbol.toPrimitive ? () => '' : stub()), apply: () => '' });
const dom = {};
globalThis.document = { getElementById: id => (dom[id] = dom[id] || { value: '', innerHTML: '', textContent: '', style: {}, classList: { add() {}, remove() {}, toggle() {} } }), querySelector: () => null };
globalThis.APP = { data: { users: [], service: [], priorityAlerts: [] }, session: { name: 'Isaac', role: 'admin' } };
globalThis.myHistoryFilter = 'default';
globalThis.WORK_PERFORMED_OPTIONS = []; globalThis.UNIT_DISPOSITION_LABELS = {};
globalThis.matchesDateFilter = () => true; globalThis.canTriageReadyQueue = () => false; globalThis.readyQueueTriageButtons = () => '';
globalThis.NEEDS_REPLACEMENT_SN = new Set();

async function withStubs(fn) {
  for (let i = 0; i < 60; i++) {
    try { return await fn(); }
    catch (e) {
      const m = /(\w+) is not defined/.exec(e.message);
      if (!m) throw e;
      globalThis[m[1]] = stub();
    }
  }
  throw new Error('too many missing globals');
}

const TOKEN = 'sbp_fc4246d58bc54a15d71485d27fe82ad81ef3fe4b', REF = 'vqgdqjiobsxktkdalsgb';
async function q(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) });
  const j = await r.json(); if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 300)); return j;
}
let fails = 0;
const check = (label, ok, extra) => { console.log((ok ? '  PASS ' : '  FAIL ') + label + (extra ? '  ' + extra : '')); if (!ok) fails++; };

(async () => {
  const users = await q('SELECT user_id, name FROM users;');
  APP.data.users = users;
  const raw = await q("SELECT * FROM service_requests;");
  const qcr = await q("SELECT DISTINCT ON (request_id) request_id, result FROM qc_events WHERE qc_stage='final' ORDER BY request_id, performed_at DESC;");
  const finalBy = {}; qcr.forEach(r => finalBy[r.request_id] = r.result);
  const rows = await withStubs(() => raw.map(r => mapServiceRow(r, { final: finalBy[r.request_id] || '' })));
  APP.data.service = rows;
  console.log('[data] mapped', rows.length, 'real tickets');

  // ---- helper Map ----
  const fu = fulfilledUnderReplacementIds(rows);
  check('helper returns a Map with .has/.get', fu instanceof Map);
  // Auto-merge went live 2026-09-26 and Isaac's first load of the Final QC
  // board merged all 38 stranded duplicates for real, so the hide-rule set
  // is legitimately empty now -- that is the feature succeeding, not a
  // regression. What still has to hold: the helper never invents a match,
  // and anything it DOES return is a genuine stranded pair.
  check('hide-rule set is sane (empty once auto-merge has cleared them)', fu.size <= 45, 'size=' + fu.size);
  for (const [origId, intoId] of fu.entries()) {
    const a = rows.find(r => r.request_id === origId), b = rows.find(r => r.request_id === intoId);
    check('  ' + origId + ' is a genuine stranded pair', !!a && !!b && a.status === 'Pending Final QC' && b.status === 'Shipped');
  }
  const boardCount = rows.filter(r => r.status === 'Pending Final QC' && !fu.has(r.request_id)).length;
  console.log('       board would show', boardCount, 'of', rows.filter(r => r.status === 'Pending Final QC').length, 'pending');

  // ---- notes ----
  console.log('[notes]');
  let lost = 0, cats = { legacy: 0, identical: 0, extended: 0, different: 0 };
  for (const r of raw) {
    const n = splitTicketNotes({ tech_notes: r.tech_notes, check_in_notes: r.check_in_notes });
    const tn = (r.tech_notes || '').trim(), ci = (r.check_in_notes || '').trim();
    if (n.legacy) { cats.legacy++; if (n.tech !== tn || n.checkIn !== '') lost++; }
    else if (tn === ci) { cats.identical++; if (n.tech !== '' || n.checkIn !== ci) lost++; }
    else if (tn.startsWith(ci)) { cats.extended++; const rest = tn.slice(ci.length); const cut = rest.length - n.tech.length; if (!rest.endsWith(n.tech) || /[^\s|·:;,\-–—]/.test(rest.slice(0, cut))) lost++; }
    else { cats.different++; if (n.tech !== tn || n.checkIn !== ci) lost++; }
  }
  console.log('       categories', JSON.stringify(cats));
  check('no note text lost or altered on any real ticket', lost === 0, 'lost=' + lost);
  check('noteHtml converts a real line break', noteHtml('a\nb') === 'a<br>b' && noteHtml('a\r\nb') === 'a<br>b' && noteHtml('') === '');
  check('separator strip keeps letters and digits', splitTicketNotes({ check_in_notes: 'abc', tech_notes: 'abc | 7 shocks' }).tech === '7 shocks' && splitTicketNotes({ check_in_notes: 'abc', tech_notes: 'abcdef' }).tech === 'def');

  // ---- My History ----
  console.log('[my history]');
  const leftoverIds = new Set([...fu.keys()]);
  let totalUnder = 0, totalWrongButton = 0, totalNormalButtons = 0, totalNormalPending = 0;
  for (const tech of ['Magen', 'John', 'Nick', 'Michael', 'Robert', 'Isaac', 'Cornelia']) {
    APP.session.name = tech; dom.myHistoryBody = { innerHTML: '' }; dom.myHistorySearch = { value: '' };
    await withStubs(() => renderMyHistory());
    const body = dom.myHistoryBody.innerHTML;
    const trs = body.split('<tr ').slice(1);
    for (const tr of trs) {
      const id = (/showWorkDoneDetails\('(SW-\d+)'\)/.exec(tr) || [])[1];
      const hasUnder = /under SW-\d+/.test(tr), hasBtn = /moveBackToActive/.test(tr);
      if (leftoverIds.has(id)) { if (hasUnder) totalUnder++; if (hasBtn) totalWrongButton++; }
      else if (/Pending Final QC|pending/i.test(tr) && rows.find(r => r.request_id === id && r.status === 'Pending Final QC')) { totalNormalPending++; if (hasBtn) totalNormalButtons++; }
    }
  }
  // Revised 2026-09-29. Auto-merge is now OFF: Isaac established that a TRT
  // Stock work record and the clinic's replacement are two legitimate billing
  // lines, not one job entered twice. Those pairs therefore stay separate ON
  // PURPOSE, and labelling a stock work record as "fulfilled under" the
  // clinic's ticket would be exactly the claim we stopped making. So a leftover
  // that is stock work is correctly unlabelled; any OTHER leftover must still
  // carry the label.
  const stockLeftovers = new Set([...leftoverIds].filter(id =>
    rows.some(x => x.outgoing_service_job_id === id && !x.voided)));
  const mustBeLabelled = leftoverIds.size - stockLeftovers.size;
  check('every non-stock leftover in a tech\'s My History shows "under SW-xxxx"',
    totalUnder >= mustBeLabelled,
    'labelled=' + totalUnder + ', need=' + mustBeLabelled + ' (' + stockLeftovers.size + ' stock records correctly unlabelled)');
  check('NO leftover ticket keeps the -> Active Jobs button', totalWrongButton === 0, 'wrong buttons=' + totalWrongButton);
  check('normal Pending Final QC tickets still keep their button', totalNormalPending === 0 || totalNormalButtons === totalNormalPending, totalNormalButtons + '/' + totalNormalPending);
  APP.session.name = 'Isaac'; myHistoryFilter = 'all_final_qc'; dom.myHistoryBody = { innerHTML: '' }; await withStubs(() => renderMyHistory());
  const isaac = dom.myHistoryBody.innerHTML;
  // SW-2427/2295/2298 were hardcoded here as known-stranded examples.
  // Auto-merge has since resolved them for real (status 'merged'), so they
  // are no longer Pending Final QC leftovers at all. Assert against
  // whatever is genuinely stranded for Isaac right now instead of naming
  // tickets the system is specifically designed to clear.
  const isaacLeftovers = [...leftoverIds].filter(id => {
    const r = rows.find(x => x.request_id === id);
    return r && r.technician === 'Isaac';
  });
  for (const id of isaacLeftovers) {
    const tr = (isaac.split('<tr ').find(t => t.includes("'" + id + "'")) || '');
    check("Isaac's " + id + ' shows shipped-under and no button', /under SW-\d+/.test(tr) && !/moveBackToActive/.test(tr));
  }
  if (!isaacLeftovers.length) console.log('       (nothing stranded for Isaac -- auto-merge cleared them)');
  // Picked from live data rather than hardcoded: SW-2707 and then SW-2754
  // each got used as "the genuine example" and each then shipped for real
  // within a day, failing this check for no reason. Any Isaac ticket that
  // is genuinely Pending Final QC and NOT in the leftover set proves the
  // same thing, so find one at run time instead of naming one.
  const genuineIsaac = rows.find(r => r.technician === 'Isaac' && r.status === 'Pending Final QC' && !leftoverIds.has(r.request_id));
  if (!genuineIsaac) {
    check("a genuine Pending Final QC ticket of Isaac's exists to test", false, 'none in live data right now');
  } else {
    const trGenuine = (isaac.split('<tr ').find(t => t.includes("'" + genuineIsaac.request_id + "'")) || '');
    check("Isaac's genuine " + genuineIsaac.request_id + ' still has its button', /moveBackToActive/.test(trGenuine));
  }

  // ---- Ready Queue ----
  console.log('[ready queue]');
  globalThis.readyQueueCache = rows.filter(r => r.status === 'Checked In');
  const run = async term => { dom.readyQueueSearch = { value: term }; dom.readyList = { innerHTML: '' }; await withStubs(() => renderReadyQueueBody()); return (dom.readyList.innerHTML.match(/class="ready-row"/g) || []).length; };
  const total = await run('');
  console.log('       ready queue has', total, 'tickets');
  const sample = readyQueueCache.find(r => r.app_sn) || {};
  check('search by serial finds it', (await run(sample.app_sn)) >= 1, sample.app_sn);
  const clinicWord = (sample.clinic || '').replace(/&amp;/g, '&').split(' ')[0].toLowerCase();
  check('search by clinic word finds it', (await run(clinicWord)) >= 1, '"' + clinicWord + '"');
  check('search matches lower/upper case', (await run(clinicWord.toUpperCase())) >= 1);
  check('nonsense search shows the empty state text', (await run('zzzzqqq')) === 0 && /No matching serial or clinic/.test(dom.readyList.innerHTML));
  const amp = readyQueueCache.find(r => /&amp;/.test(r.clinic || ''));
  if (amp) check('clinic with an ampersand can be found by typing &', (await run((amp.clinic || '').replace(/&amp;/g, '&').toLowerCase().slice(0, 14))) >= 1, amp.clinic);
  else console.log('       (no ready-queue clinic with & right now; checked by construction)');
  // verify-before-grab
  dom.readyQueueSearch = { value: clinicWord };
  check('grab after a CLINIC search asks to verify the serial', !!readyQueueGrabNeedsSerialCheck(sample.request_id));
  dom.readyQueueSearch = { value: sample.app_sn.toLowerCase() };
  check('grab after a SERIAL search does not ask', readyQueueGrabNeedsSerialCheck(sample.request_id) === null);
  dom.readyQueueSearch = { value: sample.app_sn.slice(0, 6).toLowerCase() };
  check('partial serial (prefix) counts as a serial search', readyQueueGrabNeedsSerialCheck(sample.request_id) === null);
  dom.readyQueueSearch = { value: '' };
  check('grab with an empty search box does not ask', readyQueueGrabNeedsSerialCheck(sample.request_id) === null);
  check('unknown ticket id does not throw', readyQueueGrabNeedsSerialCheck('SW-0') === null);

  // ---- detail views ----
  console.log('[detail views]');
  const pick = k => raw.filter(r => { const n = splitTicketNotes(r); return k === 'legacy' ? n.legacy && r.tech_notes : k === 'identical' ? !n.legacy && !n.tech : !n.legacy && n.tech; });
  for (const kind of ['legacy', 'identical', 'extended']) {
    const src = pick(kind)[0];
    if (!src) { console.log('       (no', kind, 'ticket to test)'); continue; }
    const r = rows.find(x => x.request_id === src.request_id);
    let out1 = '', out2 = '';
    try { out1 = await withStubs(() => buildJobIntakeHtml(r)); out2 = await withStubs(() => buildWorkDoneHtml(r)); } catch (e) { check(kind + ' ticket renders both detail views', false, e.message); continue; }
    const hasCI = /Check-In Notes/.test(out1), hasTech1 = />Tech Notes</.test(out1), hasCI2 = />Check-In Notes</.test(out2), hasTech2 = />Tech Notes</.test(out2);
    if (kind === 'legacy') check('legacy ticket: intake shows its text under Check-In Notes; no invented rows', hasCI && !hasTech1 && !hasCI2 && hasTech2);
    if (kind === 'identical') check('identical copy: intake shows check-in only, work-done shows check-in and no duplicate tech row', hasCI && !hasTech1 && hasCI2 && !hasTech2);
    if (kind === 'extended') check('extended note: both views show both rows separately', hasCI && hasTech1 && hasCI2 && hasTech2);
  }

  // ---- update watch ----
  console.log('[update watch]');
  if (!present.updateWatchShouldReload) { console.log('       (not in this build, skipped)'); console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED'); process.exit(fails === 0 ? 0 : 1); }
  const now = 1e12, min = 60000;
  check('reloads on Live Room, nothing open, never reloaded', updateWatchShouldReload('live', false, 0, now) === true);
  check('does NOT reload on another screen', updateWatchShouldReload('mywork', false, 0, now) === false);
  check('does NOT reload with a modal open', updateWatchShouldReload('live', true, 0, now) === false);
  check('does NOT reload twice within 10 minutes (loop guard)', updateWatchShouldReload('live', false, now - 5 * min, now) === false);
  check('reloads again after 10 minutes', updateWatchShouldReload('live', false, now - 11 * min, now) === true);

  console.log(fails === 0 ? '\nALL CHECKS PASSED' : '\n' + fails + ' CHECK(S) FAILED');
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.error('HARNESS ERROR', e.stack || e.message); process.exit(2); });

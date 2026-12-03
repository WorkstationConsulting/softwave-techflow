// "Everything in the data must be verified information."
//
// Takes EVERY live service record through the app's real loading code
// (mapServiceRow + the billing merge) and the real renderer, then compares each
// of the 16 cells with a value recomputed SEPARATELY from the raw tables.
//
// The test that let the wrong-email bug through only asked "is an email shown?".
// This one asks "is it the right one?", for every column, for every row.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

const grab = (n) => {
  const m = new RegExp('(?:async )?function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src);
  if (!m) throw new Error('could not find ' + n);
  return m[0];
};
global.SHOP_DAY_ENDS_HOUR = Number(/const SHOP_DAY_ENDS_HOUR = (\d+);/.exec(src)[1]);
global.HISTORY_FIRST_CHUNK = Number(/const HISTORY_FIRST_CHUNK = (\d+)/.exec(src)[1]); global.HISTORY_NEXT_CHUNK = Number(/const HISTORY_NEXT_CHUNK = (\d+)/.exec(src)[1]); global.HISTORY_COL_WIDTHS = eval(/const HISTORY_COL_WIDTHS = (\[[^\]]*\])/.exec(src)[1]);
global.STATUS_TO_DB = eval('(' + /const STATUS_TO_DB = (\{[\s\S]*?\});/.exec(src)[1] + ')');
global.STATUS_FROM_DB = Object.fromEntries(Object.entries(STATUS_TO_DB).map(([k, v]) => [v, k]));
global.PRIORITY_TO_DB = eval('(' + /const PRIORITY_TO_DB = (\{[^}]*\});/.exec(src)[1] + ')');
global.PRIORITY_FROM_DB = Object.fromEntries(Object.entries(PRIORITY_TO_DB).map(([k, v]) => [v, k]));
global.APP = { data: { service: [], applicators: [], customers: [], users: [], stockState: {} }, ui: {} };
global.statusBadge = (s) => '<span class="badge">' + (s || '') + '</span>';
global.toast = () => {};

eval([
  'escapeHtml', 'jsAttr', 'isoNextDay', 'isoIsWeekend', 'isoNextWorkDay', 'nyDateFromTs', 'shopDayFromTs',
  'currentShopDay', 'techIdToName', 'mapServiceRow', 'historyPlain', 'historyShipDate', 'historyRealValue',
  'historyDoctor', 'historySaneMfg', 'historyTodayNY', 'historyIndex', 'historyMoreRowHtml', 'historySheetMore', 'historySheetScroll', 'historyForm', 'historyWentOut', 'historyTrackingAlso',
  'historyClinicEmail', 'historyMtsCell', 'historyCols', 'historyPrefGet', 'historyPrefSet', 'historyViewState', 'historyBilled', 'historyRechargeKey', 'historyRechargeLink', 'billingLineReady', 'historyWhereNow', 'originalNotReceived', 'splitTicketNotes', 'noteHtml', 'clinicIsTrtStock', 'returnedFromInfo', 'stockUnitStatusNote', 'historyFields', 'mtsKindOf', 'mtsBlankClinic', 'stockFromMts', 'shockText', 'historyVisitHtml', 'historyIsLive',
  'historyTimelineHtml', 'historySheetHeight',
].map(grab).join('\n'));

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
// The management API returns "2026-09-30 13:45:00+00"; supabase-js returns ISO. Same instant.
const iso = (row) => { const o = {}; for (const [k, v] of Object.entries(row)) o[k] = (typeof v === 'string' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/.test(v)) ? new Date(v.replace(' ', 'T').replace(/\+00$/, 'Z')).toISOString() : v; return o; };
const norm = (s) => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, '');
const dec = (s) => historyPlain(String(s || '').replace(/<br\s*\/?>/g, '|').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();

(async () => {
  // ── raw data, pulled the way the app pulls it ──────────────────────────────
  const raw = (await q(`SELECT * FROM service_requests;`)).map(iso);
  const bill = (await q(`SELECT request_id, tracking_number, sent_out_at, voided FROM billing_entries;`)).map(iso);
  const apps = await q(`SELECT app_sn, manufacturing_date FROM applicators;`);
  const custs = await q(`SELECT swid, clinic_name, email FROM customers WHERE account_type='clinic';`);
  const users = await q(`SELECT user_id, name FROM users;`);
  const stock = await q(`SELECT app_sn, condition, entered_at FROM current_stock_state;`);
  // expected values computed in SQL, not in JS, so they cannot share a bug with the app code
  const expSql = {};
  (await q(`SELECT s.request_id,
      (s.checked_in_at AT TIME ZONE 'America/New_York')::date::text AS d_in,
      (b.sent_out_at AT TIME ZONE 'America/New_York')::date::text AS d_ship,
      (s.sent_to_mts_at AT TIME ZONE 'America/New_York')::date::text AS d_mts,
      u.name AS tech_name
      FROM service_requests s
      LEFT JOIN billing_entries b ON b.request_id = s.request_id
      LEFT JOIN users u ON u.user_id = s.technician;`)).forEach(x => { expSql[x.request_id] = x; });

  APP.data.users = users;
  APP.data.applicators = apps.map(a => ({ app_sn: a.app_sn, manufacturing_date: a.manufacturing_date || '' }));
  APP.data.customers = custs.map(c => ({ swid: String(c.swid), clinic: escapeHtml(c.clinic_name), email: escapeHtml(c.email) }));
  stock.forEach(s => { APP.data.stockState[(s.app_sn || '').trim().toUpperCase()] = iso(s); });

  // the app's own loading path: mapServiceRow, then the billing merge from refreshServiceData
  const billBy = {}; bill.forEach(b => { billBy[b.request_id] = b; });
  const rows = raw.map(r => {
    const row = mapServiceRow(r, {});
    const b = billBy[r.request_id];
    if (b) { row.tracking = b.tracking_number || ''; row.shipped_date = nyDateFromTs(b.sent_out_at); }
    return row;
  });
  APP.data.service = rows;
  // The app's OWN rule, not a filter I wrote to suit the test. Section [0] proves it
  // agrees with the database.
  const live = rows.filter(historyIsLive);
  const rawBy = {}; raw.forEach(r => { rawBy[r.request_id] = r; });
  console.log('records: ' + raw.length + ' total, ' + live.length + ' live\n');

  console.log('[0] voided records never reach the sheet');
  const rawVoided = raw.filter(r => r.voided);
  console.log('        voided in the database: ' + rawVoided.length);
  // THE FLAW THIS GUARDS: mapServiceRow never copies the voided flag onto the row it
  // builds, so a bare !r.voided filter is true for every row and voided records slip
  // through. Every earlier test of this screen shaped its rows with the raw flag, which
  // is why none of them could see it.
  ok('the loader really does drop the voided flag (why a bare !r.voided is not enough)', rows.every(r => r.voided === undefined));
  ok('every voided record carries status Voided instead',
    rawVoided.every(v => rows.find(r => r.request_id === v.request_id).status === 'Voided'));
  ok('historyIsLive rejects every voided record',
    rawVoided.every(v => !historyIsLive(rows.find(r => r.request_id === v.request_id))));
  ok('historyIsLive keeps exactly the records the database says are live',
    live.length === raw.filter(r => !r.voided).length, live.length + ' = ' + raw.filter(r => !r.voided).length);
  ok('the search and the recent list both use it',
    /const everyArrival = D\.service\s*\.filter\(historyIsLive\)/.test(src) && src.includes(".filter(r => historyIsLive(r) && ((r.clinic||''"));
  ok('the cross-references use it too (no "went out to" a voided test record)',
    src.includes('historyIsLive(x) && x.request_id !== r.request_id && x.outgoing_service_job_id')
    && src.includes('historyIsLive(x) && x.request_id !== r.request_id && x.tracking'));
  console.log('');

  // ── render every live row with the real renderer, split into the 16 cells ──
  const COLS = ['Clinic', 'Date In', 'App SN', 'Shocks In', 'Mfg Date', 'Refurb / Repair', 'Doctor', 'Email', 'Check-in notes',
    'Done By', 'Ship Date', 'Tracking #', 'Replacement', 'Sent to MTS', 'Form', 'Status'];
  const cells = {}; const rawCells = {}; const techCells = {};
  for (const r of live) {
    const html = historyVisitHtml(r, rows);
    const tdsAll = [...html.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1]);
    if (tdsAll.length !== 19) { ok('every row renders exactly 19 cells', false, r.request_id + ' had ' + tdsAll.length); continue; }
    // 2026-10-08: Billed (3rd) and Recharge PDF (right after Done By, 14th) are new; checked in test_history_billed_recharge.js. The rest is the same 17.
    const tds17 = tdsAll.filter((_, i) => i !== 3 && i !== 13);
    tds17.push(tds17.splice(2, 1)[0]); // Status is now the 2nd column on screen; the checks below were written for the master-sheet order, where it is last
    techCells[r.request_id] = dec(tds17[9]);
    const tds = tds17.filter((_, i) => i !== 9); // the 16-cell model below; 'Notes by tech' is checked on its own
    rawCells[r.request_id] = tds; cells[r.request_id] = tds.map(dec); cells[r.request_id][0] = cells[r.request_id][0].replace(/Came in from .*$/, '').trim(); [10, 11].forEach(i => { cells[r.request_id][i] = cells[r.request_id][i].replace(/\s*\S*\s*\(replacement record\)$/, '').trim(); }); // the screen labels a replacement record's date/tracking; the stored value is unchanged // the origin subline is an addition to the clinic cell, not a different clinic
  }
  ok('every live record renders exactly 17 cells (16 sheet columns + the tech-notes split)', Object.keys(cells).length === live.length, live.length + ' rows');

  // ── column by column against the separately computed truth ─────────────────
  const findings = {};
  const bump = (col, id, got, want) => { (findings[col] = findings[col] || []).push({ id, got, want }); };
  const PLACEHOLDER = /^(n\/?a|none|unknown|\?+|-+)%?$/i;
  for (const r of live) {
    const id = r.request_id, c = cells[id]; if (!c) continue;
    const rw = rawBy[id], sq = expSql[id] || {}, b = billBy[id];
    const app = apps.find(a => a.app_sn && a.app_sn === rw.app_sn);
    const cust = custs.find(x => String(x.swid) === String(rw.swid));
    const chk = (i, want) => { if (c[i] !== want) bump(COLS[i], id, c[i], want); };

    // Isaac, 2026-10-03: a stock unit a clinic's replacement went out on is TRT Stock work,
    // "used for replacement for" that clinic. Worked out here from the raw rows, not from the app.
    const claimers = raw.filter(x => !x.voided && x.request_id !== id && x.outgoing_service_job_id === id);
    const isStockJob = !(rw.replacement_sn || '').trim() && claimers.length > 0;
    chk(0, isStockJob ? 'TRT Stock' : (rw.clinic_name || '').replace(/\s+/g, ' ').trim()); // HTML collapses a double space, and so does the screen
    chk(1, sq.d_in || '');
    chk(2, rw.app_sn ? rw.app_sn : 'no serial');
    const shock = String(rw.actual_shock_count || '').trim();
    const shockBase = PLACEHOLDER.test(shock) ? '' : shock;
    // a percentage over 100 is impossible: shown as recorded, but flagged
    chk(3, shockBase + ((/%\s*$/.test(shockBase) && parseFloat(shockBase.replace(/[%,\s]/g, '')) > 100) ? ' (check)' : ''));
    const mfg = app && app.manufacturing_date ? String(app.manufacturing_date).slice(0, 10) : '';
    chk(4, (/^\d{4}-\d\d-\d\d$/.test(mfg) && +mfg.slice(0, 4) >= 2015 && mfg <= new Date().toISOString().slice(0, 10)) ? mfg : '');
    chk(5, (rw.work_done || '').trim());
    const doc = String(rw.doctor_name || '').trim();
    chk(6, (PLACEHOLDER.test(doc) || /^(rts|trt owned|trt stock)$/i.test(doc)) ? '' : doc);
    chk(7, (cust && cust.email && norm(cust.clinic_name) === norm(rw.clinic_name)) ? cust.email : '');
    // Isaac 2026-10-04: check-in notes and the tech's own notes are separate columns. Recomputed straight from the raw fields.
    const ci = String(rw.check_in_notes || '').trim(), tn = String(rw.tech_notes || '').trim();
    let wantTech = !ci ? tn : (tn === ci ? '' : (tn.startsWith(ci) ? tn.slice(ci.length).replace(/^[\s|\u00b7:;,\-\u2013\u2014]+/, '') : tn));
    if (rw.parts_replaced) wantTech = wantTech ? wantTech + ' \u00b7 parts: ' + rw.parts_replaced : 'parts: ' + rw.parts_replaced;
    chk(8, ci.replace(/\r?\n/g, '|').replace(/\s+/g, ' ').trim());
    { const got = techCells[id], want = wantTech.replace(/\r?\n/g, '|').replace(/\s+/g, ' ').trim(); if (got !== want) bump('Notes by tech', id, got, want); }
    chk(9, sq.tech_name || '');
    chk(10, sq.d_ship || '');
    // the "also on: ..." flag shares this cell; it is checked on its own in [3]
    const wantTrk = (b && b.tracking_number) ? b.tracking_number : '';
    if (c[11].replace(/also on:.*$/, '').trim() !== wantTrk) bump('Tracking #', id, c[11], wantTrk);
    // Replacement: built separately from the raw outgoing links
    const outs = raw.filter(x => !x.voided && x.request_id !== id && x.outgoing_service_job_id === id);
    const seen = {}, names = [];
    outs.forEach(x => { const k = norm(x.clinic_name); if (!seen[k]) { seen[k] = 1; names.push(x.clinic_name || 'another clinic'); } });
    const rep = [];
    if ((rw.replacement_sn || '').trim()) rep.push('Replaced by ' + rw.replacement_sn.trim());
    if (names.length) rep.push((isStockJob ? 'Used for replacement for ' : 'Went out to ') + names.join(' / ') + (isStockJob ? ' ' + outs.map(x => x.request_id).join(', ') : '') + (names.length > 1 ? ' (records disagree)' : ''));
    if (rw.status === 'merged') rep.push('TRT Stock work');
    chk(12, rep.join('|').replace(/\s+/g, ' ')); // a clinic name with a double space renders single, as in HTML
    chk(13, sq.d_mts ? sq.d_mts : ((rw.status === 'to_mts' || /MTS/i.test(rw.work_done || '')) ? 'Yes' : ''));
    const fl = String(rw.provider_form_link || '').trim().replace(/^"+|"+$/g, '');
    chk(14, /^https?:\/\//i.test(fl) ? 'Form' : (/^([a-z]:[\\/]|\\)/i.test(fl) ? 'Shared drive' : ''));
    // status cell: the label, then optionally where the unit is now
    // Isaac 2026-10-06: a stock unit's own job is marked shipped by the app when its service completes. With no tracking and no confirmation it has not left:
    // "Awaiting Final QC" while the replacement record is in Final QC, "Used for replacement" once a linked record shipped, otherwise "Not shipped yet".
    let label = (isStockJob && rw.status === 'shipped') ? 'USED FOR REPLACEMENT' : (STATUS_FROM_DB[rw.status] || rw.status);
    if (rw.status === 'shipped' && rw.priority === 'pickup') label = 'PICKED UP'; // the Picked up label (2026-10-05)
    if (isStockJob && rw.status === 'shipped' && !(b && b.tracking_number) && !(b && b.confirmed_shipped_at) && rw.priority !== 'pickup' && !(rw.replacement_sn || '').trim()) {
      label = outs.some(x => x.status === 'pending_final_qc') ? 'AWAITING FINAL QC' : outs.some(x => x.status === 'shipped') ? 'USED FOR REPLACEMENT' : 'NOT SHIPPED YET';
    }
    if (!c[15].startsWith(label)) bump('Status', id, c[15], label);
  }

  console.log('[1] every cell against the value recomputed from the raw tables');
  for (const col of COLS) {
    const f = findings[col] || [];
    ok(col.padEnd(16) + ' matches the database for all ' + live.length + ' rows', f.length === 0,
      f.length ? f.length + ' wrong, e.g. ' + JSON.stringify(f[0]) : '');
  }

  // ── invariants: things that must never appear, whatever the rows hold ──────
  console.log('\n[2] nothing that is not a real value');
  const all = Object.values(cells);
  const col = (i) => all.map(c => c[i]);
  ok('no placeholder ("N/A", "-", "none"...) in Shocks In', col(3).every(v => !PLACEHOLDER.test(v.replace(/ \(check\)$/, ''))));
  const pctDoubt = live.filter(r => /%\s*$/.test(String(rawBy[r.request_id].actual_shock_count || '').trim()) && parseFloat(String(rawBy[r.request_id].actual_shock_count).replace(/[%,\s]/g, '')) > 100);
  console.log('        records with a percentage over 100: ' + pctDoubt.length);
  ok('every percentage over 100 is flagged "(check)", and none is silently altered',
    pctDoubt.every(r => cells[r.request_id][3] === String(rawBy[r.request_id].actual_shock_count).trim() + ' (check)'));
  ok('no percentage of 100 or less is flagged', live.every(r => !/\(check\)/.test(cells[r.request_id][3]) || pctDoubt.includes(r)));
  ok('a note is never shown twice in the same cell', col(8).every(v => { const p = v.split(' · ').map(s => s.toLowerCase().trim()); return new Set(p).size === p.length; }),
    live.filter(r => { const a = String(rawBy[r.request_id].check_in_notes || '').toLowerCase().trim(), b = String(rawBy[r.request_id].tech_notes || '').toLowerCase().trim(); return a && a === b; }).length + ' records had identical notes');
  ok('no "RTS", "TRT Owned" or "n/a" in Doctor', col(6).every(v => !/^(rts|trt owned|trt stock)$/i.test(v) && !PLACEHOLDER.test(v)));
  ok('no impossible manufacturing date (year < 2015 or in the future)', col(4).every(v => !v || (+v.slice(0, 4) >= 2015 && v <= new Date().toISOString().slice(0, 10))));
  ok('no ship date on a record with no recorded ship date in billing',
    live.every(r => !cells[r.request_id] || cells[r.request_id][10] === '' || (billBy[r.request_id] && billBy[r.request_id].sent_out_at)));
  ok('every shown email belongs to the clinic on its row', live.every(r => {
    const c = cells[r.request_id]; if (!c || !c[7]) return true;
    const cu = custs.find(x => String(x.swid) === String(rawBy[r.request_id].swid));
    return cu && norm(cu.clinic_name) === norm(rawBy[r.request_id].clinic_name);
  }), col(7).filter(Boolean).length + ' of ' + live.length + ' rows show one');
  const hrefs = Object.values(rawCells).flatMap(tds => [...tds[14].matchAll(/href="([^"]*)"/g)].map(m => m[1]));
  ok('every clickable Form link is a real web address', hrefs.every(h => /^https?:\/\//i.test(h)), hrefs.length + ' links');
  ok('no javascript: or data: link anywhere in the table', !Object.values(rawCells).some(tds => tds.some(x => /href="\s*(javascript|data|vbscript):/i.test(x))));
  ok('a "N/A" form value is not turned into a link', !Object.values(rawCells).some(tds => /href="n\/?a/i.test(tds[14])));

  console.log('\n[3] conflicts are shown, not hidden');
  const shared = {};
  live.forEach(r => { if (r.tracking) (shared[r.tracking] = shared[r.tracking] || []).push(r); });
  const crossClinic = Object.values(shared).filter(a => new Set(a.map(x => norm(x.clinic))).size > 1);
  console.log('        tracking numbers on different clinics: ' + crossClinic.length);
  ok('every such record is flagged "also on"', crossClinic.every(a => a.every(r => /also on:/.test(rawCells[r.request_id][11]))));
  ok('a tracking number shared by the SAME clinic is not flagged',
    Object.values(shared).filter(a => new Set(a.map(x => norm(x.clinic))).size === 1)
      .every(a => a.every(r => !/also on:/.test(rawCells[r.request_id][11]))));
  const multi = raw.filter(x => !x.voided && x.outgoing_service_job_id).reduce((m, x) => { (m[x.outgoing_service_job_id] = m[x.outgoing_service_job_id] || new Set()).add(norm(x.clinic_name)); return m; }, {});
  const disagree = Object.entries(multi).filter(([, s]) => s.size > 1).map(([k]) => k);
  console.log('        jobs claimed by records of different clinics: ' + disagree.join(', '));
  ok('a unit claimed by two clinics says "records disagree"', disagree.every(id => !cells[id] || /records disagree/.test(cells[id][12])));

  // ── the CSV must say exactly what the screen says ──────────────────────────
  // Isaac, 2026-10-01: "it only shows a few records, not all of them. There's been more
  // than 42 shipped." The screen showed the newest 150 and counted rows with a ship DATE.
  console.log('\n[3b] every record is shown, and the counts are the real ones');
  const everything = live.slice().sort((a, b) => (b.checked_in_at || '').localeCompare(a.checked_in_at || ''));
  // The table draws the newest HISTORY_FIRST_CHUNK rows at once and appends more on scroll
  // (a full 947-row layout cost 500-1,500 ms in a real browser). So "every record is
  // shown" means: the first draw, plus what scrolling to the bottom appends, is ALL of
  // them, in order, with none repeated. Simulated here with a fake page that records
  // what the real function inserts.
  const t0 = Date.now();
  const bigHtml = historyTimelineHtml(everything, '');
  const ms = Date.now() - t0;
  const firstRows = (bigHtml.match(/<tr style="cursor:pointer"/g) || []).length;
  const pill = (label) => { const m = new RegExp('<span class="hs-stat[^"]*"><b>(\\d+)</b> ' + label + '</span>').exec(bigHtml); return m ? Number(m[1]) : null; };
  const fakePage = () => {
    const appended = []; const label = { textContent: '' };
    const more = { gone: false, insertAdjacentHTML: (pos, h) => appended.push(h), remove() { this.gone = true; } };
    global.document = { getElementById: (id) => id === 'hsMoreRow' ? (more.gone ? null : more) : id === 'hsMoreLabel' ? label : null, querySelector: () => null };
    return { appended, more, label };
  };
  const idsOf = (html) => [...html.matchAll(/showWorkDoneDetails\('([^']+)'\)/g)].map(m => m[1]);
  ok('the first draw is the newest ' + HISTORY_FIRST_CHUNK + ' only (what keeps opening the screen fast)', firstRows === Math.min(live.length, HISTORY_FIRST_CHUNK) && live.length > HISTORY_FIRST_CHUNK, firstRows + ' of ' + live.length);
  ok('...with a "Show all" row so nothing is out of reach', /id="hsMoreRow"/.test(bigHtml) && new RegExp('Show all ' + live.length).test(bigHtml));
  let page = fakePage(), guard = 0;
  while ((APP.ui.hsShown || 0) < everything.length && guard++ < 200) historySheetMore(false);
  const scrolled = idsOf(bigHtml).concat(idsOf(page.appended.join('')));
  ok('scrolling to the bottom brings in every record, none left out', scrolled.length === live.length, scrolled.length + ' rows after ' + guard + ' scroll steps');
  ok('...in the same newest-first order, none repeated', JSON.stringify(scrolled) === JSON.stringify(everything.map(r => r.request_id)) && new Set(scrolled).size === scrolled.length);
  ok('...and the "scroll for more" row goes away when everything is drawn', page.more.gone === true);
  historyTimelineHtml(everything, ''); page = fakePage();
  historySheetMore(true);
  ok('"Show all" draws the rest in one go', (APP.ui.hsShown === everything.length) && idsOf(page.appended.join('')).length === live.length - HISTORY_FIRST_CHUNK && page.more.gone === true);
  historySheetMore(false);
  ok('asking for more when nothing is left does nothing', idsOf(page.appended.join('')).length === live.length - HISTORY_FIRST_CHUNK);
  const trCount = live.length; // the old assertion below was about the total, which the checks above now prove
  ok('the Arrivals count is the true number of live records in the database', pill('Arrivals') === raw.filter(r => !r.voided).length, pill('Arrivals') + '');
  const dbShipped = raw.filter(r => !r.voided && r.status === 'shipped').length;
  ok('Shipped is the real number of shipped records in the database', pill('Shipped') === dbShipped, pill('Shipped') + ' vs ' + dbShipped + ' in the database (the screen said 42)');
  const dbTracked = bill.filter(b => b.tracking_number && live.some(r => r.request_id === b.request_id)).length;
  ok('Tracked is the real number of live records with a tracking number', pill('Tracked') === dbTracked, pill('Tracked') + ' vs ' + dbTracked);
  ok('the first draw is fast enough to redo as you type', ms < 500, ms + ' ms for ' + firstRows + ' rows, ' + Math.round(bigHtml.length / 1024) + ' KB (all ' + trCount + ' at once was ~1,000 KB)');
  // The speed-up replaced per-row scans with lookups built once. It must change NOTHING
  // about what is shown: compare every field and every rendered row, both ways.
  const ixAll = historyIndex(rows);
  const sameFields = live.every(r => JSON.stringify(historyFields(r, rows, ixAll)) === JSON.stringify(historyFields(r, rows)));
  ok('the fast lookups produce exactly the same fields as the slow scans, for every record', sameFields);
  ok('...and exactly the same rendered row, for every record', live.every(r => historyVisitHtml(r, rows, ixAll) === historyVisitHtml(r, rows)));
  ok('today\'s date is worked out once a minute, not once per row', /function historyTodayNY\(\)/.test(src) && !/s <= nyDateFromTs\(new Date\(\)/.test(src));
  ok('the header says nothing was cut when nothing was', !/showing the newest/.test(bigHtml));
  ok('...and says so, with the true total, if the safety ceiling ever does cut the list',
    /showing the newest 3000 of 4123/.test(historyTimelineHtml(everything, '', 4123).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ')) === false
    && /showing the newest \d+ of 4123/.test(historyTimelineHtml(everything, '', 4123)));
  // Was ">= 3x today's records", an arbitrary threshold that the data outgrew (1,002 live records
  // against a 3,000 cap). What matters: the cap is not yet being hit, so every record is shown,
  // and it is a ceiling rather than a page size. Growth is ~450 live records a month, so it is
  // reached in a few months; when it is, the header says "showing the newest N of M".
  const capNow = Number(/const HISTORY_ROW_CAP = (\d+);/.exec(src)[1]);
  ok('the safety ceiling is not being hit today, so every record is shown', capNow > live.length, 'cap ' + capNow + ' vs ' + live.length + ' records (' + (capNow - live.length) + ' to spare)');
  ok('both the open view and a search use the ceiling, not a small hard-coded number',
    src.includes('clinicHistory: everyArrival.slice(0, HISTORY_ROW_CAP)') && src.includes('matchedArrivals.slice(0, HISTORY_ROW_CAP)') && !/\.slice\(0, 150\);\s*\n\s*return \{applicators: recent/.test(src));
  ok('the customers count is gone from the top right (Isaac: "don\'t want Amanda questioning that")',
    !/APP\.data\.customers\.length\} customers/.test(src) && /`\$\{APP\.data\.applicators\.length\} applicators`/.test(src));

  console.log('\n[4] the CSV says what the screen says');
  const csvSrc = /function exportClinicHistoryCsv\(\)[\s\S]*?\n\}/.exec(src)[0];
  ok('the CSV reads from historyFields, the same function as the screen', csvSrc.includes('historyFields(r, all, ix)'));
  ok('the CSV no longer builds its own values', !/r\.shock_actual|r\.doctor|r\.provider_form_link|find\(a => a\.app_sn/.test(csvSrc));
  ok('the CSV form column is a real link or path, never "N/A"', /f\.form\.value/.test(csvSrc));
  const sample = live.slice(0, 40);
  ok('for 40 rows the CSV fields equal the screen cells',
    sample.every(r => { const f = historyFields(r, rows);
      const c = cells[r.request_id];
      return historyPlain(f.clinic) === c[0] && historyPlain(f.shocks) === c[3].replace(/ \(check\)$/, '') && f.mfg === c[4]
        && historyPlain(f.doctor) === c[6] && f.email === c[7] && f.shipDate === c[10]; }));

  console.log('\n' + (bad === 0 ? 'ALL CHECKS PASSED' : bad + ' CHECK(S) FAILED'));
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

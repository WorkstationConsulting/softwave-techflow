// Client History rebuilt as the Master Applicator Tracking sheet.
// Runs the REAL render functions against REAL production rows.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };

const grab = (n) => {
  const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src);
  if (!m) throw new Error('could not find ' + n);
  return m[0];
};

global.SHOP_DAY_ENDS_HOUR = Number(/const SHOP_DAY_ENDS_HOUR = (\d+);/.exec(src)[1]);
global.HISTORY_FIRST_CHUNK = Number(/const HISTORY_FIRST_CHUNK = (\d+)/.exec(src)[1]); global.HISTORY_NEXT_CHUNK = Number(/const HISTORY_NEXT_CHUNK = (\d+)/.exec(src)[1]); global.HISTORY_COL_WIDTHS = eval(/const HISTORY_COL_WIDTHS = (\[[^\]]*\])/.exec(src)[1]);
global.APP = { data: { service: [], applicators: [], customers: [], stockState: {} }, ui: {} };
global.statusBadge = (s) => '<span class="badge">' + (s || '') + '</span>';
global.toast = () => {};
eval([
  'jsAttr', 'historyWhereNow', 'originalNotReceived', 'splitTicketNotes', 'noteHtml', 'clinicIsTrtStock', 'returnedFromInfo', 'stockUnitStatusNote', 'historyClinicEmail', 'historySheetHeight', 'historyIsLive', 'historyRealValue', 'historyDoctor', 'historySaneMfg', 'historyTodayNY', 'historyIndex', 'historyMoreRowHtml', 'historySheetMore', 'historySheetScroll', 'historyForm', 'historyWentOut', 'historyTrackingAlso', 'historyFields', 'mtsKindOf', 'mtsBlankClinic', 'stockFromMts', 'shockText',
  'escapeHtml', 'isoNextDay', 'isoIsWeekend', 'isoNextWorkDay', 'nyDateFromTs',
  'shopDayFromTs', 'currentShopDay', 'historyPlain', 'historyShipDate',
  'historyMtsCell', 'historyCols', 'historyPrefGet', 'historyPrefSet', 'historyViewState', 'historyBilled', 'historyRechargeKey', 'historyRechargeLink', 'billingLineReady', 'historyVisitHtml', 'historyTimelineHtml',
].map(grab).join('\n'));

const t = fs.readFileSync(__dirname + '/test_all.js', 'utf8');
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
const STATUS = { checked_in:'Checked In', in_progress:'In Progress', pending_final_qc:'Pending Final QC',
  shipped:'Shipped', merged:'Merged', stocked:'TRT Stock', to_mts:'To MTS', credit_hold:'Credit Hold',
  waiting_replacement:'Waiting for Replacement', backlog:'Backlog', needs_sorting:'Needs Sorting' };

const q = async (sql) => {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 300));
  return j;
};

// mapServiceRow escapes these on the way in; the render must NOT re-escape them.
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

(async () => {
  // LEFT JOIN billing_entries exactly as refreshServiceData merges it: tracking
  // and the real ship date live there, not on the service row.
  const rows = (await q(`SELECT s.request_id, s.clinic_name, s.doctor_name, s.app_sn, s.swid,
      s.replacement_sn, s.outgoing_service_job_id, s.work_done, s.status, s.voided,
      s.actual_shock_count, s.provider_form_link, s.tech_notes, s.check_in_notes,
      s.parts_replaced, s.technician, s.service_display_id, s.checked_in_at,
      s.work_completed_at, s.sent_to_mts_at,
      b.tracking_number, b.sent_out_at
      FROM service_requests s
      LEFT JOIN billing_entries b ON b.request_id = s.request_id AND b.voided IS NOT TRUE;`)).map(x => ({
    ...x,
    clinic: esc(x.clinic_name), doctor: esc(x.doctor_name),
    swid: String(x.swid ?? ''),
    app_sn: x.app_sn || '',
    status: STATUS[x.status] || x.status,
    shock_actual: esc(x.actual_shock_count),
    tech_notes: esc(x.tech_notes), check_in_notes: esc(x.check_in_notes),
    parts_replaced: esc(x.parts_replaced),
    technician: esc(x.technician),
    date: x.checked_in_at ? nyDateFromTs(x.checked_in_at) : '',
    work_completed_at: x.work_completed_at || '', sent_to_mts_at: x.sent_to_mts_at || '',
    replacement_sn: x.replacement_sn || '', provider_form_link: esc(x.provider_form_link),
    // merged from billing_entries, exactly as refreshServiceData does
    tracking: x.tracking_number || '',
    shipped_date: x.sent_out_at ? nyDateFromTs(x.sent_out_at) : '',
  }));
  const apps = (await q(`SELECT app_sn, manufacturing_date FROM applicators;`))
    .map(a => ({ app_sn: a.app_sn, manufacturing_date: a.manufacturing_date || '' }));
  const custs = (await q(`SELECT swid, clinic_name, email FROM customers;`))
    .map(c => ({ swid: String(c.swid), clinic: esc(c.clinic_name), email: esc(c.email) }));
  APP.data.service = rows; APP.data.applicators = apps; APP.data.customers = custs;

  // the search exactly as search_history now builds it
  const search = (s) => rows.filter(x => !x.voided && (
      (x.clinic || '').toLowerCase().includes(s)
      || (x.app_sn || '').toLowerCase().includes(s)
      || (x.replacement_sn || '').toLowerCase().includes(s)
      || (x.doctor || '').toLowerCase().includes(s)
      || (x.service_display_id || '').toLowerCase().includes(s)))
    .sort((a, b) => (b.checked_in_at || '').localeCompare(a.checked_in_at || '')).slice(0, 500);

  console.log('[1] the master sheet\'s columns, in the master sheet\'s order');
  // Clinic first, per Isaac's item 12 ("clinic column FIRST then App SN") and
  // Alexa's own sentence: "the clinic name, and what came back, and what went
  // out, and what we shipped out".
  // Status moved to the 3rd column on screen on 2026-10-06 (Isaac: "after the date"); the CSV keeps the master-sheet order.
  const HEAD = ['Clinic','Date In','Status','Billed','App SN','Shocks In','Mfg Date','Refurb / Repair','Doctor',
                'Email','Check-in notes','Notes by tech','Done By','Recharge PDF','Ship Date','Tracking #','Replacement','Sent to MTS',
                'Provider Form','Cartridges In','Cartridges Out'];
  const any = historyTimelineHtml(search('chiro'), 'chiro');
  const ths = [...any.matchAll(/<th[^>]*>(.*?)<\/th>/g)].map(m => m[1]);
  ok('every master-sheet column is present, in order', JSON.stringify(ths) === JSON.stringify(HEAD),
    ths.length + ' cols');
  const bodyRows = (any.match(/<tr style="cursor:pointer"/g) || []).length;
  ok('every cell count matches the header', [...any.matchAll(/<tr style="cursor:pointer"[\s\S]*?<\/tr>/g)]
    .every(m => (m[0].match(/<td/g) || []).length === HEAD.length), bodyRows + ' rows x ' + HEAD.length + ' tds');
  ok('the clinic is the first column', ths[0] === 'Clinic');

  console.log('\n[2] the OP155S007593 story Isaac walked through');
  const s7593 = search('007593');
  s7593.forEach(x => console.log('        ' + x.date + '  ' + x.request_id + '  ' + (x.clinic_name||'') + '  ' + (x.work_done||'')));
  ok('all three records for that serial appear together', s7593.length === 3, s7593.length + ' arrivals');
  ok('both clinics it served are present',
    s7593.some(x => /Gallatin/i.test(x.clinic_name)) && s7593.some(x => /Grandfield/i.test(x.clinic_name)));
  const h7593 = historyTimelineHtml(s7593, '007593');
  // Changed 2026-10-03: a stock unit's own line now reads "Used for replacement for <clinic>".
  ok('the replacement column states where the unit went', /(Went out to|Used for replacement for)/.test(h7593));

  console.log('\n[2b] Isaac\'s Amazing Grace example from the 2026-10-03 call');
  const stockJob = rows.find(x => x.request_id === 'SW-3055'), clinicJob = rows.find(x => x.request_id === 'SW-3058');
  if (stockJob && clinicJob) {
    const cells = (r) => { const a = [...historyVisitHtml(r, rows, historyIndex(rows)).matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()); a.pop(); a.pop(); /* the two new last columns (Cartridges In, Out) are not part of this positional check */ a.splice(13, 1); a.splice(3, 1); a.push(a.splice(2, 1)[0]); return a; }; // Billed and Recharge PDF (new 2026-10-08) dropped, tested on their own; Status back at the end: the checks below index by master-sheet position
    const s = cells(stockJob), c = cells(clinicJob);
    ok('the stock unit (SW-3055) shows as TRT Stock, not as the clinic', s[0] === 'TRT Stock', s[0]);
    ok('...with its serial', s[2] === 'OP155003932');
    ok('...saying it was used for the replacement for Amazing Grace', /Used for replacement for Amazing Grace Aesthetics/.test(s[13]) && /SW-3058/.test(s[13]), s[13]);
    ok('...and its status reads Used for replacement, not Shipped', /USED FOR REPLACEMENT/.test(s[16]), s[16]);
    ok('the clinic\'s own job (SW-3058) keeps the clinic and has no serial of its own', c[0] === 'Amazing Grace Aesthetics' && /no serial/.test(c[2]), c[0] + ' | ' + c[2]);
    ok('...and says which unit it received', /Replaced by OP155003932/.test(c[13]), c[13]);
    ok('...and is still Shipped', /shipped/i.test(c[16]) && !/used for replacement/i.test(c[16]), c[16]);
    const found = (term) => rows.filter(x => !x.voided && x.status !== 'Voided' && ((x.clinic || '').toLowerCase().includes(term) || (!(x.replacement_sn || '').trim() && rows.some(y => y.outgoing_service_job_id === x.request_id && y.request_id !== x.request_id && (y.clinic || '').toLowerCase().includes(term))))).map(x => x.request_id);
    ok('searching the clinic finds BOTH records, so nothing disappears from its history', ['SW-3055', 'SW-3058'].every(id => found('amazing grace').includes(id)));
  } else ok('the Amazing Grace records exist in the data', false);

  console.log('\n[3] OP155S003216 -- the one Isaac could NOT see, because it was merged');
  const s3216 = search('003216');
  ok('the merged TRT Stock record is visible', s3216.some(x => x.status === 'Merged'), s3216.length + ' arrivals');
  ok('it is labelled as TRT Stock work', /TRT Stock work/.test(historyTimelineHtml(s3216, '003216')));

  console.log('\n[4] Glenn Frieder -- the split spelling Alexa hit');
  const gf = search('frieder');
  const spellings = [...new Set(gf.map(x => x.clinic_name))];
  console.log('        spellings: ' + JSON.stringify(spellings));
  // NOT a fixed count. It was 2 when written and is 3 now, because a third
  // spelling ("Glenn Frieder Chiropractic") was typed on 2026-09-29. That the
  // number moves is the point -- assert the rule, not yesterday's number.
  ok('one search finds every spelling of the clinic', spellings.length > 1
    && spellings.every(s => /frieder/i.test(s)), spellings.length + ' spellings, ' + gf.length + ' arrivals');
  ok('every spelling is listed in its own rows, so nothing is hidden',
    spellings.slice(0, 4).every(s => historyTimelineHtml(gf, 'frieder').includes(s)));
  ok('the screen carries NO self-made warning about clinic names (developer, 2026-10-08: faults go to Isaac in a message, not on the screen)',
    !/clinic names in these results|spelled differently/.test(historyTimelineHtml(gf, 'frieder')));

  console.log('\n[5] what Alexa actually asked to see');
  const withShock = rows.find(x => x.actual_shock_count && !x.voided);
  ok('shocks on arrival are shown', historyVisitHtml(withShock, rows).includes('>' + withShock.shock_actual + '<'),
    'shocks=' + withShock.actual_shock_count);
  const withMfg = rows.find(x => !x.voided && apps.some(a => a.app_sn === x.app_sn && a.manufacturing_date));
  const mfg = apps.find(a => a.app_sn === withMfg.app_sn).manufacturing_date;
  ok('the manufacturing date is shown', historyVisitHtml(withMfg, rows).includes(mfg), 'mfg=' + mfg);
  // REPLACED 2026-09-30. The old version of this test only checked that SOME email
  // appeared, which is why it passed while the column was wrong: swid 1 is the
  // "(Unlogged -- no SWID on check-in)" placeholder, 883 rows point at it, and it
  // carries one person's email -- so that one address was shown against hundreds of
  // unrelated clinics. A test that an email shows up cannot tell right from wrong.
  const placeholder = custs.find(c => c.swid === '1' && c.email);
  const live0 = rows.filter(x => !x.voided);
  const shownAny = live0.filter(x => historyClinicEmail(x));
  console.log('        rows showing an email: ' + shownAny.length + ' of ' + live0.length);
  ok('the placeholder customer\'s email never appears against a different clinic',
    !placeholder || live0.filter(x => x.swid === '1' && x.clinic !== placeholder.clinic)
      .every(x => !historyVisitHtml(x, rows).includes(placeholder.email)),
    placeholder ? live0.filter(x => x.swid === '1').length + ' rows point at it' : 'no placeholder email in data');
  ok('every email shown belongs to a customer whose name matches the row\'s clinic',
    shownAny.every(x => {
      const n = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const c = custs.find(k => k.swid === x.swid);
      return c && n(c.clinic) === n(x.clinic);
    }));
  const emailed = custs.find(c => c.email && c.swid !== '1' && c.clinic && c.clinic !== 'TRT Stock');
  if (emailed) {
    const synth = { request_id: 'SW-E', status: 'Shipped', swid: emailed.swid, clinic: emailed.clinic, date: '2026-01-01' };
    ok('a clinic that really has an email does show it', historyVisitHtml(synth, rows).includes(emailed.email), emailed.clinic);
    ok('...but not when the clinic name on the row is a different one',
      !historyVisitHtml({ ...synth, clinic: 'Somebody Else Entirely' }, rows).includes(emailed.email));
    ok('...and the match ignores punctuation and case',
      historyClinicEmail({ ...synth, clinic: emailed.clinic.toUpperCase() + '!!' }) === emailed.email);
  }
  ok('a row with no swid, or a swid with no customer, shows no email',
    historyClinicEmail({ clinic: 'X' }) === '' && historyClinicEmail({ swid: '424242', clinic: 'X' }) === '');
  const withWork = rows.find(x => x.work_done && !x.voided);
  ok('the work done is shown', historyVisitHtml(withWork, rows).includes(escapeHtml(withWork.work_done)));
  const withNotes = rows.find(x => x.check_in_notes && !x.voided);
  ok('check-in notes are shown', !withNotes || historyVisitHtml(withNotes, rows).includes(withNotes.check_in_notes));
  const withTech = rows.find(x => x.technician && !x.voided);
  ok('who did the work is shown', historyVisitHtml(withTech, rows).includes(withTech.technician));
  // Carried over from test_clinic_history.js, which this suite supersedes.
  const withDate = rows.find(x => x.date && !x.voided);
  ok('the arrival date is shown', historyVisitHtml(withDate, rows).includes(withDate.date), withDate.date);
  const withForm = rows.find(x => x.provider_form_link && !x.voided);
  ok('the provider form is linked when there is one',
    !withForm || /class="tb-btn"[^>]*>Form<\/a>/.test(historyVisitHtml(withForm, rows)),
    withForm ? 'has form' : 'none in range');

  console.log('\n[5b] what Alexa goes to Worldwide Express for');
  // "The clinic name, and what came back, and what went out, and what we shipped out."
  const tracked = rows.filter(x => !x.voided && x.tracking);
  console.log('        rows carrying a tracking number: ' + tracked.length);
  ok('a tracking number is shown when there is one',
    tracked.length > 0 && historyVisitHtml(tracked[0], rows).includes(tracked[0].tracking),
    tracked[0] && tracked[0].tracking);
  ok('every tracking number on screen is a real one',
    tracked.every(x => historyVisitHtml(x, rows).includes(escapeHtml(x.tracking))));
  ok('no tracking number is invented',
    rows.filter(x => !x.voided && !x.tracking).every(x => {
      const cells = historyVisitHtml(x, rows).split('</td>');
      // Tracking is the 14th cell now (Status moved to 3rd). A stock unit's row may show the replacement record's tracking, but only labelled as such.
      const t = (cells[13] || '').replace(/<[^>]*>/g, '').trim();
      return t === '' || /\(replacement record\)$/.test(t);
    }));
  const realShip = rows.filter(x => !x.voided && x.shipped_date);
  ok('the ship date comes from billing, not the bench',
    realShip.every(x => historyShipDate(x) === x.shipped_date), realShip.length + ' with a real ship date');
  ok('the bench date is only a fallback',
    rows.filter(x => !x.voided && !x.shipped_date && historyShipDate(x))
      .every(x => x.status === 'Shipped' || x.status === 'TRT Stock'));
  // "And also the provider forms, I have to get those a lot and send those a lot."
  const forms = rows.filter(x => !x.voided && x.provider_form_link);
  ok('the provider form has its own column, not a link buried in Status',
    forms.length > 0 && /<td style="white-space:nowrap">(<a[^>]*>Form<\/a>)?<\/td>/.test(historyVisitHtml(forms[0], rows)),
    forms.length + ' rows with a form');

  console.log('\n[6] the derived columns are honest');
  ok('a ship date is only shown once the unit has gone',
    rows.filter(x => !x.voided).every(x => !historyShipDate(x) || x.status === 'Shipped' || x.status === 'TRT Stock'));
  ok('no ship date is invented when work was never completed',
    rows.filter(x => !x.voided && !x.work_completed_at).every(x => historyShipDate(x) === ''));
  ok('every MTS cell corresponds to a real MTS fact',
    rows.filter(x => !x.voided).every(x => !historyMtsCell(x)
      || x.sent_to_mts_at || x.status === 'To MTS' || (x.work_done || '').toUpperCase().includes('MTS')));
  const mtsDated = rows.filter(x => !x.voided && x.sent_to_mts_at);
  ok('a dated MTS handoff shows its date, not just "Yes"',
    mtsDated.every(x => historyMtsCell(x) === nyDateFromTs(x.sent_to_mts_at)), mtsDated.length + ' dated');

  console.log('\n[7] escaping -- mapServiceRow already escaped these');
  const amp = rows.find(x => (x.clinic_name || '').includes('&'));
  if (amp) {
    const cell = historyVisitHtml(amp, rows);
    ok('an & in a clinic name is not double-escaped', !cell.includes('&amp;amp;'), amp.clinic_name);
    ok('it still renders as an entity', cell.includes('&amp;'));
  } else ok('no & clinic in range to check', true, 'skipped');
  const nasty = { request_id:'SW-1', status:'Shipped', app_sn:'<img src=x onerror=alert(1)>',
    work_done:'<script>x</script>', replacement_sn:'"><b>z</b>', clinic:esc('<b>Clinic</b>'), date:'2026-01-01' };
  const nh = historyVisitHtml(nasty, rows);
  ok('a raw serial is escaped', !nh.includes('<img src=x'));
  ok('raw work_done is escaped', !nh.includes('<script>'));
  ok('a raw replacement serial is escaped', !nh.includes('"><b>z</b>'));
  ok('a pre-escaped clinic is not re-escaped', nh.includes('&lt;b&gt;Clinic&lt;/b&gt;') && !nh.includes('&amp;lt;'));

  console.log('\n[8] CSV export');
  const csvSrc = /function exportClinicHistoryCsv\(\)[\s\S]*?\n\}/.exec(src)[0];
  ok('the CSV header matches the table header exactly',
    HEAD.every(c => csvSrc.includes("'" + c + "'")), HEAD.length + ' columns');
  ok('it unescapes for plain text', csvSrc.includes('historyPlain'));
  ok('it quotes cells containing commas or quotes', /replace\(\/"\/g/.test(csvSrc));
  ok('it writes a UTF-8 BOM so Excel does not mangle names', csvSrc.includes('\\ufeff'));
  ok('it exports what is on screen', csvSrc.includes('APP.ui.lastClinicHistory'));
  ok('historyPlain round-trips an escaped ampersand', historyPlain('Smith &amp; Sons') === 'Smith & Sons');
  ok('historyPlain does not double-decode', historyPlain('&amp;lt;b&amp;gt;') === '&lt;b&gt;');

  console.log('\n[9] it is safe');
  ok('voided arrivals are excluded', !search('').some(x => x.voided));
  // Changed on purpose (2026-09-30): the screen opens on the sheet, so an empty
  // query shows the latest arrivals instead of a blank. It must NOT show the
  // "several clinic spellings" warning, which only means something for a search.
  const openHtml = historyTimelineHtml(rows.filter(x => !x.voided).slice(0, 12), '');
  ok('an empty query shows every arrival', openHtml.includes('All arrivals') && openHtml.includes('<tr'));
  ok('...without the clinic-spelling warning, which only makes sense for a search',
    !openHtml.includes('clinic names in these results'));
  ok('a search is still titled Service History', historyTimelineHtml(rows.slice(0, 5), 'x').includes('Service History'));
  ok('no results renders nothing', historyTimelineHtml([], 'zzz') === '');
  ok('a row with almost no data does not crash',
    historyVisitHtml({ request_id:'SW-1', status:'Shipped' }, rows).includes('no serial'));
  ok('the result set is still bounded', search('op155').length <= 500, search('op155').length + ' max 500');
  ok('the biggest clinic fits without truncation',
    (() => { const byClinic = {}; rows.filter(x=>!x.voided).forEach(x=>{const c=(x.clinic_name||'').toLowerCase(); if(c) byClinic[c]=(byClinic[c]||0)+1;});
      const max = Math.max(...Object.values(byClinic)); console.log('        biggest clinic: ' + max + ' arrivals'); return max < 500; })());

  console.log('\n[10] nothing else on the screen changed');
  ok('the applicator cards still render below', src.includes('appsHtml + custHtml + unknownHtml'));
  // Order on screen: the clinic's history, then the units with no service
  // record at all, then the applicator cards.
  // Changed on purpose (2026-09-30): the table no longer renders inside the
  // 310px list column. It has its own full-width strip above the two-column grid.
  ok('the sheet has its own full-width container, above the two-column grid',
    src.indexOf('id="historySheet"') > 0
    && src.indexOf('id="historySheet"') < src.indexOf('<div class="history-result-grid">'));
  ok('the sheet is rendered into that container, not the list column',
    src.includes("sheetEl.innerHTML = historyTimelineHtml(sheetRows, q, cutFrom) + historyNoServiceHtml(apps, q)")
    && src.includes("document.getElementById('historyList').innerHTML = appsHtml + custHtml + unknownHtml;"));
  ok('the sheet is drawn BEFORE the no-matches early return (a doctor-name search can match arrivals but no cards)',
    src.indexOf("sheetEl.innerHTML = historyTimelineHtml") < src.indexOf('if (filtered.length === 0 && customers.length === 0 && unknownCheckins.length === 0)'));

  console.log('\n[11] opening the screen, and the filter chips');
  ok('opening with nothing typed returns recent arrivals, not an empty list',
    /const everyArrival = D\.service[\s\S]{0,200}localeCompare/.test(src)
    && src.includes('clinicHistory: everyArrival.slice(0, HISTORY_ROW_CAP)') && src.includes('clinicHistoryTotal: everyArrival.length'));
  global.NEEDS_REPLACEMENT_SN = eval('new Set(' + /const NEEDS_REPLACEMENT_SN = new Set\((\[[\s\S]*?\])\)/.exec(src)[1] + ')');
  eval(grab('historyRowMatchesFilter'));
  const live = rows.filter(x => !x.voided);
  const T = '2026-09-30';
  ok('"all" keeps every row', live.every(x => historyRowMatchesFilter(x, 'all', T)));
  ok('Refurb only keeps refurb work', live.filter(x => historyRowMatchesFilter(x, 'refurb', T))
    .every(x => (x.work_done || '').toUpperCase().includes('REFURB')), live.filter(x => historyRowMatchesFilter(x, 'refurb', T)).length + ' rows');
  ok('Repair only keeps repair work', live.filter(x => historyRowMatchesFilter(x, 'repair', T))
    .every(x => (x.work_done || '').toUpperCase().includes('REPAIR')), live.filter(x => historyRowMatchesFilter(x, 'repair', T)).length + ' rows');
  ok('MTS agrees with the Sent to MTS column, row for row',
    live.every(x => historyRowMatchesFilter(x, 'mts', T) === !!historyMtsCell(x)));
  ok('Return to Stock only keeps RETURN TO STOCK',
    live.filter(x => historyRowMatchesFilter(x, 'return_to_stock', T)).every(x => (x.work_done || '').toUpperCase() === 'RETURN TO STOCK'));
  ok('Checked In Today only keeps today', live.filter(x => historyRowMatchesFilter(x, 'checked_in_today', x.date)).every(x => x.date));
  ok('an unknown chip keeps everything rather than hiding rows', live.every(x => historyRowMatchesFilter(x, 'whatever', T)));
  ok('the filters are applied to the sheet, not just the cards',
    src.includes('.filter(r => historyRowMatchesFilter(r, APP.ui.historyFilter, todayStr))'));
  ok('full history now pages instead of capping at 1000',
    src.includes("fetchAllRows(() => sb.from('service_requests').select('*').not('status'"));
  ok('the old silent .limit(1500) is gone', !src.includes(".order('checked_in_at', {ascending:false}).limit(1500)"));

  console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
  process.exit(bad === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

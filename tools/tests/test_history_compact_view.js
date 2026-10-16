// Client History view (Isaac 2026-10-09/10): Compact on = tight rows AND the columns fit the screen; Compact off = every column, slide sideways; "Fit to screen" overrides either way;
// Columns menu; scrolling down works; full screen sits above the top bar. Real browser, real CSS, fake rows. Optional argv[2] = file.
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: EXE });
  const run = async (width) => {
    const pg = await b.newPage({ viewport: { width, height: 900 } });
    const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
    const r = await pg.evaluate(async () => {
      const out = {};
      const mk = (id, sn) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: 'ZZ VIEW CLINIC', swid: 1, status: 'shipped', work_done: 'REFURB', app_type: '100 S APP', checked_in_at: '2026-10-05T15:00:00Z', voided: false, priority: 'regular' }, {});
      const rows = Array.from({ length: 40 }, (_, i) => mk('V' + i, 'OP155S9907' + String(i).padStart(2, '0'))); APP.data.service = rows; APP.data.applicators = [];
      APP.session = { user_id: 'u', name: 'Isaac', initials: 'I', role: 'admin', colorIdx: 0 };
      try { goTo('history'); } catch (e) {}
      const appEl = document.getElementById('app'); if (appEl) appEl.style.display = 'flex'; const ls = document.getElementById('loginScreen'); if (ls) ls.style.display = 'none';
      await new Promise(r => setTimeout(r, 400));
      try { ['hsHidden', 'hsCompact', 'hsFit'].forEach(k => localStorage.removeItem('techflow.' + k)); } catch (e) {}
      APP.ui.historySheetFull = false; document.body.style.overflow = '';
      const holder = document.getElementById('historySheet');
      holder.innerHTML = historyTimelineHtml(rows, 'zz view', 0);
      const panel = () => document.getElementById('historySheetPanel');
      const shown = () => [...panel().querySelectorAll('thead th')].filter(t => getComputedStyle(t).display !== 'none').map(t => t.textContent.trim());
      const scroller = () => panel().querySelector('.hs-scroll');
      const btns = () => [...panel().querySelectorAll('.hs-actions .tb-btn')].map(x => x.textContent.trim()).filter(t => /Fit|Compact/.test(t));
      const note = () => panel().querySelector('.hs-sub').textContent;
      const tw = () => parseFloat(panel().querySelector('table').style.width);
      const pad = () => getComputedStyle(panel().querySelector('tbody td:nth-child(2)')).paddingTop;
      const slide = () => scroller().scrollWidth > scroller().clientWidth + 1;
      out.avail = holder.clientWidth; out.allTh = panel().querySelectorAll('thead th').length; out.cells = [...panel().querySelectorAll('tbody tr')].map(tr => tr.children.length);
      // 1. the default: Compact on, fitting on
      out.def = { shown: shown(), btns: btns(), note: note(), width: tw(), pad: pad(), compactClass: panel().classList.contains('hs-compact') };
      // scrolling down through the rows
      const sc = scroller(); sc.scrollTop = 150; out.vScroll = { overflowY: getComputedStyle(sc).overflowY, canScrollDown: sc.scrollHeight > sc.clientHeight, moved: sc.scrollTop > 0 };
      // 2. Fit to screen switched OFF while compact stays on: every column, slide sideways
      toggleHistoryFit(); out.fitOff = { shown: shown(), btns: btns(), note: note(), width: tw(), canSlide: slide(), overflowX: getComputedStyle(scroller()).overflowX };
      toggleHistoryFit(); localStorage.removeItem('techflow.hsFit'); historyRedrawPanel(); // back to the default: fitting follows Compact
      // 3. Compact OFF: every column, roomier, slide sideways
      toggleHistoryDensity(); out.compactOff = { shown: shown(), btns: btns(), note: note(), width: tw(), pad: pad(), canSlide: slide() }; toggleHistoryDensity();
      // 4. full screen with the default (fit on): the whole window is available, and the table's own buttons are on top
      toggleHistorySheetFull(true); await new Promise(r => setTimeout(r, 200));
      out.full = { shown: shown() };
      const btn = [...panel().querySelectorAll('.hs-actions .tb-btn')].find(x => /Export CSV/.test(x.textContent)); const bb = btn.getBoundingClientRect();
      const hit = document.elementFromPoint(bb.left + bb.width / 2, bb.top + bb.height / 2); out.full.exportReachable = !!(hit && hit.closest('#historySheetPanel')); out.full.hit = hit ? hit.tagName + '.' + hit.className : 'none';
      const cm = panel().querySelector('.hs-actions summary'); const cb = cm.getBoundingClientRect(); const hit2 = document.elementFromPoint(cb.left + cb.width / 2, cb.top + cb.height / 2); out.full.columnsReachable = !!(hit2 && hit2.closest('#historySheetPanel'));
      toggleHistorySheetFull(false);
      // 5. Columns menu and reset
      toggleHistoryCol('email', false); out.hideEmail = { shown: shown(), stored: localStorage.getItem('techflow.hsHidden') };
      resetHistoryCols(); out.reset = { shown: shown(), hidden: localStorage.getItem('techflow.hsHidden'), fit: localStorage.getItem('techflow.hsFit') };
      toggleHistoryCol('clinic', false); out.clinicStillShown = shown().includes('Clinic'); resetHistoryCols();
      return out;
    });
    await pg.close(); return { r, errs };
  };
  const wide = await run(2900), mid = await run(1400); const r = mid.r;
  console.log('1400px: compact on shows', r.def.shown.length, '| fit off shows', r.fitOff.shown.length, '| compact off shows', r.compactOff.shown.length, '| full screen (compact on) shows', r.full.shown.length);
  const KEY = ['Clinic', 'Date In', 'Status', 'Billed', 'App SN', 'Refurb / Repair'];
  ok(r.allTh === 21 && r.cells.every(n => n === 21), 'every row still has all 21 cells, whatever is hidden (counts, CSV and search are untouched)');
  ok(r.def.compactClass && r.def.btns.join('|') === 'Compact: on|Fit to screen: on', 'Compact is on by default, and it fits the screen: ' + r.def.btns.join(' | '));
  ok(r.def.shown.length < 21 && KEY.every(k => r.def.shown.includes(k)) && /column.* hidden to fit/.test(r.def.note) && r.def.width <= r.avail, 'Compact on: the least important columns hide to fit (' + r.def.shown.length + ' shown, ' + Math.round(r.def.width) + 'px of ' + r.avail + 'px), the six key columns never hide, and it says how many are hidden');
  ok(r.fitOff.shown.length === 21 && r.fitOff.canSlide && /auto|scroll/.test(r.fitOff.overflowX) && !/hidden to fit/.test(r.fitOff.note) && /Fit to screen: off/.test(r.fitOff.btns.join('|')), 'Fit to screen OFF (still compact): all 21 columns and you slide sideways (' + Math.round(r.fitOff.width) + 'px in ' + r.avail + 'px)');
  ok(r.compactOff.shown.length === 21 && r.compactOff.canSlide && /Compact: off/.test(r.compactOff.btns.join('|')), 'Compact OFF: every column, slide sideways');
  ok(parseFloat(r.def.pad) < parseFloat(r.compactOff.pad) && r.fitOff.width < r.compactOff.width, 'compact is tighter and narrower than comfortable (' + r.def.pad + ' vs ' + r.compactOff.pad + '; ' + Math.round(r.fitOff.width) + 'px vs ' + Math.round(r.compactOff.width) + 'px for the same 19 columns)');
  ok(r.vScroll.canScrollDown && /auto|scroll/.test(r.vScroll.overflowY) && r.vScroll.moved, 'scrolling down through the rows works: ' + JSON.stringify(r.vScroll));
  ok(r.full.shown.length > r.def.shown.length, 'in full screen the fit uses the whole window, so more columns fit (' + r.full.shown.length + ' vs ' + r.def.shown.length + ')');
  ok(r.full.exportReachable && r.full.columnsReachable, 'in full screen the table\'s own buttons (Columns, Export CSV) are on top and clickable, not under the top bar (' + r.full.hit + ')');
  ok(!r.hideEmail.shown.includes('Email') && r.hideEmail.stored && JSON.parse(r.hideEmail.stored).includes('email'), 'a person can hide a column from the Columns menu and it is remembered in this browser');
  ok(r.reset.shown.join('|') === r.def.shown.join('|') && r.reset.hidden === null && r.reset.fit === null, '"Show all columns" clears their choices and goes back to the default view');
  ok(r.clinicStillShown, 'the Clinic column cannot be hidden');
  ok(wide.r.def.shown.length === 21, 'a very wide screen shows all 21 even with Compact on');
  ok(wide.errs.length + mid.errs.length === 0, 'no page errors ' + [...wide.errs, ...mid.errs].join(' | '));
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

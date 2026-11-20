// Layout Isaac asked for (2026-10-19, after seeing staging):
//  - Notifications: a round bell ICON in the My Work header (beside Summary / the 100% box), a dropdown with an unread count, and a pop-up when something new happens to your job.
//  - My Replacements and "Other Techs Waiting on Replacement" stay under My Active Jobs, with headings as big as "My TRT Stock / To MTS / Credit Hold / OOO".
//  - "Replacements" is an item in the LEFT SIDEBAR right under Waiting on Carts (not a tab in the tab row); it opens My Active Jobs at those sections.
// Real page and computed styles, server stubbed. Optional argv[2] = page to test.
const path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
const q = async (sql) => (await fetch('https://api.supabase.com/v1/projects/' + require('../lib/env').supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + require('../lib/env').supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const users = await q("select user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only from users");
  const b = await chromium.launch({ executablePath: EXE }); const pg = await b.newPage({ viewport: { width: 1500, height: 1000 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async ({ users }) => {
    const toasts = []; window.toast = (m) => toasts.push(String(m));
    const techs = users.filter(u => u.role === 'tech' && u.active), [t1, t2] = techs;
    APP.data.users = users; APP.data.applicators = []; APP.cartsReady = true;
    APP.session = { user_id: t1.user_id, name: t1.name, initials: t1.initials, role: 'tech', colorIdx: 0 };
    const mk = (id, tech) => mapServiceRow({ request_id: id, app_sn: 'OP155S99' + id.slice(-4), clinic_name: 'ZZ TEST CLINIC', swid: 99999, status: 'waiting_replacement', technician: tech.user_id, work_done: 'REPAIR-SENT TO MTS', app_type: '100 APP', checked_in_at: '2026-10-10T15:00:00Z', voided: false, priority: '2-Day' }, {});
    APP.data.service = [mk('SW-T001', t1), mk('SW-T002', t2)];
    const now = Date.now(); let feedRows = [{ created_at: new Date(now - 5 * 60000).toISOString(), actor: t2.user_id, action: 'Picked up a waiting replacement', detail: 'OP155S99T000: from ' + t1.name + ' to ' + t2.name }];
    sb.from = () => { const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: feedRows, error: null }).then(res, rej); return () => ch; } }); return ch; };
    try { localStorage.removeItem('tf_movefeed_seen_' + t1.user_id); } catch (e) {}
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    buildNav(); goTo('mywork'); await new Promise(r => setTimeout(r, 300));
    const out = {};
    // sidebar
    const items = [...document.querySelectorAll('#sidebarNav .nav-item')].map(n => n.textContent.trim().replace(/\s+/g, ' '));
    out.sidebar = items;
    // tab row
    out.tabRowHasReplacements = !!document.getElementById('stabReplacements') || [...document.querySelectorAll('.stab')].some(x => /Replacements/.test(x.textContent));
    // sections under Active Jobs
    out.sections = { mine: !!document.querySelector('#sub-active #waitingReplacementSection'), other: !!document.querySelector('#sub-active #otherWaitingSection'), feedPanelInActive: !!document.querySelector('#sub-active #moveFeedList') };
    // sidebar click
    setSub(document.getElementById('stabReady'), 'sub-ready'); await new Promise(r => setTimeout(r, 100));
    const navBtn = [...document.querySelectorAll('#sidebarNav .nav-item')].find(n => /Waiting on Replacements/.test(n.textContent)); navBtn.click(); await new Promise(r => setTimeout(r, 400));
    out.afterNav = { activeOn: document.getElementById('sub-active').classList.contains('on'), mywork: document.getElementById('view-mywork').classList.contains('on'), mineShown: document.getElementById('waitingReplacementSection').style.display !== 'none' };
    // heading sizes
    const size = (el) => el ? parseFloat(getComputedStyle(el).fontSize) : 0;
    document.getElementById('myHeldSection').style.display = '';
    const chev = document.querySelector('#otherWaitingSection .chev'); out.chev = chev ? chev.textContent : null; const ah = [...document.querySelectorAll('#sub-active .p-title, #sub-active .sh')].find(x => x.textContent.trim() === 'Active Jobs'); out.activeHeading = ah ? size(ah) : 0;
    out.sizes = { mine: size(document.querySelector('#waitingReplacementSection .p-title')), other: size(document.querySelector('#otherWaitingSection .p-title')), ref: size(document.querySelector('#myHeldSection .p-title')) };
    // the bell
    renderWaitingReplacement(); await new Promise(r => setTimeout(r, 300)); await loadMovementFeed(true);
    const bell = document.getElementById('moveFeedBell'), hdr = document.querySelector('#view-mywork .pg-hd');
    const summaryBtn = [...hdr.querySelectorAll('button')].find(x => /Summary/.test(x.textContent));
    out.bell = { inHeader: !!bell && hdr.contains(bell), visible: !!bell && bell.offsetParent !== null, textOnly: bell.textContent.trim().replace(/\d+/g, ''), round: getComputedStyle(bell).borderRadius, hasSvg: !!bell.querySelector('svg'), beforeSummary: !!summaryBtn && (bell.compareDocumentPosition(summaryBtn) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0, badge: document.getElementById('moveFeedBellBadge').textContent, badgeShown: getComputedStyle(document.getElementById('moveFeedBellBadge')).display !== 'none', panelClosed: document.getElementById('notifPanel').style.display === 'none' };
    // open it
    bell.click(); await new Promise(r => setTimeout(r, 300));
    const panel = document.getElementById('notifPanel');
    out.open = { shown: panel.style.display !== 'none', rows: document.querySelectorAll('#moveFeedList > div').length, highlighted: document.querySelectorAll('#moveFeedList > div[style*="flag-s"]').length, badgeStill: getComputedStyle(document.getElementById('moveFeedBellBadge')).display !== 'none' };
    // click elsewhere closes it and marks it read
    document.getElementById('myWorkSub').click(); await new Promise(r => setTimeout(r, 100));
    out.closed = { hidden: panel.style.display === 'none', badgeGone: getComputedStyle(document.getElementById('moveFeedBellBadge')).display === 'none' };
    // a NEW event arrives: a pop-up, once, and the bell lights up again
    toasts.length = 0;
    feedRows = [{ created_at: new Date(Date.now() + 2000).toISOString(), actor: t2.user_id, action: 'Picked up a waiting replacement', detail: 'OP155S99T111: from ' + t1.name + ' to ' + t2.name }].concat(feedRows);
    await loadMovementFeed(true); await loadMovementFeed(true);
    out.popup = { count: toasts.length, text: toasts[0] || '', bell: document.getElementById('moveFeedBellBadge').textContent };
    // mark all read
    bell.click(); await new Promise(r => setTimeout(r, 100)); [...panel.querySelectorAll('button')].find(x => /Mark all read/.test(x.textContent)).click();
    out.markAll = getComputedStyle(document.getElementById('moveFeedBellBadge')).display === 'none';
    return out;
  }, { users });
  await b.close();
  const i = r.sidebar.findIndex(x => /^Waiting on Carts/.test(x)), j = r.sidebar.findIndex(x => /^Waiting on Replacements/.test(x));
  // since 2026-11-20 the Waiting on Carts item is only for admins and Final QC, so a technician's menu has Waiting on Replacements and no Waiting on Carts at all
  ok(j >= 0 && i === -1, 'LEFT SIDEBAR: a technician sees "Waiting on Replacements" and no "Waiting on Carts" (' + r.sidebar.filter(x => /Waiting on Carts|Waiting on Replacements/.test(x)).join(' > ') + ')');
  ok(!r.tabRowHasReplacements, 'it is NOT a tab in the My Work tab row');
  ok(r.sections.mine && r.sections.other && !r.sections.feedPanelInActive, 'My Replacements and the Other Techs drop-down are under My Active Jobs');
  ok(r.afterNav.mywork && r.afterNav.activeOn && r.afterNav.mineShown, 'clicking the sidebar item opens My Work on My Active Jobs, at My Replacements');
  ok(r.sizes.ref > 0 && r.sizes.mine === r.sizes.ref && r.sizes.other === r.sizes.ref, 'the headings are the same size as the "My TRT Stock / To MTS / Credit Hold / OOO" heading: ' + JSON.stringify(r.sizes));
  ok(r.chev === String.fromCharCode(0x25b8), 'the drop-down arrow is a real arrow character, not escape text: "' + r.chev + '"');
  ok(r.activeHeading > 0 && r.activeHeading === r.sizes.ref, '"Active Jobs" is a real heading, the same size as the others: ' + r.activeHeading + 'px vs ' + r.sizes.ref + 'px');
  ok(r.bell.inHeader && r.bell.visible && r.bell.beforeSummary, 'the bell is in the My Work header row, just before the Summary button');
  ok(r.bell.hasSvg && r.bell.textOnly === '' && parseFloat(r.bell.round) >= 10, 'it is an icon only (no words), round: radius ' + r.bell.round);
  ok(r.bell.badgeShown && r.bell.badge === '1' && r.bell.panelClosed, 'it shows a red 1 for the job picked up from me, and the list starts closed');
  ok(r.open.shown && r.open.rows === 1 && r.open.highlighted === 1, 'clicking it opens a dropdown listing the event, highlighted as new');
  ok(r.closed.hidden && r.closed.badgeGone, 'clicking anywhere else closes it and clears the count');
  ok(r.popup.count === 1 && /picked up a waiting replacement/i.test(r.popup.text) && r.popup.bell === '1', 'something new gives ONE pop-up, and the bell lights up again: "' + r.popup.text + '"');
  ok(r.markAll, '"Mark all read" clears the count');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

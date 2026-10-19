// The Replacements tab (Isaac, after seeing staging): it sits right after Waiting on Carts, opens its own screen with three panels whose headings are as big as the "My TRT Stock" one, the sections are gone from Active Jobs,
// and a Notifications bell on Active Jobs shows the unread count and opens Recent movement. Real page and computed styles, server stubbed. Optional argv[2] = page to test.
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
    window.toast = () => {};
    const techs = users.filter(u => u.role === 'tech' && u.active), [t1, t2] = techs;
    APP.data.users = users; APP.data.applicators = []; APP.cartsReady = true;
    APP.session = { user_id: t1.user_id, name: t1.name, initials: t1.initials, role: 'tech', colorIdx: 0 };
    const mk = (id, tech) => mapServiceRow({ request_id: id, app_sn: 'OP155S99' + id.slice(-4), clinic_name: 'ZZ TEST CLINIC', swid: 99999, status: 'waiting_replacement', technician: tech.user_id, work_done: 'REPAIR-SENT TO MTS', app_type: '100 APP', checked_in_at: '2026-10-10T15:00:00Z', voided: false, priority: '2-Day' }, {});
    APP.data.service = [mk('SW-T001', t1), mk('SW-T002', t2)];
    const now = Date.now(); const feedRows = [{ created_at: new Date(now - 5 * 60000).toISOString(), actor: t2.user_id, action: 'Picked up a waiting replacement', detail: 'OP155S99T000: from ' + t1.name + ' to ' + t2.name }];
    sb.from = () => { const ch = new Proxy(function () {}, { get(_, k) { if (k === 'then') return (res, rej) => Promise.resolve({ data: feedRows, error: null }).then(res, rej); return () => ch; } }); return ch; };
    try { localStorage.removeItem('tf_movefeed_seen_' + t1.user_id); } catch (e) {}
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    goTo('mywork'); await new Promise(r => setTimeout(r, 300));
    const out = {};
    const tabs = [...document.querySelectorAll('.stab')].filter(x => getComputedStyle(x).display !== 'none').map(x => x.id);
    out.tabOrder = tabs; out.tabLabel = (document.getElementById('stabReplacements') || {}).textContent;
    out.inActive = !!document.querySelector('#sub-active #waitingReplacementSection, #sub-active #otherWaitingSection, #sub-active #moveFeedSection');
    out.inTab = !!document.querySelector('#sub-replacements #waitingReplacementSection') && !!document.querySelector('#sub-replacements #otherWaitingSection') && !!document.querySelector('#sub-replacements #moveFeedSection');
    // the bell, before and after the feed has loaded
    renderWaitingReplacement(); await new Promise(r => setTimeout(r, 300)); loadMovementFeed(true); await new Promise(r => setTimeout(r, 300));
    setSub(document.getElementById('stabActive'), 'sub-active'); await new Promise(r => setTimeout(r, 200));
    const bell = document.getElementById('moveFeedBell'); out.bell = { exists: !!bell, visible: !!bell && bell.offsetParent !== null, inActiveHeader: !!bell && !!bell.closest('#sub-active'), badge: document.getElementById('moveFeedBellBadge').textContent, badgeShown: getComputedStyle(document.getElementById('moveFeedBellBadge')).display !== 'none' };
    // click the bell
    bell.click(); await new Promise(r => setTimeout(r, 400));
    out.afterBell = { tabOn: document.getElementById('sub-replacements').classList.contains('on'), feedOpen: document.getElementById('moveFeedSection').open, badgeShown: getComputedStyle(document.getElementById('moveFeedBellBadge')).display !== 'none', feedRows: document.querySelectorAll('#moveFeedList > div').length };
    // heading sizes against the reference heading
    const size = (el) => el ? parseFloat(getComputedStyle(el).fontSize) : 0;
    document.getElementById('myHeldSection').style.display = '';
    out.sizes = { mine: size(document.querySelector('#waitingReplacementSection .p-title')), other: size(document.querySelector('#otherWaitingSection .p-title')), feed: size(document.querySelector('#moveFeedSection .p-title')), ref: size(document.querySelector('#myHeldSection .p-title')) };
    out.tabBadge = document.getElementById('replacementsTabCount').textContent;
    return out;
  }, { users });
  await b.close();
  const i = r.tabOrder.indexOf('stabCarts'), j = r.tabOrder.indexOf('stabReplacements');
  ok(j >= 0 && /Replacements/.test(r.tabLabel), 'there is a "Replacements" tab: "' + r.tabLabel.trim() + '"');
  ok(i < 0 ? j > 0 : j === i + 1, 'it sits immediately after Waiting on Carts (order: ' + r.tabOrder.join(' > ') + ')');
  ok(r.inTab && !r.inActive, 'the three sections live in that tab and are gone from Active Jobs');
  ok(r.sizes.ref > 0 && r.sizes.mine === r.sizes.ref && r.sizes.other === r.sizes.ref && r.sizes.feed === r.sizes.ref, 'the three headings are the same size as the "My TRT Stock / To MTS / Credit Hold / OOO" heading: ' + JSON.stringify(r.sizes));
  ok(r.bell.exists && r.bell.visible && r.bell.inActiveHeader, 'a Notifications bell is on the Active Jobs header and is visible');
  ok(r.bell.badgeShown && r.bell.badge === '1', 'it shows 1 unread (a job picked up from me): "' + r.bell.badge + '"');
  ok(r.afterBell.tabOn && r.afterBell.feedOpen && r.afterBell.feedRows === 1, 'clicking it opens the Replacements tab with Recent movement open and the event listed');
  ok(!r.afterBell.badgeShown, 'opening it marks the notification read: the red count goes away');
  ok(r.tabBadge === '2', 'the tab counts every waiting job (' + r.tabBadge + ')');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

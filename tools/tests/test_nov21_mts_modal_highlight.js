// Isaac 2026-11-21: From MTS check-in button + TRT Stock > Needs Work > From MTS section (not billed); the replacement check is a designed pop-up; the Billing Log has a highlight pencil; drop-down lists use the app's own look where the browser supports it.
const path = require('path'); const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe }); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = [];
  pg.on('pageerror', e => { if (!/reading 'ready_queue'/.test(e.message)) errs.push(e.message); });
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1300);
  const r = await pg.evaluate(async () => {
    const o = {}; window.toast = () => {};
    APP.session = { user_id: 'u1', name: 'Admin', role: 'admin', view_only: false }; APP.data.users = [{ user_id: 'u1', name: 'Admin', role: 'admin', active: true }];
    // From MTS buttons exist in both check-in forms and send clinic MTS without asking
    o.btns = !!document.getElementById('ciBtnFromMts') && !!document.getElementById('mwCiBtnFromMts');
    o.src = String(submitCheckIn).includes('forceFromMts') && String(submitCheckInMyWork).includes('forceFromMts') && String(submitCheckIn).includes('!fromMts && await billingHoldReady()');
    // Needs Work has a From MTS section
    const mk = (id, sn, notes) => mapServiceRow({ request_id: id, app_sn: sn, clinic_name: 'TRT Stock', swid: 0, status: 'stocked', work_done: 'RETURN TO STOCK', app_type: '100 APP', checked_in_at: '2026-11-18T15:00:00Z', check_in_notes: notes, voided: false }, {});
    const a = mk('SW-A', 'OP155000001', 'Came from MTS'), b = mk('SW-B', 'OP155000002', 'Came from Pioneer Spine');
    o.fromMts = [stockFromMts(a), stockFromMts(b)];
    APP.data.service = [a, b]; APP.data.stockState = {}; APP.data.applicators = [];
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show'); goTo('mywork'); trtStockSubTab = 'needs'; renderTrtStockTab();
    const list = document.getElementById('trtStockList').innerText.replace(/\s+/g, ' '); o.needs = list;
    // designed pop-up
    const p = confirmLines('CHECK', ['HEADING ONE', 'line a', '', 'last']); await new Promise(r => setTimeout(r, 50));
    o.modal = !!document.getElementById('confirmLinesBg'); o.nativeNot = !String(confirmReplacementSerial).includes('confirm(');
    document.getElementById('clOk').click(); o.yes = await p;
    const p2 = confirmLines('CHECK', ['x']); await new Promise(r => setTimeout(r, 20)); document.getElementById('clCancel').click(); o.no = await p2;
    // highlight pencil on the Billing Log
    const s1 = Object.assign(mapServiceRow({ request_id: 'SW-H', service_display_id: 'SRV-H', app_sn: 'OP155000009', clinic_name: 'Some Clinic', swid: 1, status: 'shipped', work_done: 'REFURB', app_type: '100 APP', checked_in_at: '2026-11-18T15:00:00Z', voided: false }, {}), { db_billing_status: 'READY', billing_type: 'CUSTOMER_SERVICE', billed_date: '2026-11-18' });
    APP.data.service = [s1]; let upserts = 0;
    sb.from = (t) => { const q = new Proxy({}, { get: (_, k) => k === 'then' ? (res) => res({ data: [], error: null }) : (k === 'upsert' ? () => { upserts++; return q; } : () => q) }); return q; };
    document.querySelectorAll('.view').forEach(v => v.classList.remove('on')); const v = document.getElementById('view-billing'); v.classList.add('on'); v.style.display = 'block'; for (let pp = v.parentElement; pp && pp !== document.body; pp = pp.parentElement) { if (getComputedStyle(pp).display === 'none') pp.style.display = 'block'; }
    APP.data.hlAt = Date.now(); APP.data.hlShared = true; APP.data.highlights = {}; renderBillingTable();
    o.pencil = !!document.querySelector('#billingTableBody button[aria-label="Highlight this line"]');
    await setRowHighlight('SW-H', 'yellow'); o.upserts = upserts; const tr = document.querySelector('#billingTableBody tr'); o.bg = tr ? tr.getAttribute('style') : '';
    await setRowHighlight('SW-H', ''); const tr2 = document.querySelector('#billingTableBody tr'); o.cleared = !/rgba\(250/.test(tr2 ? tr2.getAttribute('style') || '' : '');
    o.baseSelect = CSS.supports('appearance', 'base-select') ? [...document.styleSheets].some(ss => { try { return [...ss.cssRules].some(r => r.type === CSSRule.SUPPORTS_RULE && /base-select/.test(r.conditionText)); } catch (e) { return false; } }) : 'unsupported here';
    return o;
  });
  ok(r.btns && r.src, 'both check-in forms have a From MTS button; it records MTS without asking and does not hold billing');
  ok(r.fromMts[0] === true && r.fromMts[1] === false, 'a stock unit that came from MTS is told apart from one that came from a clinic: ' + JSON.stringify(r.fromMts));
  ok(/From MTS/.test(r.needs) && /OP155000001/.test(r.needs) && /Needs Work/.test(r.needs), 'TRT Stock > Needs Work shows a From MTS section: ' + r.needs.slice(0, 160));
  ok(r.modal && r.nativeNot && r.yes === true && r.no === false, 'the replacement check is a designed pop-up with two answers');
  ok(r.pencil && r.upserts === 1 && /rgba\(250/.test(r.bg || '') && r.cleared, 'the Billing Log pencil colours a line, saves it once, and Clear removes it: ' + r.bg);
  ok(r.baseSelect === true || r.baseSelect === 'unsupported here', 'drop-down styling rule is present: ' + r.baseSelect);
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
  await br.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

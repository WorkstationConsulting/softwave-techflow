// Cross-check the Final QC queue (exactly as the LIVE app shows it) against the billing records, for Isaac / Leithan / Amanda. Read-only.
const fs = require('fs'), path = require('path');
const { chromium } = require('../../lib/env').playwright;
const EXE = require('../../lib/env').chromiumExe;
const LIVE = path.resolve(__dirname, process.env.XREF_FILE || '../../../apps/techflow/src/index.html');
const OUT = path.join(__dirname, '_xref_tmp'); 
const TOKEN = require('../../lib/env').supabaseToken, REF = require('../../lib/env').supabaseRef;
const q = async (sql) => { const r = await (await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) })).json(); if (!Array.isArray(r)) throw new Error(JSON.stringify(r).slice(0, 300)); return r; };
async function all(table, order) { const out = []; for (let o = 0; ; o += 400) { const rows = await q(`select * from ${table} order by ${order} limit 400 offset ${o}`); out.push(...rows); if (rows.length < 400) break; } return out; }
const csv = (rows, cols) => '\ufeff' + [cols.join(',')].concat(rows.map(r => cols.map(c => { const v = r[c] == null ? '' : String(r[c]); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','))).join('\r\n');
const nyDate = (ts) => ts ? new Date(ts).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) : '';

(async () => {
  console.log('reading the real records...');
  const [svc, bill, qc, stock, users] = await Promise.all([all('service_requests', 'request_id'), all('billing_entries', 'billing_id'), all('qc_events', 'qc_event_id'), q('select * from current_stock_state'), q('select user_id,name,initials,role from users')]);
  console.log('service', svc.length, '| billing', bill.length, '| qc events', qc.length);
  const b = await chromium.launch({ executablePath: EXE }); const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, acceptDownloads: true });
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + LIVE.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(2500);
  const queue = await pg.evaluate(async ([svc, bill, qc, stock, users]) => {
    const me = users.find(u => u.name === 'Isaac'); APP.data.users = users; APP.deviceAuthed = false;
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0 };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    const tables = { service_requests: svc, billing_entries: bill, qc_events: qc, current_stock_state: stock };
    sb.from = (table) => {
      const st = { filters: [], order: null, desc: false, from: 0, to: Infinity };
      const o = { select() { return o; }, in(col, vals) { st.filters.push(r => vals.includes(r[col])); return o; }, not(col, op, val) { const list = val.replace(/[()]/g, '').split(','); st.filters.push(r => !list.includes(r[col])); return o; },
        insert() { return o; }, update() { return o; }, upsert() { return o; }, delete() { return o; }, is() { return o; }, eq(c, v) { st.filters.push(r => r[c] === v); return o; }, order(c, opt) { st.order = c; st.desc = !!(opt && opt.ascending === false); return o; }, range(a, b2) { st.from = a; st.to = b2; return o; }, limit() { return o; },
        then(res, rej) { let rows = (tables[table] || []).filter(r => st.filters.every(f => f(r)));
          if (st.order) rows = rows.slice().sort((x, y) => (String(x[st.order]) < String(y[st.order]) ? -1 : 1) * (st.desc ? -1 : 1));
          let page = rows.slice(st.from, st.to === Infinity ? undefined : st.to + 1); if (page.length > 1000) page = page.slice(0, 1000);
          return Promise.resolve({ data: page, error: null }).then(res, rej); } };
      return o;
    };
    window.toast = () => {};
    await refreshServiceData();
    const list = await api('list_final_qc');
    return { count: list.length, total: APP.data.service.length, rows: list.map(r => ({ request_id: r.request_id, app_sn: r.app_sn || '', replacement_sn: r.replacement_sn || '', clinic: (r.clinic || '').replace(/&amp;/g, '&'), work_done: r.work_done || '', technician: r.technician || '', checked_in: r.date || '', work_completed_at: r.work_completed_at || '', priority: r.priority || '' })) };
  }, [svc, bill, qc, stock, users]);
  
  
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
  const out = await pg.evaluate(async () => {
    const res = {}; const all = APP.data.service;
    // 1. Final QC rows
    const me = APP.data.users.find(u => u.name === 'Leithan'); APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0 };
    try { goTo('finalqc'); } catch (e) {}
    finalQcCache = await api('list_final_qc'); finalQcCanFinalHere = true; renderFinalQcList();
    const rows = [...document.querySelectorAll('#finalQcList .qc-row')].map(x => ({ qi: x.querySelector('.qi').innerText.replace(/\s+/g, ' ').trim(), first: (x.querySelector('.qi').firstElementChild || {}).innerText }));
    const withRepl = finalQcCache.filter(r => r.replacement_sn).length;
    res.rows = rows.length; res.replRows = rows.filter(r => /Outgoing App/.test(r.qi));
    res.cacheRepl = withRepl;
    res.replClinicFirst = res.replRows.every(r => !/^OP155/.test(r.qi)); res.replHasReplFor = res.replRows.every(r => /Replacement for /.test(r.qi));
    res.normalRows = rows.filter(r => !/Outgoing App/.test(r.qi)); res.normalSerialFirst = res.normalRows.every(r => /^(OP155|OE0|OP1)/.test(r.qi));
    res.unknownCount = res.replRows.filter(r => /original serial unknown/.test(r.qi)).length;
    const lawson = res.replRows.find(r => /Lawson/.test(r.qi)); res.lawson = lawson ? lawson.qi : null;
    // 2. the stock-unit card
    const ret = all.find(r => r.request_id === 'SW-3050'); const card = ret ? buildWorkDoneHtml(ret).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') : '';
    res.card = card.slice(0, 330);
    // 3. fulfillment wording
    res.fulfil = { linked: fulfillmentLabel({ customer_fulfillment: 'NEW_APP', outgoing_service_job_id: 'SW-1' }), unlinked: fulfillmentLabel({ customer_fulfillment: 'NEW_APP', outgoing_service_job_id: '' }), same: fulfillmentLabel({ customer_fulfillment: 'SAME_UNIT' }) };
    // 4. where is the unit now: the unit's NEWEST record decides, never the catalogue's old "last shipped"
    const sn = 'OP155S990777';
    const mk = (o) => Object.assign(mapServiceRow({ request_id: 'SW-W' + Math.floor(Math.random() * 9000 + 1000), app_sn: sn, clinic_name: 'ZZ WHERE', swid: 99999, status: 'checked_in', technician: null, work_done: 'REFURB', app_type: 'OP155S', checked_in_at: '2026-10-07T15:00:00Z', voided: false, priority: 'regular' }, {}), o);
    const where = (rec) => { APP.data.service = [rec]; return historyWhereNow({ app_sn: sn, last_status: 'Shipped' }); };
    res.where = {
      readyQueue: where(mk({})),
      working: where(mk({ status: 'In Progress', technician: 'John' })),
      awaiting: where(mk({ status: 'Pending Final QC' })),
      passedWaiting: where(mk({ status: 'Shipped', tracking: '1Z999' })),
      scanned: where(mk({ status: 'Shipped', tracking: '1Z999', confirmed_shipped_at: '2026-10-07T20:00:00Z' })),
      noTracking: where(mk({ status: 'Shipped' })),
      carts: where(mk({ status: 'Waiting for Carts' })),
    };
    return res;
  });
  console.log(JSON.stringify({ rows: out.rows, replRows: out.replRows.length, cacheRepl: out.cacheRepl, unknownCount: out.unknownCount, lawson: out.lawson, where: out.where, fulfil: out.fulfil }, null, 1));
  ok(out.replRows.length === out.cacheRepl && out.replRows.length > 0, 'every Final QC row that carries a replacement serial uses the new layout (' + out.replRows.length + ' of ' + out.cacheRepl + ')');
  ok(out.replClinicFirst, 'on those rows the clinic comes first, not the serial');
  ok(out.replHasReplFor, 'each says "Replacement for <serial>" (or "original serial unknown")');
  ok(out.normalSerialFirst, 'every other Final QC row is unchanged: serial first');
  ok(/Replacement for OP155001096/.test(out.lawson || ''), 'Lawson: "Replacement for OP155001096" (the unit we kept), Outgoing App OP155003433');
  ok(/TRT Stock .*Serial OP155001096 Status READY Came From Lawson Chiropractic and Wellness Added to TRT Stock 2026-10-06 Reason Original retained after replacement Replaced By OP155003433/.test(out.card), 'the returned unit opens as the TRT Stock card Isaac drew: ' + out.card.slice(0, 200));
  ok(out.fulfil.linked === 'TRT Stock Replacement' && out.fulfil.unlinked === 'New App' && out.fulfil.same === 'Same Unit', 'Fulfillment says TRT Stock Replacement when a stock unit is linked, New App only otherwise: ' + JSON.stringify(out.fulfil));
  const W = out.where;
  ok(/^In the Ready Queue/.test(W.readyQueue) && !/Out at/.test(W.readyQueue), 'checked in = "' + W.readyQueue + '" (not "Out at the clinic", even though the catalogue says last shipped)');
  ok(W.working === 'In Active Jobs', 'in progress says WHERE, not who: "' + W.working + '"');
  ok(W.awaiting === 'Awaiting Final QC', 'in Final QC = "' + W.awaiting + '"');
  ok(/^Passed Final QC .* waiting for shipment confirmation/.test(W.passedWaiting), 'passed Final QC, tracking entered, not scanned = "' + W.passedWaiting + '"');
  ok(/^Out at the clinic/.test(W.scanned), 'only once scanned = "' + W.scanned + '"');
  ok(!/^Out at the clinic/.test(W.noTracking), 'marked shipped with no tracking and no scan is not "Out at the clinic": "' + W.noTracking + '"');
  ok(W.carts === 'Waiting on carts', 'waiting on carts = "' + W.carts + '"');
  await b.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

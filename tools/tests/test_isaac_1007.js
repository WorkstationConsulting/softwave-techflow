// Isaac's 2026-10-07 call, as rules (real production rows for the Final QC rows; synthetic rows for the "where is the unit now" steps). Writes none. XREF_FILE = file to test.
const fs = require('fs');
let s = fs.readFileSync(__dirname + '/check5d.js', 'utf8');
const j = s.indexOf('const IDS = ');
const head = s.slice(0, j);
const tail = `
  let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
  const out = await pg.evaluate(async () => {
    const res = {}; const all = APP.data.service;
    // 1. Final QC rows
    const me = APP.data.users.find(u => u.name === 'Leithan'); APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: 0 };
    try { goTo('finalqc'); } catch (e) {}
    finalQcCache = await api('list_final_qc'); finalQcCanFinalHere = true; renderFinalQcList();
    const rows = [...document.querySelectorAll('#finalQcList .qc-row')].map(x => ({ qi: x.querySelector('.qi').innerText.replace(/\\s+/g, ' ').trim(), first: (x.querySelector('.qi').firstElementChild || {}).innerText }));
    const withRepl = finalQcCache.filter(r => r.replacement_sn).length;
    res.rows = rows.length; res.replRows = rows.filter(r => /Outgoing App/.test(r.qi));
    res.cacheRepl = withRepl;
    res.replClinicFirst = res.replRows.every(r => !/^OP155/.test(r.qi)); res.replHasReplFor = res.replRows.every(r => /Replacement for /.test(r.qi));
    res.normalRows = rows.filter(r => !/Outgoing App/.test(r.qi)); res.normalSerialFirst = res.normalRows.every(r => /^(OP155|OE0|OP1)/.test(r.qi));
    res.unknownCount = res.replRows.filter(r => /original serial unknown/.test(r.qi)).length;
    const lawson = res.replRows.find(r => /Lawson/.test(r.qi)); res.lawson = lawson ? lawson.qi : null;
    // 2. the stock-unit card
    const ret = all.find(r => r.request_id === 'SW-3050'); const card = ret ? buildWorkDoneHtml(ret).replace(/<[^>]+>/g, ' ').replace(/\\s+/g, ' ') : '';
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
  await b.close(); console.log(fails ? '\\n' + fails + ' FAILED' : '\\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });
`;
fs.writeFileSync(__dirname + '/test_isaac_1007_run.js', head + tail);
console.log('written');

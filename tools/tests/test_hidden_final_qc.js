// Cross-check the Final QC queue (exactly as the LIVE app shows it) against the billing records, for Isaac / Leithan / Amanda. Read-only.
const fs = require('fs'), path = require('path');
const { chromium } = require('../lib/env').playwright;
const EXE = require('../lib/env').chromiumExe;
const LIVE = path.resolve(__dirname, process.env.XREF_FILE || '../../apps/techflow/src/index.html');
const OUT = path.join(__dirname, '_xref_tmp'); 
const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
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
  
  const res = await pg.evaluate(() => {
    const all = APP.data.service, queueIds = new Set(all.filter(r => false).map(r => r.request_id));
    const q = (window.__queueIds || []);
    return null;
  }).catch(() => null);
  const check = await pg.evaluate(async () => {
    const list = await api('list_final_qc'); const inQ = new Set(list.map(r => r.request_id));
    const all = APP.data.service, hiddenListed = new Set(finalQcHiddenList().map(h => h.r.request_id));
    const silent = all.filter(r => !r.voided && r.status === 'Pending Final QC' && !inQ.has(r.request_id) && !hiddenListed.has(r.request_id) && !isStockServiceJob(r, all)).map(r => r.request_id);
    // R2: any ticket hidden because of an older shipment
    const older = [];
    for (const h of finalQcHiddenList()) { const m = / on (SW-\d+)/.exec(h.why); if (!m) continue; const x = all.find(y => y.request_id === m[1]); const at = new Date((x && (x.sent_out_at_raw || x.confirmed_shipped_at)) || 0).getTime(), created = new Date(h.r.checked_in_at || 0).getTime(); if (at && created && at < created - 5 * 60000) older.push(h.r.request_id + ' hidden by ' + x.request_id); }
    // R3 synthetic
    const mk = (o) => Object.assign({ voided: false, status: 'Shipped', clinic: 'X', app_sn: '', replacement_sn: '', work_done: 'REFURB', qc_final: '' }, o);
    const shippedEarlier = mk({ request_id: 'SW-T1', app_sn: 'OP155S000T01', status: 'Shipped', tracking: '1Z', sent_out_at_raw: '2026-10-02T19:00:00Z', checked_in_at: '2026-10-01T20:00:00Z', clinic: 'Hutchison' });
    const newer = mk({ request_id: 'SW-T2', replacement_sn: 'OP155S000T01', status: 'Pending Final QC', work_done: 'REPLACEMENT FOR APP NOT HERE', checked_in_at: '2026-10-05T15:18:47Z', clinic: 'Saints' });
    const shippedLater = mk({ request_id: 'SW-T3', app_sn: 'OP155S000T01', status: 'Shipped', tracking: '1Z', sent_out_at_raw: '2026-10-06T19:00:00Z', checked_in_at: '2026-10-05T20:00:00Z', clinic: 'Saints' });
    // R4 (Thrive OP155001293, 2026-11-09): linked to its own outgoing job -> another CLINIC's shipment of the same serial is not proof; a same-clinic shipment still is
    const t4 = mk({ request_id: 'SW-T4', app_sn: 'OP155S000T04', replacement_sn: 'OP155S000T05', status: 'Pending Final QC', work_done: 'REPAIR-REPLACEMENT', checked_in_at: '2026-09-30T16:00:00Z', clinic: 'Thrive', outgoing_service_job_id: 'SW-T5' });
    const own = mk({ request_id: 'SW-T5', app_sn: 'OP155S000T05', status: 'Shipped', clinic: 'Thrive', checked_in_at: '2026-11-06T20:00:00Z' });
    const otherClinic = mk({ request_id: 'SW-T6', app_sn: 'OP155S000T05', status: 'Shipped', tracking: '1Z', sent_out_at_raw: '2026-10-14T19:00:00Z', checked_in_at: '2026-10-13T20:00:00Z', clinic: 'Revivo' });
    const sameClinic = mk({ request_id: 'SW-T7', app_sn: 'OP155S000T05', status: 'Shipped', tracking: '1Z', sent_out_at_raw: '2026-11-07T19:00:00Z', checked_in_at: '2026-11-06T21:00:00Z', clinic: 'Thrive' });
    const ownShipped = Object.assign({}, own, { tracking: '1Z', sent_out_at_raw: '2026-11-07T19:00:00Z' });
    const r4 = { otherClinicNotProof: replacementAlreadyShipped(t4, [t4, own, otherClinic]) === null, ownJobProves: !!replacementAlreadyShipped(t4, [t4, ownShipped]), sameClinicProves: !!replacementAlreadyShipped(t4, [t4, own, sameClinic]) };
    return { queue: list.length, silent, older, r4, r3_visible: replacementAlreadyShipped(newer, [shippedEarlier, newer]) === null, r3_legit_hidden: !!replacementAlreadyShipped(newer, [shippedLater, newer]) };
  });
  console.log('queue', check.queue, '| silently hidden:', JSON.stringify(check.silent), '| hidden by an OLDER shipment:', JSON.stringify(check.older));
  let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) bad++; };
  ok(check.silent.length === 0, 'R1 no Pending Final QC ticket is hidden without being listed in the visible notice');
  ok(check.older.length === 0, 'R2 no ticket is hidden by a shipment that happened before it existed');
  ok(check.r4.otherClinicNotProof && check.r4.ownJobProves && check.r4.sameClinicProves, 'R4 a ticket linked to its own outgoing job is not hidden by another clinic shipment of the same serial (Thrive/Revivo OP155001804); its own job, or a same-clinic shipment, still hides it: ' + JSON.stringify(check.r4));
  ok(check.r3_visible, 'R3 the Saints case (serial shipped 10/2, replacement ticket made 10/5) is visible in Final QC');
  ok(check.r3_legit_hidden, 'R3b a replacement that really shipped AFTER the ticket was made is still hidden (and reported)');
  await b.close(); console.log(bad ? bad + ' FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0);

  // ---- cross-reference with the billing records ----
  const billBy = new Map(); bill.forEach(x => { (billBy.get(x.request_id) || billBy.set(x.request_id, []).get(x.request_id)).push(x); });
  const svcBy = new Map(svc.map(r => [r.request_id, r]));
  const inSept = (d) => d >= '2026-09-01' && d <= '2026-10-05';
  const lines = queue.rows.map(p => {
    const raw = svcBy.get(p.request_id) || {};
    const own = (billBy.get(p.request_id) || [])[0];
    const sns = [p.app_sn, p.replacement_sn].map(x => (x || '').trim().toUpperCase()).filter(Boolean);
    const checkedIn = raw.checked_in_at ? new Date(raw.checked_in_at).getTime() - 86400000 : 0;
    const related = bill.filter(x => x.request_id !== p.request_id && (sns.includes((x.app_sn || '').trim().toUpperCase()) || sns.includes((x.replacement_sn || '').trim().toUpperCase())) && new Date(x.billing_created_at).getTime() >= checkedIn);
    let category, detail = '';
    if (own) { category = '1 ALREADY BILLED (this ticket has its own billing line)'; detail = `${own.billing_type} ${own.billing_status}, billed ${nyDate(own.billing_created_at)}`; }
    else if (related.length) {
      const isStock = (c) => /trts*stock/i.test(c || '');
      const strong = related.filter(x => sns.includes((x.app_sn || '').trim().toUpperCase()) && (((x.clinic_name || '').trim().toLowerCase() === (p.clinic || '').trim().toLowerCase()) || (isStock(x.clinic_name) && isStock(p.clinic)) || ((x.work_done || '') === (p.work_done || '') && (p.work_done || '') === 'RETURN TO STOCK')));
      category = strong.length ? '2A SAME UNIT BILLED ON ANOTHER TICKET: real duplicate (same clinic and same kind of work)' : '2B related line for the same unit, but a DIFFERENT line (the unit’s own TRT Stock service line; this ticket still needs its own line when it passes)';
      detail = (strong.length ? strong : related).map(x => `${x.request_id} ${x.clinic_name} ${x.work_done} ${x.billing_type}, billed ${nyDate(x.billing_created_at)}`).join(' | ');
    }
    else category = '3 NOT BILLED: still genuinely waiting for Final QC';
    const when = own ? nyDate(own.billing_created_at) : (related[0] ? nyDate(related[0].billing_created_at) : '');
    return { category, ...p, in_window_billing: when ? (inSept(when) ? 'YES' : 'no (' + when + ')') : '', billing_detail: detail, days_waiting: p.work_completed_at ? Math.round((Date.now() - new Date(p.work_completed_at).getTime()) / 86400000) : '' };
  }).sort((a, b) => a.category.localeCompare(b.category) || String(a.clinic).localeCompare(String(b.clinic)));
  const cols = ['category', 'request_id', 'clinic', 'app_sn', 'replacement_sn', 'work_done', 'technician', 'checked_in', 'work_completed_at', 'days_waiting', 'in_window_billing', 'billing_detail'];
  
  const passed = lines.filter(l => qc.some(e => e.request_id === l.request_id && e.is_final_pass));
  console.log('PASSED-BEFORE (a final-pass QC event already exists on the same ticket):', passed.length, passed.map(l => l.app_sn + ' ' + l.request_id).join(', '));
  const snOf = (id) => ((svcBy.get(id) || {}).app_sn || '').toUpperCase();
  const sameSnPass = lines.filter(l => { const sn = (l.app_sn || '').toUpperCase(); if (!sn) return false; const ci = new Date((svcBy.get(l.request_id) || {}).checked_in_at || 0).getTime() - 86400000;
    return qc.some(e => e.is_final_pass && e.request_id !== l.request_id && snOf(e.request_id) === sn && new Date(e.performed_at || 0).getTime() >= ci); });
  console.log('SAME SERIAL passed Final QC on ANOTHER ticket since this one was checked in:', sameSnPass.length, sameSnPass.map(l => l.app_sn + ' ' + l.request_id).join(', '));
  fs.writeFileSync(path.join(OUT, '1_Final QC queue - all, with billing check.csv'), csv(lines, cols));
  fs.writeFileSync(path.join(OUT, '2_ALREADY BILLED - do not bill again.csv'), csv(lines.filter(l => l.category.startsWith('1') || l.category.startsWith('2A')), cols));
  fs.writeFileSync(path.join(OUT, '2b_Related line only - NOT a duplicate, still needs its own line.csv'), csv(lines.filter(l => l.category.startsWith('2B')), cols));
  fs.writeFileSync(path.join(OUT, '3_NOT billed - still waiting for Final QC.csv'), csv(lines.filter(l => l.category.startsWith('3')), cols));
  const c1 = lines.filter(l => l.category.startsWith('1')).length, c2 = lines.filter(l => l.category.startsWith('2A')).length, c2b = lines.filter(l => l.category.startsWith('2B')).length, c3 = lines.filter(l => l.category.startsWith('3')).length;
  console.log(`\nFinal QC queue ${queue.count}:  already billed on its own ticket ${c1} | same unit billed on another ticket ${c2} | not billed, genuinely waiting ${c3}`);
  const waiting=lines.filter(l=>l.category.startsWith('3'));const wSept=waiting.filter(l=>l.work_completed_at&&nyDate(l.work_completed_at)>='2026-09-01'&&nyDate(l.work_completed_at)<='2026-09-30').length;const wOct=waiting.filter(l=>l.work_completed_at&&nyDate(l.work_completed_at)>='2026-10-01').length;console.log('of the '+waiting.length+' genuinely waiting: work completed in September',wSept,'| in October',wOct,'| earlier/unknown',waiting.length-wSept-wOct);
  console.log('of the already-billed ones, billed in September:', lines.filter(l => (l.category.startsWith('1') || l.category.startsWith('2A')) && l.in_window_billing === 'YES').length);

  // ---- the September billing export, exactly as the app produces it ----
  await pg.evaluate(() => { goTo('billing'); });
  await pg.waitForTimeout(1500);
  await pg.evaluate(() => { document.getElementById('acctExportFrom').value = '2026-09-01'; document.getElementById('acctExportTo').value = '2026-10-05'; document.getElementById('acctExportDateBasis').value = 'qc'; document.getElementById('acctExportStatusFilter').value = ''; });
  let exported = false;
  try {
    const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 20000 }), pg.evaluate(() => exportAccountingSheet())]);
    await dl.saveAs(path.join(OUT, '0_Sept 1 to Oct 5 billing export (Accounting Export, by Final QC pass date).csv')); exported = true;
  } catch (e) { console.log('app export failed:', e.message.slice(0, 120)); }
  console.log('September export from the app saved:', exported);
  // the plain billing records created in September, as a backup/cross-check list
  const sept = bill.filter(x => inSept(nyDate(x.billing_created_at))).map(x => ({ billed_date: nyDate(x.billing_created_at), request_id: x.request_id, clinic: x.clinic_name, app_sn: x.app_sn, replacement_sn: x.replacement_sn, work_done: x.work_done, billing_type: x.billing_type, billing_status: x.billing_status, final_qc_status: x.final_qc_status, tracking: x.tracking_number }));
  fs.writeFileSync(path.join(OUT, '0b_Sept 1 to Oct 5 billing records (raw list).csv'), csv(sept, ['billed_date', 'request_id', 'clinic', 'app_sn', 'replacement_sn', 'work_done', 'billing_type', 'billing_status', 'final_qc_status', 'tracking']));
  console.log('September billing records:', sept.length, '| page errors:', errs.length);
  fs.writeFileSync(path.join(OUT, '_numbers.json'), JSON.stringify({ queue: queue.count, alreadyOwn: c1, sameUnitOtherTicket: c2, notBilled: c3, septBillingRecords: sept.length, dbPending: svc.filter(r => r.status === 'pending_final_qc' && !r.voided).length }, null, 1));
  await b.close();
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

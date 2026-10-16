// Redesign safety net: every word the OLD app shows on a screen must still be there in the NEW app.
// Opens each screen of both builds with the same real records and compares the text of that screen (hidden tabs included).
// "Elevate, never remove" -- anything missing is listed by screen.
const fs = require('fs'), path = require('path');
const { chromium } = require('../../lib/env').playwright;
const EXE = require('../../lib/env').chromiumExe;
const OLD = path.resolve(__dirname, 'design/index_before_redesign.html');
const NEW = path.resolve(__dirname, '../../../apps/techflow/src/index.html');
const TOKEN = require('../../lib/env').supabaseToken, REF = require('../../lib/env').supabaseRef;
const q = async (sql) => { const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) }); const j = await r.json(); if (!Array.isArray(j)) throw new Error(JSON.stringify(j).slice(0, 200)); return j; };
const VIEWS = ['live', 'mywork', 'admin', 'scanship', 'seriallookup', 'history', 'billing', 'users', 'tickets', 'techkpi', 'recharge', 'kpidash', 'kpihistory', 'voids', 'audit', 'cs', 'repair'];
async function collect(file, users, raw, bill) {
  const browser = await chromium.launch({ executablePath: EXE });
  const pg = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; pg.on('pageerror', e => errors.push(String(e.message).slice(0, 120)));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' });
  await pg.waitForTimeout(2500);
  await pg.evaluate(([users, raw, bill]) => {
    const me = users.find(u => u.name === 'Isaac') || users.find(u => u.role === 'admin');
    APP.data.users = users; APP.deviceAuthed = false;
    APP.session = { user_id: me.user_id, name: me.name, initials: me.initials, role: me.role, colorIdx: me.color_index || 0, view_only: false };
    document.getElementById('loginScreen').style.display = 'none'; document.getElementById('app').classList.add('show');
    const bb = {}; bill.forEach(b => { bb[b.request_id] = b; });
    APP.data.service = raw.map(r => { const row = mapServiceRow(r, {}); const b = bb[r.request_id]; if (b) { row.tracking = b.tracking_number || ''; row.confirmed_shipped_at = b.confirmed_shipped_at || ''; row.db_billing_status = b.billing_status || ''; } return row; });
    buildNav();
  }, [users, raw, bill]);
  const out = {};
  const grab = () => pg.evaluate(() => {
    const words = (el) => el ? (el.textContent || '').toLowerCase().replace(/[0-9]+/g, ' ').replace(/[^\p{L}&+@/-]+/gu, ' ').split(/\s+/).filter(w => w.length > 2 && !/^[-/&+@]+$/.test(w)) : [];
    return { words: [...new Set(words(document.querySelector('.view.on')))], side: [...new Set(words(document.querySelector('.sidebar')))], top: [...new Set(words(document.querySelector('.topbar')))] };
  });
  for (const v of VIEWS) {
    try { await pg.evaluate((v) => { try { goTo(v); } catch (e) {} }, v); await pg.waitForTimeout(700); out[v] = await grab(); } catch (e) { out[v] = { words: [], side: [], top: [], err: e.message.slice(0, 80) }; }
  }
  // My Work has several tabs, each its own sub-view: open every one so their text counts
  const tabs = await pg.evaluate(() => [...document.querySelectorAll('#view-mywork .ptab')].map(b => b.getAttribute('onclick') || '').filter(Boolean));
  await pg.evaluate(() => { try { goTo('mywork'); } catch (e) {} });
  const extra = new Set();
  for (const code of tabs) { try { await pg.evaluate((c) => { try { new Function(c).call(document.querySelector('#view-mywork .ptab')); } catch (e) {} }, code); } catch (e) {} await pg.waitForTimeout(150); const g = await grab(); g.words.forEach(w => extra.add(w)); }
  out.mywork.words = [...new Set([...out.mywork.words, ...extra])];
  await browser.close();
  return { out, errors };
}
(async () => {
  const users = await q(`SELECT user_id,name,initials,role,active,can_room_qc,can_final_qc,can_stage_ship,can_triage_ready_queue,color_index,view_only FROM users`);
  const raw = await q(`SELECT * FROM service_requests WHERE voided IS NOT TRUE ORDER BY checked_in_at DESC LIMIT 500`);
  const bill = await q(`SELECT request_id,tracking_number,sent_out_at,confirmed_shipped_at,billing_status FROM billing_entries`);
  const a = await collect(OLD, users, raw, bill), a2 = await collect(OLD, users, raw, bill), b1 = await collect(NEW, users, raw, bill), b2 = await collect(NEW, users, raw, bill);
  // words that load late are not stable: only count words the old app showed on BOTH of its runs
  const stable = (v, pick) => { const s2 = new Set(pick(a2, v)); return pick(a, v).filter(w => s2.has(w)); };
  let missingTotal = 0;
  for (const v of [...VIEWS, 'sidebar', 'topbar']) {
    const get = (r) => v === 'sidebar' ? r.out.live.side : v === 'topbar' ? r.out.live.top : r.out[v].words;
    const before = stable(v, (r) => get(r)), after = new Set([...get(b1), ...get(b2)]);
    const missing = before.filter(w => !after.has(w));
    missingTotal += missing.length;
    console.log((missing.length ? 'LOST  ' : 'kept  ') + v.padEnd(13) + before.length + ' words' + (missing.length ? '  MISSING: ' + missing.slice(0, 40).join(' ') + (missing.length > 40 ? ' (+' + (missing.length - 40) + ')' : '') : ''));
  }
  console.log('page errors old/new:', a.errors.length, b1.errors.length, b1.errors.slice(0, 2).join(' | '));
  console.log(missingTotal === 0 ? '\nNOTHING WAS LOST' : '\n' + missingTotal + ' WORD(S) LOST');
  process.exit(missingTotal === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

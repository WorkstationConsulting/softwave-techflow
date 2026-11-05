// 2026-11-05: the one-click "Today's export" button. Rules asserted: it sets Final QC Pass + Ready only + today's New York date, and the downloaded file name carries the setting.
// Runs on the real page with the server stubbed (nothing is written). Optional argv[2] = page to test (e.g. the patched production file).
const path = require('path');
const env = require('../lib/env');
const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../../apps/techflow/src/index.html');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const b = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await b.newPage({ viewport: { width: 1400, height: 1000 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto('file:///' + file.split(path.sep).join('/'), { waitUntil: 'load' }); await pg.waitForTimeout(1200);
  const r = await pg.evaluate(async () => {
    window.toast = () => {}; window.recordAuditExport = () => {}; window.designUpdateExportColumns = async () => ({ headers: [], values: [] });
    const names = []; const origCreate = document.createElement.bind(document);
    document.createElement = (t) => { const el = origCreate(t); if (t === 'a') el.click = () => names.push(el.download); return el; };
    const today = nyDateFromTs(new Date().toISOString());
    const row = { billing_status: 'READY', billed_date: today, date: today, work_completed_at: null };
    window.getAccountingRows = () => [Object.assign({}, row)];
    let asked = 0, answer = 'confirm'; window.prompt = () => { asked++; return answer; };
    const out = {}; out.hasButton = !!document.querySelector('button[onclick="exportTodayDraft()"]');
    // start from the opposite settings to prove the button sets them itself
    document.getElementById('acctExportDateBasis').value = 'completed'; document.getElementById('acctExportStatusFilter').value = '';
    await exportTodayDraft();
    out.basis = document.getElementById('acctExportDateBasis').value; out.status = document.getElementById('acctExportStatusFilter').value;
    out.from = document.getElementById('acctExportFrom').value; out.to = document.getElementById('acctExportTo').value; out.today = today; out.names = names.slice();
    // the ordinary button keeps working and names the other setting
    names.length = 0; document.getElementById('acctExportDateBasis').value = 'completed'; document.getElementById('acctExportStatusFilter').value = ''; await exportAccountingSheet(); out.plain = names.slice();
    // 5 pm banner: wanted only when switched on, a weekday, 5 pm New York or later, not view-only, and not already downloaded/dismissed today
    const RealDate = Date; const at = (iso) => { window.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [iso])); } static now() { return new RealDate(iso).getTime(); } }; };
    APP.session = { user_id: 'x', name: 'Test', role: 'admin', view_only: false };
    const wanted = (iso) => { at(iso); const v = exportBannerWanted(); window.Date = RealDate; return v; };
    localStorage.removeItem('tf_export_banner_on'); localStorage.removeItem('tf_export_banner_done');
    out.off = wanted('2026-11-04T22:05:00Z');
    localStorage.setItem('tf_export_banner_on', '1');
    out.wedAfter5 = wanted('2026-11-04T22:05:00Z'); out.wedBefore5 = wanted('2026-11-04T21:55:00Z'); out.sat = wanted('2026-11-07T22:05:00Z'); out.sun = wanted('2026-11-08T22:05:00Z');
    out.fri = wanted('2026-11-06T22:30:00Z');
    APP.session.view_only = true; out.viewOnly = wanted('2026-11-04T22:05:00Z'); APP.session.view_only = false;
    at('2026-11-04T22:05:00Z'); exportBannerTick(); out.shown = !!document.getElementById('exportBanner');
    await exportBannerDownload(); window.Date = RealDate; out.afterDownload = !!document.getElementById('exportBanner');
    at('2026-11-04T22:30:00Z'); out.sameDayAgain = exportBannerWanted(); window.Date = RealDate;
    out.nextDay = wanted('2026-11-05T22:05:00Z');
    // before 5 pm the export must be confirmed by typing the word; after 5 pm it just downloads
    const tryAt = async (iso, ans) => { names.length = 0; asked = 0; answer = ans; at(iso); await exportTodayDraft(); window.Date = RealDate; return { files: names.length, asked }; };
    out.before_wrong = await tryAt('2026-11-04T20:00:00Z', 'yes'); out.before_cancel = await tryAt('2026-11-04T20:00:00Z', null);
    out.before_ok = await tryAt('2026-11-04T20:00:00Z', ' Confirm '); out.after = await tryAt('2026-11-04T22:30:00Z', 'x'); out.sat_before = await tryAt('2026-11-07T22:30:00Z', 'x');
    const colour = (iso) => { at(iso); exportBannerTick(); window.Date = RealDate; return document.getElementById('todayExportBtn').style.background; };
    out.greenAfter = colour('2026-11-04T22:30:00Z'); out.greyBefore = colour('2026-11-04T20:00:00Z'); out.greySat = colour('2026-11-07T22:30:00Z');
    return out;
  });
  await b.close();
  ok(r.hasButton, 'the Today\'s export button is on the page');
  ok(r.names.length === 1 && /_by-QC-pass_ready-only\.csv$/.test(r.names[0]) && r.names[0].includes(r.today), 'the file name carries the setting: ' + r.names[0]);
  ok(r.plain.length === 1 && /_by-work-completed\.csv$/.test(r.plain[0]), 'the ordinary export names a Work Completed file as such: ' + r.plain[0]);
  ok(r.off === false, 'banner stays off on a computer where it was not switched on');
  ok(r.wedAfter5 === true && r.fri === true, 'on a weekday after 5 pm New York time the banner is wanted (Wed 5:05 pm, Fri 5:30 pm)');
  ok(r.wedBefore5 === false && r.sat === false && r.sun === false, 'not before 5 pm, not on Saturday or Sunday');
  ok(r.viewOnly === false, 'a view-only account never gets it');
  ok(r.shown === true && r.afterDownload === false && r.sameDayAgain === false && r.nextDay === true, 'the banner appears, goes away after Download, stays away the rest of that day, and returns the next workday: ' + JSON.stringify([r.shown, r.afterDownload, r.sameDayAgain, r.nextDay]));
  ok(r.before_wrong.files === 0 && r.before_cancel.files === 0 && r.before_wrong.asked === 1, 'before 5 pm: a wrong word or Cancel downloads nothing: ' + JSON.stringify([r.before_wrong, r.before_cancel]));
  ok(r.before_ok.files === 1 && r.before_ok.asked === 1, 'before 5 pm: typing confirm (any case) downloads: ' + JSON.stringify(r.before_ok));
  ok(r.after.files === 1 && r.after.asked === 0, 'after 5 pm on a weekday: no question, it downloads: ' + JSON.stringify(r.after));
  ok(r.sat_before.files === 0 && r.sat_before.asked === 1, 'on a weekend it still asks for confirm: ' + JSON.stringify(r.sat_before));
  ok(r.greenAfter !== '' && r.greyBefore === '' && r.greySat === '', 'the button is green only after 5 pm on a weekday: ' + JSON.stringify([r.greenAfter, r.greyBefore, r.greySat]));
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

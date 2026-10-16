// Isaac 2026-09-29: "a new section card... show all confirmed right above
// [Awaiting Confirmation]... the date verified essentially, in its own card,
// like we section out the final QC by date."
// Runs the REAL grouping helper and the REAL render against shaped rows.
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
global.APP = { data: { service: [] } };
eval(['isoNextDay', 'isoIsWeekend', 'isoNextWorkDay', 'nyDateFromTs', 'shopDayFromTs',
      'currentShopDay', 'prettyShopDay', 'escapeHtml', 'finalQcGroupedHtml',
      'shipSerialHtml', 'renderScanShipConfirmed'].map(grab).join('\n'));

const els = {};
global.document = { getElementById: (id) => els[id] || null };
const reset = () => { els.scanShipConfirmedList = { innerHTML: '' }; els.scanShipConfirmedCount = { textContent: '' }; };

const row = (o) => Object.assign({
  app_sn: 'OP155S007966', clinic: 'Dumayne Chiropractic', tracking: '1Z1V30A30138369490',
  confirmed_shipped_at: '', confirmed_shipped_by: 'Ghamal',
}, o);

console.log('[1] it groups by the day a shipment was VERIFIED');
reset();
const today = currentShopDay();
APP.data.service = [
  row({ confirmed_shipped_at: new Date().toISOString() }),
  row({ app_sn: 'OP155002298', confirmed_shipped_at: '2026-09-24T15:00:00Z' }),
  row({ app_sn: 'OP155001177', confirmed_shipped_at: '2026-09-24T16:00:00Z' }),
];
renderScanShipConfirmed();
const html = els.scanShipConfirmedList.innerHTML;
ok('it renders day sections, same markup as Final QC', (html.match(/fqc-day-hd/g) || []).length === 2, (html.match(/fqc-day-hd/g) || []).length + ' sections');
ok('today is labelled Today', /Today ·/.test(html));
ok('every confirmed unit appears', ['OP155S007966', 'OP155002298', 'OP155001177'].every(s => html.includes(s)));
ok('the tracking number is shown', html.includes('1Z1V30A30138369490'));
ok('who verified it is shown', html.includes('Ghamal'));
ok('the count shows today separately', /1 today/.test(els.scanShipConfirmedCount.textContent), els.scanShipConfirmedCount.textContent);

console.log('\n[2] newest first');
// Compare the ROWS, not the date text -- the header wording is locale
// dependent (this machine renders "Thu, 24 Sept", not "Sep 24").
const iNewest = html.indexOf('OP155S007966');   // confirmed just now
const iOlder = html.indexOf('OP155002298');     // confirmed on the 24th
ok('today is above the older day', iNewest >= 0 && iOlder >= 0 && iNewest < iOlder, iNewest + ' vs ' + iOlder);
ok('the newest day section is the first one', html.indexOf('Today') < iOlder);

console.log('\n[3] it only shows confirmed units');
reset();
APP.data.service = [
  row({ confirmed_shipped_at: '' }),
  row({ app_sn: 'CONFIRMED1', confirmed_shipped_at: '2026-09-29T10:00:00Z' }),
];
renderScanShipConfirmed();
ok('unconfirmed units are excluded', !els.scanShipConfirmedList.innerHTML.includes('OP155S007966'));
ok('confirmed units are included', els.scanShipConfirmedList.innerHTML.includes('CONFIRMED1'));

console.log('\n[4] empty and odd data');
reset(); APP.data.service = [];
renderScanShipConfirmed();
ok('an empty list says so', els.scanShipConfirmedList.innerHTML.includes('Nothing confirmed yet'));
reset();
APP.data.service = [row({ app_sn: '', clinic: '', tracking: '', confirmed_shipped_by: '', confirmed_shipped_at: '2026-09-29T10:00:00Z' })];
renderScanShipConfirmed();
ok('missing fields fall back rather than crash',
  els.scanShipConfirmedList.innerHTML.includes('No serial') && els.scanShipConfirmedList.innerHTML.includes('no tracking #'));

console.log('\n[5] a long history cannot bog the screen down');
reset();
APP.data.service = Array.from({ length: 600 }, (_, i) => row({ app_sn: 'SN' + i, confirmed_shipped_at: '2026-09-' + String(10 + (i % 15)).padStart(2, '0') + 'T10:00:00Z' }));
renderScanShipConfirmed();
ok('it caps at the most recent 200', /200 shown/.test(els.scanShipConfirmedCount.textContent), els.scanShipConfirmedCount.textContent);

console.log('\n[6] the Final QC queue still works the way it did');
ok('the helper defaults to work_completed_at when no date fn is passed',
  src.includes('const stamp = dayOf ? dayOf(r) : r.work_completed_at;'));
const rows = [{ work_completed_at: '2026-09-29T10:00:00Z' }, { work_completed_at: '2026-09-24T10:00:00Z' }];
ok('called the old way it still groups by work completed',
  (finalQcGroupedHtml(rows, () => '<i></i>').match(/fqc-day-hd/g) || []).length === 2);

console.log('\n[7] wired into the screen');
ok('the card is above Awaiting Confirmation',
  src.indexOf('Confirmed Shipments') < src.indexOf('Awaiting Confirmation'));
ok('it refreshes whenever the queue does', src.includes('renderScanShipConfirmed();\r\n  const queue'));

console.log(bad === 0 ? '\nALL CHECKS PASSED' : '\n' + bad + ' CHECK(S) FAILED');
process.exit(bad === 0 ? 0 : 1);

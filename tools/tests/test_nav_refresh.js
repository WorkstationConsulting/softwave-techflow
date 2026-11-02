// Menu clicks (2026-11-02 speed fix): runs the REAL refreshServiceDataForNav / refreshOperationalData against a stub that counts full downloads.
// Rules: the first click downloads; while live updates are connected, later clicks inside 5 minutes do not; as soon as live updates are NOT connected, or the data is older than 5 minutes,
// or the last download failed, a click downloads again; two quick clicks share one download; the other per-screen loads are untouched.
const fs = require('fs');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0; const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
const grab = (n) => { const m = new RegExp('(?:async )?function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src); if (!m) throw new Error('could not find ' + n); return m[0]; };
let downloads = 0, failNext = false, now = 1000000, extra = 0;
const realNow = Date.now; Date.now = () => now;
global.APP = { deviceAuthed: true };
global.refreshServiceData = async () => { downloads++; await new Promise(r => setTimeout(r, 5)); if (failNext) scope.fail(); };
['refreshPriorityAlerts', 'refreshAnnouncementsData', 'refreshCustomersData', 'refreshApplicatorsData', 'refreshKnownAppSns', 'refreshPriorityAlertsHistory'].forEach(n => { global[n] = async () => { extra++; }; });
global.renderActiveJobsAnnouncements = () => {};
const decl = /var serviceRealtimeOk[^\n]*\n/.exec(src)[0], limit = /const NAV_REFRESH_FRESH_MS = \d+;/.exec(src)[0];
const scope = eval('(function(){ ' + decl + limit + '\n' + grab('refreshServiceDataForNav') + '\n' + grab('refreshOperationalData') + '\nreturn { refreshOperationalData, fail(){ serviceRefreshFailedAt = Date.now(); }, set ok(v){ serviceRealtimeOk = v; }, get fresh(){ return serviceFreshAt; } }; })()');
(async () => {
  scope.ok = true;
  await scope.refreshOperationalData('live');
  ok('first click downloads', downloads === 1);
  now += 60000; await scope.refreshOperationalData('mywork'); await scope.refreshOperationalData('billing');
  ok('later clicks inside 5 minutes, live updates connected: no download', downloads === 1, downloads + ' downloads');
  ok('...but the small per-screen loads still run (alerts, announcements, serial index)', extra >= 3 * 2);
  now += 301000; await scope.refreshOperationalData('live');
  ok('older than 5 minutes: downloads again', downloads === 2);
  scope.ok = false; await scope.refreshOperationalData('live');
  ok('live updates not connected: every click downloads', downloads === 3);
  scope.ok = true; await scope.refreshOperationalData('live');
  ok('...and the download made while disconnected still counts as fresh once reconnected', downloads === 3);
  now += 301000; failNext = true; await scope.refreshOperationalData('live'); failNext = false;
  const d = downloads; await scope.refreshOperationalData('live');
  ok('a failed download is not treated as fresh: the next click tries again', downloads === d + 1, d + ' -> ' + downloads);
  now += 301000; const before = downloads;
  await Promise.all([scope.refreshOperationalData('live'), scope.refreshOperationalData('mywork'), scope.refreshOperationalData('admin')]);
  ok('three quick clicks share one download', downloads === before + 1, (downloads - before) + ' downloads');
  APP.deviceAuthed = false; const b2 = downloads; await scope.refreshOperationalData('live');
  ok('not signed in: nothing is downloaded', downloads === b2);
  Date.now = realNow;
  console.log(bad ? '\n' + bad + ' FAILED' : '\nALL PASSED'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });

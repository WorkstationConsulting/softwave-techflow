// The My Work bell (Isaac 2026-11-02): runs the REAL renderMoveFeed on real events from the last 14 days.
// Rules: by default a person sees only the moves that came from them (never other techs' units); an admin can switch to everyone's and back; the red count never changes with the switch.
const fs = require('fs');
const env = require('../lib/env');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');
let bad = 0;
const ok = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '   ' + x : '')); if (!c) bad++; };
const grab1 = (n) => { const m = new RegExp('function ' + n + '\\([^\\n]*').exec(src); if (!m) throw new Error('could not find ' + n); return m[0]; }; // single-line functions
const grab = (n) => { const m = new RegExp('(?:async )?function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src); if (!m) throw new Error('could not find ' + n); return m[0]; };
async function q(sql) {
  const r = await fetch('https://api.supabase.com/v1/projects/' + env.supabaseRef + '/database/query', { method: 'POST', headers: { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }) });
  return JSON.parse(await r.text());
}
(async () => {
  const actions = eval(/const MOVE_FEED_ACTIONS = (\[[^\]]*\]);/.exec(src)[1]);
  const feed = await q('select created_at, actor, action, detail, request_id, app_sn from audit_log where action in (' + actions.map(a => "'" + a.replace(/'/g, "''") + "'").join(',') + ") and created_at > now() - interval '14 days' order by created_at desc limit 60");
  const users = await q('select user_id, name, role from users');
  const involves = (u, e) => e.actor !== u.user_id && String(e.detail || '').indexOf('from ' + u.name + ' ') >= 0;
  // a person some recent move actually came from (so the filter has something to keep), else anyone
  const named = users.find(u => feed.some(e => involves(u, e))) || users[0];
  const els = {};
  const el = (id) => (els[id] = els[id] || { innerHTML: '', textContent: '', style: {}, insertAdjacentHTML(pos, h) { this.innerHTML = h + this.innerHTML; } });
  global.document = { getElementById: el };
  global.localStorage = { getItem: () => '', setItem: () => {} };
  global.escapeHtml = (s) => String(s == null ? '' : s);
  global.techIdToName = (id) => (users.find(u => u.user_id === id) || {}).name || '';
  global.APP = { session: { user_id: named.user_id, name: named.name, role: 'tech' }, data: { movementFeed: feed } };
  el('moveFeedList'); el('moveFeedBadge'); el('moveFeedBellBadge');
  const scope = eval('(function(){ let moveFeedShowAll=false;\n' + ['moveFeedSeenKey', 'moveFeedSeen', 'moveFeedInvolvesMe', 'toggleMoveFeedAll'].map(grab1).join('\n') + '\n' + grab('renderMoveFeed') + '\nreturn { renderMoveFeed, toggleMoveFeedAll }; })()');
  const shown = () => (els.moveFeedList.innerHTML.match(/ ET<\/span>/g) || []).length;
  const mine = feed.filter(e => involves(named, e));

  scope.renderMoveFeed();
  ok('a tech sees exactly the moves that came from them (' + mine.length + ' of ' + feed.length + ' recent events, as ' + named.name + ')', shown() === Math.min(mine.length, 25));
  ok('no admin switch is offered to a tech', !/Show everyone/.test(els.moveFeedList.innerHTML));
  if (!mine.length) ok('with nothing involving them the list says so plainly', /Nothing has moved from you/.test(els.moveFeedList.innerHTML));
  const redMine = els.moveFeedBellBadge.textContent;

  APP.session.role = 'admin'; scope.renderMoveFeed();
  ok('an admin is offered the switch and starts on "mine"', /Show everyone/.test(els.moveFeedList.innerHTML) && shown() === Math.min(mine.length, 25));
  scope.toggleMoveFeedAll();
  ok('switching to everyone shows every recent move (up to 25)', shown() === Math.min(feed.length, 25), shown() + ' shown');
  ok('the red count is the same on "everyone"', els.moveFeedBellBadge.textContent === redMine, redMine + ' vs ' + els.moveFeedBellBadge.textContent);
  scope.toggleMoveFeedAll();
  ok('and back to mine again', shown() === Math.min(mine.length, 25) && /Show everyone/.test(els.moveFeedList.innerHTML));

  console.log(bad ? '\n' + bad + ' FAILED' : '\nALL PASSED');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });

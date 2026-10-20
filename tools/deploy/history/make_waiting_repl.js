// Production patch "Waiting on Replacements" 2026-10-19: live bytes + ONLY the replacements/notification/ready-queue work from the full build.
// Statements swapped: ICONS, buildNav, renderReadyQueueBody, renderWaitingReplacement. Statements added: the search, pick-up, move-to-ready-queue and notification-feed code.
// Markup/CSS: diff parts 3..8 of (live vs full build, main script removed). Parts 1 and 2 are the held-back compact Client History view and are NOT applied.
// Every swap must match exactly once or the script stops.
const fs = require('fs'), crypto = require('crypto');
const { locateMainScript, topLevelStatements } = require('./build_generic');
const { diffLines } = require('diff');
const live = fs.readFileSync(__dirname + '/live_base.html', 'utf8'), full = fs.readFileSync(__dirname + '/full_build_assembled.html', 'utf8');
const nm = (t) => { const m = /^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t); return m ? (m[1] || m[2]) : null; };
const loc = (h) => locateMainScript(h);
const Ll = loc(live), Fl = loc(full);
const Lscript = live.slice(Ll.start, Ll.end), Fscript = full.slice(Fl.start, Fl.end);
const Lst = topLevelStatements(Lscript), Fst = topLevelStatements(Fscript);
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
const SWAP = ['ICONS', 'buildNav', 'renderReadyQueueBody', 'renderWaitingReplacement'];
const ADD_NAMED = ['waitSearchQ', 'setWaitSearch', 'waitSearchMatch', 'renderOtherWaitingReplacements', 'canMoveWaitingToReadyQueue', 'moveWaitingToReadyQueue', 'MOVE_FEED_ACTIONS', 'moveFeedSeenKey', 'moveFeedSeen', 'markMoveFeedSeen', 'moveFeedInvolvesMe', 'moveFeedLoadedAt', 'loadMovementFeed', 'moveFeedToasted', 'moveFeedFirstDone', 'renderMoveFeed', 'toggleNotifPanel', 'pickUpWaitingReplacement'];
const ADD_UNNAMED = [/^setInterval\(\(\)=>\{try\{if\(APP\.session&&APP\.session\.user_id\)loadMovementFeed\(true\)/, /^document\.addEventListener\("click",e=>\{const p=document\.getElementById\("notifPanel"\)/];
let script = Lscript;
const once = (o, w, label) => { if (script.split(o).length !== 2) stop(label + ' not found exactly once in live'); script = script.replace(o, () => w); };
for (const n of SWAP) { const o = Lst.filter(s => nm(s.text) === n), w = Fst.filter(s => nm(s.text) === n); if (o.length !== 1 || w.length !== 1) stop('swap ' + n); once(o[0].text, w[0].text, 'swap ' + n); }
const added = [];
for (const s of Fst) {
  const n = nm(s.text);
  if ((n && ADD_NAMED.includes(n)) || ADD_UNNAMED.some(r => r.test(s.text))) {
    if (n && Lst.some(x => nm(x.text) === n)) stop(n + ' already in live');
    added.push(s.text);
  }
}
if (added.length !== ADD_NAMED.length + ADD_UNNAMED.length) stop('expected ' + (ADD_NAMED.length + ADD_UNNAMED.length) + ' added statements, found ' + added.length);
const anchorNew = Fst.find(s => nm(s.text) === 'renderWaitingReplacement').text;
once(anchorNew, added.join('') + anchorNew, 'insert before renderWaitingReplacement');
// markup + CSS
const stripped = (h, l) => h.slice(0, l.start) + '<<MAIN>>' + h.slice(l.end);
const parts = diffLines(stripped(live, Ll), stripped(full, Fl));
let idx = 0, mk = '';
const SKIP_ADD = new Set([1, 2]);           // compact Client History view: held back
for (const p of parts) {
  if (!p.added && !p.removed) { mk += p.value; continue; }
  idx++;
  if (p.removed) continue;                    // removals (old Active Jobs label, old Waiting section) are part of the change
  if (SKIP_ADD.has(idx)) continue;
  mk += p.value;
}
if (idx !== 8) stop('expected 8 markup parts, found ' + idx);
if (mk.split('<<MAIN>>').length !== 2) stop('main marker');
const out = mk.replace('<<MAIN>>', () => script);
fs.writeFileSync(__dirname + '/patched.html', out);
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
console.log('live sha   :', sha(live));
console.log('patched sha:', sha(out), '| size change:', out.length - live.length, 'chars | added statements:', added.length);

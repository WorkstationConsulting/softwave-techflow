// Production patch 2026-11-10e: the "Got it" button works on a view-only screen (the main TV). Exact-once edits on the live bytes. Output: patched.html
// A view-only screen cannot write, so its "Got it" is remembered on that screen only (localStorage) and nothing is recorded in the database.
const fs = require('fs'), path = require('path'), crypto = require('crypto'); const D = __dirname;
const stop = (m) => { console.log('STOP: ' + m); process.exit(1); };
let html = fs.readFileSync(path.join(D, 'live_now.html'), 'utf8'); const N = '\r\n';
const edit = (a, b, label) => { const c = html.split(a).length - 1; if (c !== 1) stop(label + ' matched ' + c); html = html.replace(a, () => b); };
edit('.view-only-mode .page button:not(#sbToggleBtn):not(#themeToggleBtn),' + N, '.view-only-mode .page button:not(#sbToggleBtn):not(#themeToggleBtn):not(.ann-ack-btn),' + N, 'page button rule');
edit('.view-only-mode .modal-bg button:not(.close-btn),' + N, '.view-only-mode .modal-bg button:not(.close-btn):not(.ann-ack-btn),' + N, 'modal button rule');
const HELP = 'function viewOnlyAckList(){try{return JSON.parse(localStorage.getItem("tf_vo_acks")||"[]")}catch(e){return[]}}function viewOnlyAcked(id){return!!(APP.session&&APP.session.view_only)&&viewOnlyAckList().includes(id)}function viewOnlyAckAdd(id){try{const l=viewOnlyAckList();if(!l.includes(id)){l.push(id);localStorage.setItem("tf_vo_acks",JSON.stringify(l.slice(-200)))}}catch(e){}}';
edit('async function ackAnnouncement(id){await api("ack_announcement",{ann_id:id});', HELP + 'async function ackAnnouncement(id){if(APP.session&&APP.session.view_only){viewOnlyAckAdd(id);renderAnnouncements();renderActiveJobsAnnouncements();return}await api("ack_announcement",{ann_id:id});', 'ackAnnouncement');
edit('return!(a.acks||[]).includes(me)}).sort(', 'return!(a.acks||[]).includes(me)&&!viewOnlyAcked(a.ann_id)}).sort(', 'pop-up filter');
edit('const acked=(a.acks||[]).includes(me);', 'const acked=(a.acks||[]).includes(me)||viewOnlyAcked(a.ann_id);', 'feed acked flag');
fs.writeFileSync(path.join(D, 'patched.html'), html); console.log('5 edits, each matched exactly once'); console.log('patched', crypto.createHash('sha256').update(html).digest('hex'));

// Production = the live bytes plus the Live Room range change ONLY (pie follows Day/Week/Month, title, Received/Completed tiles). Every replacement must match exactly once. Writes patched.html.
const fs = require('fs'), crypto = require('crypto');
let s = fs.readFileSync(__dirname + '/live_now.html', 'utf8');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const liveSha = sha(s), liveLen = s.length;
function rep(a, b) { const n = s.split(a).length - 1; if (n !== 1) { console.log('STOP: ' + n + ' matches for: ' + a.slice(0, 90)); process.exit(1); } s = s.replace(a, () => b); }
// A. title gets an id (HTML)
rep(`<div class="mini-chart-title">Work Type Distribution · This Week</div>`, `<div class="mini-chart-title" id="chartWorkTypesTitle">Work Type Distribution · Today</div>`);
// B. range titles + the counting helper
rep(`const LIVE_RANGE_LABEL={day:"today",week:"this week",month:"this month"};`, `const LIVE_RANGE_LABEL={day:"today",week:"this week",month:"this month"};const LIVE_RANGE_TITLE={day:"Today",week:"This Week",month:"This Month"};`);
rep(`function setPt(btn){`, `function liveWorkTypeCounts(rows,range){const start=liveRangeStart(range),counts={};(rows||[]).forEach(r=>{if(!r||!r.work_done||r.voided||r.status==="Voided")return;const stamp=r.work_completed_at||r.sent_to_mts_at;if(!stamp)return;if(nyDateFromTs(stamp)<start)return;counts[r.work_done]=(counts[r.work_done]||0)+1});return counts}function setPt(btn){`);
// C. the pie reads the range
rep(`const counts={};D.service.forEach(r=>{if(r.work_done)counts[r.work_done]=(counts[r.work_done]||0)+1});const entries=Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,6);`,
    `const counts=liveWorkTypeCounts(D.service,liveRange);let entries=Object.entries(counts).sort((a,b)=>b[1]-a[1]);if(entries.length>6){const rest=entries.slice(5).reduce((a,[,c])=>a+c,0);entries=entries.slice(0,5).concat([["Other",rest]])}const wtTitle=document.getElementById("chartWorkTypesTitle");if(wtTitle)wtTitle.textContent="Work Type Distribution \\u00b7 "+LIVE_RANGE_TITLE[liveRange];const wtEmpty=entries.length===0;if(wtEmpty)entries=[["No work recorded",1]];`);
rep(`datasets:[{data:data,backgroundColor:colors,borderWidth:0,hoverOffset:4}]`, `datasets:[{data:data,backgroundColor:wtEmpty?[colors[5]]:colors,borderWidth:0,hoverOffset:wtEmpty?0:4}]`);
rep("tooltip:{callbacks:{label:ctx=>` ${ctx.label}: ${ctx.raw}`}}", "tooltip:{callbacks:{label:ctx=>wtEmpty?\" Nothing recorded in this period\":` ${ctx.label}: ${ctx.raw}`}}");
// D. Received and Completed follow the filter
rep(`const receivedToday=APP.data.service.filter(r=>nyDateFromTs(r.checked_in_at)===todayStr&&r.checked_in_by===taylorId).length;`,
    `const rangeStartDay=liveRangeStart(liveRange);const receivedToday=APP.data.service.filter(r=>historyIsLive(r)&&r.checked_in_at&&nyDateFromTs(r.checked_in_at)>=rangeStartDay&&r.checked_in_by===taylorId).length;const completedInRange=completedRows.filter(r=>historyIsLive(r)&&nyDateFromTs(r.work_completed_at)>=rangeStartDay).length;`);
rep(`miniKpi("mini-success",receivedToday,"Received Today","units Taylor checked in today")+miniKpi("mini-success",completedToday.length,"Completed Today","work finished today")+`,
    `miniKpi("mini-success",receivedToday,"Received "+LIVE_RANGE_TITLE[liveRange],"units Taylor checked in "+LIVE_RANGE_LABEL[liveRange])+miniKpi("mini-success",completedInRange,"Completed "+LIVE_RANGE_TITLE[liveRange],"work finished "+LIVE_RANGE_LABEL[liveRange])+`);
fs.copyFileSync(__dirname + '/patched.html', __dirname + '/patched_prev_20261013a.html');
fs.writeFileSync(__dirname + '/patched.html', s);
console.log('live sha   :', liveSha);
console.log('patched sha:', sha(s), '| size change:', s.length - liveLen, 'chars');

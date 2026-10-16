const path=require('path');
const { chromium } = require('../../lib/env').playwright;
const EXE = require('../../lib/env').chromiumExe;
let fails=0;const ok=(c,m)=>{console.log((c?'PASS  ':'FAIL  ')+m);if(!c)fails++};
(async()=>{
const b=await chromium.launch({executablePath:EXE});const pg=await b.newPage();const errs=[];pg.on('pageerror',e=>errs.push(e.message));
await pg.goto('file:///'+path.resolve(__dirname,'../../../apps/techflow/src/index.html').split(path.sep).join('/'));await pg.waitForTimeout(2000);
const r=await pg.evaluate(async()=>{
  const out={};
  out.pick=statusBadge('Shipped',{priority:'Pickup'});out.ship=statusBadge('Shipped',{priority:'2-Day'});out.plain=statusBadge('Shipped');
  const calls=[];
  const rows=[{log_id:1,created_at:'2026-10-01T17:50:45Z',category:'work',action:'Job claimed',detail:'',request_id:'SW-2960',app_sn:null,actor:null},
              {log_id:2,created_at:'2026-10-01T23:05:00Z',category:'work',action:'Work saved',detail:'',request_id:'SW-9999',app_sn:'OP155S000001',actor:null}];
  sb.from=(t)=>{const st={t,or:null};const o={select(){return o},order(){return o},eq(){return o},gte(){return o},lt(){return o},in(){return o},ilike(){return o},limit(){return o},or(x){st.or=x;calls.push(x);return o},range(){return o},
    then(res,rej){let d=[];if(t==='audit_log')d=rows;else if(t==='service_requests')d=[{request_id:'SW-2960',app_sn:'OP155S008495'}];return Promise.resolve({data:d,error:null,count:d.length}).then(res,rej)}};return o};
  APP.data.service=[];document.getElementById('auditSearch').value='OP155S008495';
  await renderAuditLog();
  out.html=document.getElementById('auditLogBody').textContent;out.calls=calls;return out;});
ok(/PICKED UP/.test(r.pick),'pickup shows PICKED UP');ok(/SHIPPED/.test(r.ship)&&/SHIPPED/.test(r.plain),'normal shipped still SHIPPED');
ok(/OP155S008495/.test(r.html),'entry saved without a serial now shows OP155S008495');
ok(/(AM|PM)/.test(r.html)&&!/ 1[3-9]:|\b2[0-3]:\d\d:\d\d/.test(r.html),'audit time is 12-hour: '+(/\d\d\/\d\d\/\d{4} [^A-Z]*(AM|PM)/.exec(r.html)||[])[0]);
ok(r.calls.some(c=>/request_id\.in\.\(SW-2960\)/.test(c)),'serial search also finds jobs carrying the serial: '+r.calls[0].slice(-60));
ok(errs.length===0,'no page errors '+errs.join('|'));
await b.close();console.log(fails?fails+' FAILED':'ALL PASS');process.exit(fails?1:0)})();

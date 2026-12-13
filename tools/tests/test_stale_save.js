// Rule: a form drawn before someone else moved a job must not move it back. Runs the real api('update_status') on real rows
// with every database write stubbed, so nothing is written.
const env=require('../lib/env');const path=require('path');
const q=async(sql)=>JSON.parse(await(await fetch('https://api.supabase.com/v1/projects/'+env.supabaseRef+'/database/query',{method:'POST',headers:{Authorization:'Bearer '+env.supabaseToken,'Content-Type':'application/json'},body:JSON.stringify({query:sql})})).text());
(async()=>{
const file=path.resolve(process.argv[2]||path.join(__dirname,'../../apps/techflow/src/index.html'));
const jobs=await q('select * from service_requests');
const br=await env.playwright.chromium.launch({executablePath:env.chromiumExe});const pg=await br.newPage();
await pg.goto(require('url').pathToFileURL(file).href,{waitUntil:'load'});await pg.waitForTimeout(1200);
const r=await pg.evaluate(async({jobs})=>{
const out={fails:[]};const bad=(m)=>out.fails.push(m);
// 1. Every real status survives the trip screen label -> database value, so no honest save is refused.
jobs.forEach(j=>{const label=mapServiceRow(j,{}).status;if(label!=='Voided'&&(STATUS_TO_DB[label]||label)!==j.status)bad('status '+j.status+' reads back as '+(STATUS_TO_DB[label]||label));});
out.rows=jobs.length;
// 2. The real save, with a stand-in database.
let db={status:'in_progress'},writes=[],toasts=[],raceTo=null;
window.toast=(m)=>toasts.push(m);window.refreshServiceData=async()=>{};window.ledgerMirror=()=>{};
const chain=(table)=>{const c={f:{},patch:null,
 select(){return c},eq(k,v){c.f[k]=v;return c},is(){return c},in(){return c},order(){return c},limit(){return c},
 update(p){c.patch=p;return c},insert(){return c},upsert(){return c},delete(){return c},
 maybeSingle(){return Promise.resolve({data:{status:db.status},error:null})},single(){return c.maybeSingle()},
 then(res,rej){let data=[];if(table==='service_requests'&&c.patch){if(raceTo){db.status=raceTo;raceTo=null}
   if(!c.f.status||c.f.status===db.status){writes.push(c.patch);Object.assign(db,c.patch);data=[Object.assign({request_id:'SW-TEST',checked_in_at:new Date().toISOString(),app_sn:'TESTSN'},db)]}}
  return Promise.resolve({data,error:null}).then(res,rej)}};return c};
sb.from=chain;sb.rpc=async()=>({data:null,error:null});
APP.session={user_id:'00000000-0000-0000-0000-000000000000',name:'Test',role:'admin'};
const row=(status)=>{APP.data.service=[{request_id:'SW-TEST',app_sn:'TESTSN',status,clinic:'Test Clinic'}]};
const save=async(shown,cache,dbNow,race)=>{const S=typeof SHOWN_STATUS==='undefined'?{}:SHOWN_STATUS;Object.keys(S).forEach(k=>delete S[k]);writes=[];toasts=[];db={status:dbNow};raceTo=race||null;row(cache);if(shown)S['SW-TEST']=shown;
 const res=await api('update_status',{request_id:'SW-TEST',tech_notes:'x',status:'To MTS'});return{res,writes:writes.length,toasts:toasts.join('|'),end:db.status}};
let x=await save('In Progress','In Progress','in_progress');if(!x.res||x.writes!==1||x.end!=='to_mts')bad('a normal save did not go through '+JSON.stringify(x));
x=await save('In Progress','Shipped','shipped');if(x.res||x.writes||x.end!=='shipped')bad('form drawn In Progress overwrote a Shipped job (live cache had already updated) '+JSON.stringify(x));
x=await save(null,'In Progress','pending_final_qc');if(x.res||x.writes||x.end!=='pending_final_qc')bad('a button on an out-of-date list overwrote a newer status '+JSON.stringify(x));
x=await save('In Progress','In Progress','in_progress','shipped');if(x.res||x.writes||x.end!=='shipped')bad('a change made between the check and the write was overwritten '+JSON.stringify(x));
if(!/Not saved/.test(x.toasts))bad('the person was not told the save did not happen');
return out},{jobs});
await br.close();
console.log(r.rows+' real rows read');
console.log(r.fails.length?'FAIL '+r.fails.join(' | '):'PASS a save from an out-of-date screen is refused and normal saves go through\nALL CHECKS PASSED');process.exitCode=r.fails.length?1:0;})();

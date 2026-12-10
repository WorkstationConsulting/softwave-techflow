// Rule: the Live Room "Current Backlog" and the KPI Dashboard "Current backlog" count the units really in TRT Stock (the same list the TRT Stock tab shows),
// once each, never a unit that already went out, and never a voided record. Real rows; nothing is written.
const env=require('../lib/env');const path=require('path');
const q=async(sql)=>JSON.parse(await(await fetch('https://api.supabase.com/v1/projects/'+env.supabaseRef+'/database/query',{method:'POST',headers:{Authorization:'Bearer '+env.supabaseToken,'Content-Type':'application/json'},body:JSON.stringify({query:sql})})).text());
(async()=>{
const file=path.resolve(process.argv[2]||path.join(__dirname,'../../apps/techflow/src/index.html'));
const jobs=await q('select * from service_requests'),lines=await q('select * from billing_entries'),st=await q('select app_sn,condition,source,entered_at from current_stock_state'),users=await q('select user_id,name,initials,role,active,can_room_qc,can_final_qc,can_stage_ship,can_triage_ready_queue,color_index,view_only from users');
const br=await env.playwright.chromium.launch({executablePath:env.chromiumExe});const pg=await br.newPage({viewport:{width:1500,height:1000}});const errs=[];pg.on('pageerror',e=>errs.push(String(e)));
await pg.goto(require('url').pathToFileURL(file).href,{waitUntil:'load'});await pg.waitForTimeout(1200);
const r=await pg.evaluate(async({jobs,lines,st,users})=>{const me=users.find(u=>u.name==='Isaac');APP.data.users=users;APP.session={user_id:me.user_id,name:me.name,initials:me.initials,role:me.role,colorIdx:0};
document.getElementById('loginScreen').style.display='none';document.getElementById('app').classList.add('show');window.toast=()=>{};
const lb={};lines.forEach(b=>lb[b.request_id]=b);APP.data.service=jobs.map(j=>{const m=mapServiceRow(j,{});if(lb[j.request_id])applyBillingFields(m,lb[j.request_id]);return m});
APP.data.stockState={};st.forEach(s=>APP.data.stockState[s.app_sn]=s);
const pile=trtStockPileRows().concat(trtStockOnlyRows());
const others=APP.data.service.filter(r=>['Checked In','Needs Sorting','Credit Hold'].includes(r.status)).length;
const expect=others+pile.length;
const sns=pile.map(x=>String(x.app_sn||'').toUpperCase()).filter(Boolean);const dup=sns.length-new Set(sns).size;
const naive=APP.data.service.filter(r=>r.status==='TRT Stock').length;
goTo('live');await new Promise(r=>setTimeout(r,800));try{renderLiveRoom()}catch(e){}for(let i=0;i<25&&!/Current Backlog/i.test(document.getElementById('view-live').innerText);i++)await new Promise(r=>setTimeout(r,200));await new Promise(r=>setTimeout(r,300));
const txt=document.getElementById('view-live').innerText;const m=/(\d+)\s*\n?\s*Current Backlog/i.exec(txt)||/Current Backlog\s*\n?\s*(\d+)/i.exec(txt);
let kpi=null;try{goTo('kpidash');await new Promise(r=>setTimeout(r,300));try{await renderKpiDashboard()}catch(e){}await new Promise(r=>setTimeout(r,600));kpi=document.getElementById('kpiCurrentBacklog').textContent}catch(e){}
return {expect,live:m?+m[1]:null,kpi:kpi===null?null:+kpi,dup,pile:pile.length,naive};},{jobs,lines,st,users});
await br.close();
const f=[];console.log(JSON.stringify(r));
if(r.live!==r.expect)f.push('Live Room Current Backlog is '+r.live+', the real count is '+r.expect);
if(r.kpi!==r.expect)f.push('KPI Dashboard Current backlog is '+r.kpi+', the real count is '+r.expect);
if(r.dup)f.push(r.dup+' unit(s) counted twice in the pile');
console.log(f.length?'FAIL '+f.join(' | '):'PASS Current Backlog counts the real TRT Stock pile once per unit\nALL CHECKS PASSED');process.exitCode=f.length?1:0;})();

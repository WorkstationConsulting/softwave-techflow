// Rule: every unit with an open stock record that has not gone out and is not being worked is listed in the TRT Stock tab (Nick, 2026-12-10: replaced originals never showed).
const env=require('../lib/env');
const q=async(sql)=>JSON.parse(await(await fetch('https://api.supabase.com/v1/projects/'+env.supabaseRef+'/database/query',{method:'POST',headers:{Authorization:'Bearer '+env.supabaseToken,'Content-Type':'application/json'},body:JSON.stringify({query:sql})})).text());
(async()=>{
const jobs=await q('select * from service_requests'),lines=await q('select * from billing_entries'),st=await q('select app_sn,condition,source,entered_at from current_stock_state'),users=await q('select user_id,name from users');
const br=await env.playwright.chromium.launch({executablePath:env.chromiumExe});const pg=await br.newPage();
await pg.goto(require('url').pathToFileURL(require('path').resolve(process.argv[2]||require('path').join(__dirname,'../../apps/techflow/src/index.html'))).href,{waitUntil:'load'});await pg.waitForTimeout(1200);
const r=await pg.evaluate(({jobs,lines,st,users})=>{APP.data.users=users;const lb={};lines.forEach(b=>lb[b.request_id]=b);
 APP.data.service=jobs.map(j=>{const m=mapServiceRow(j,{});if(lb[j.request_id])applyBillingFields(m,lb[j.request_id]);return m;});
 APP.data.stockState={};st.forEach(s=>APP.data.stockState[s.app_sn]=s);
 renderTrtStockTab();const html=document.getElementById('trtStockList').innerHTML;
 const L=trtStockLedger(),gone=trtStockGoneSet(),shown=new Set(trtStockPileRows().concat(trtStockOnlyRows()).map(x=>L.key(x.app_sn)));
 const busy=['Checked In','In Progress','Pending Final QC','Failed QC','Backlog','Needs Sorting','Credit Hold','Out of Order','Waiting for Replacement'];
 const missing=Object.keys(APP.data.stockState).filter(sn=>{const k=L.key(sn);if(gone.has(k)||shown.has(k))return false;return !APP.data.service.some(x=>!x.voided&&x.status!=='Voided'&&L.key(x.app_sn)===k&&busy.includes(x.status));});
 const dups=trtStockOnlyRows().filter(o=>trtStockPileRows().some(p=>L.key(p.app_sn)===L.key(o.app_sn))).length;
 const unshown=trtStockOnlyRows().filter(o=>!html.includes(o.app_sn)).length;
 const only=trtStockOnlyRows(), readyOnly=only.filter(o=>(APP.data.stockState[o.app_sn]||{}).condition==='ready').map(o=>o.app_sn);
 const readySns=new Set(trtStockReadySns().map(x=>L.key(x)));
 const notSelectable=readyOnly.filter(sn=>!readySns.has(L.key(sn)));
 let impMiss=[];only.forEach(o=>{const u=importantStockUnitFor({reason:'REPLACING APP HERE',app_sn:o.app_sn}); if(!u||u.app_sn!==o.app_sn)impMiss.push(o.app_sn)});
 const badge=document.getElementById('trtStockCount')?document.getElementById('trtStockCount').textContent:'';
 const total=trtStockPileRows().length+only.length;
 return {missing,dups,unshown,notSelectable,impMiss,badgeOk:String(badge)===String(total),total,badge};},{jobs,lines,st,users});
await br.close();
const fails=[];if(r.missing.length)fails.push('open stock record not listed: '+r.missing.join(','));if(r.dups)fails.push('listed twice: '+r.dups);if(r.unshown)fails.push('not drawn: '+r.unshown);if(r.notSelectable.length)fails.push('Ready stock-only unit cannot be selected for the bulk move: '+r.notSelectable.join(','));if(r.impMiss.length)fails.push('Important List cannot find the stock-only unit to grab: '+r.impMiss.join(','));if(!r.badgeOk)fails.push('tab count '+r.badge+' is not pile + stock-only '+r.total);
console.log(fails.length?'FAIL '+fails.join(' | '):'PASS every open stock record is listed once\nALL CHECKS PASSED');process.exitCode=fails.length?1:0;})();

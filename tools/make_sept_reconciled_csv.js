const env=require('C:/Users/user/Desktop/softwave-techflow/tools/lib/env');
const fs=require('fs');
const q=async s=>{const r=await fetch('https://api.supabase.com/v1/projects/vqgdqjiobsxktkdalsgb/database/query',{method:'POST',headers:{Authorization:'Bearer '+env.supabaseToken,'Content-Type':'application/json'},body:JSON.stringify({query:s})});return r.json()};
const NY=c=>`(${c} at time zone 'America/New_York')::date`;
const L=[['Quail Ridge','REPLACEMENT FOR APP NOT HERE','09-14',5751],['Quail Ridge','REFURB','09-14',5786],['Barrett','REPLACEMENT FOR APP NOT HERE','09-16',5845],['Barrett','REFURB','09-16',5847],['El Camino','REPLACEMENT FOR APP NOT HERE','09-16',5862],['El Camino','REPAIR-REFURB','09-16',5873],['Meinzer','REPLACEMENT FOR APP NOT HERE','09-17',5892],['Meinzer','REPAIR-REFURB','09-17',5916],['Galt','REPLACEMENT FOR APP NOT HERE','09-18',5942],['Damon Walker','REPAIR','09-18',5955],['Galt','REPAIR-REFURB','09-18',5962],['DiDuro','REPAIR','09-18',5974],['Falcons','REPLACEMENT FOR APP NOT HERE','09-22',6031],['Anachronist','REPAIR','09-23',6059],['Anachronist','REPAIR','09-23',6082],['Elite Performance','REPLACEMENT FOR APP NOT HERE','09-24',6113],['Rhoads','REFURB','09-24',6136],['Tradeshow Sapp','REPLACEMENT FOR APP NOT HERE','09-25',6144],['Metro ATL','REPAIR','09-29',6256],['Metro ATL','REPAIR','09-29',6264],['Thrive Medical','REPLACEMENT FOR APP NOT HERE','09-30',6272],['Better Life','CHECKED/CLEANED','09-30',6277],['Ethos Chiropractic','CHECKED/CLEANED','09-30',6292],['Ethos Chiropractic','REPLACEMENT','09-30',6293],['Thrive Medical','CHECKED/CLEANED','09-30',6295],['Ethos Chiropractic','REPAIR','09-30',6298],['Sienna Spine','REPAIR','09-30',6303]];
const cols=`s.request_id,s.service_display_id,s.clinic_name,s.doctor_name,s.app_sn,s.replacement_sn,s.work_done,s.status,s.app_type,s.customer_reported_shock,s.actual_shock_count,s.outgoing_shock_count,s.outgoing_service_job_id,s.replacement_source,${NY('s.checked_in_at')} cin,${NY('s.work_completed_at')} done,b.clinic_name bill_clinic,b.billing_type,b.billing_status,b.final_qc_status,${NY('b.billing_created_at')} bdate,b.tracking_number,b.shipping_time`;
(async()=>{
const picked=new Map(); const seen={};
for(const [c,w,d,row] of L){const k=c+w+d;seen[k]=(seen[k]||0)+1;
 const r=await q(`select ${cols} from service_requests s left join billing_entries b on b.request_id=s.request_id and not b.voided where not coalesce(s.voided,false) and s.clinic_name ilike '%${c}%' and s.work_done='${w}' and ${NY('s.work_completed_at')}='2026-${d}' order by b.billing_created_at nulls last offset ${seen[k]-1} limit 1`);
 if(r[0]) picked.set(r[0].request_id,{...r[0],_row:row}); else console.log('MISSING',c,w,d);
}
const clin=['quail ridge','barrett','el camino','meinzer','galt','damon walker','diduro','falcons','anachronist','elite performance','rhoads','tradeshow sapp','metro atl','better life','ethos','sienna','thrive medical'];
const ex=await q(`select ${cols} from service_requests s left join billing_entries b on b.request_id=s.request_id and not b.voided where not coalesce(s.voided,false) and s.clinic_name ~* '(${clin.join('|')})' and ${NY('s.work_completed_at')} between '2026-09-14' and '2026-09-30'`);
for(const r of ex) if(!picked.has(r.request_id)) picked.set(r.request_id,{...r,_row:''});
const rows=[...picked.values()];
const type=r=>{const w=r.work_done||'';
 if(/^REPLACEMENT/.test(w)&&!r.app_sn) return 'Replacement shipped to clinic - unit received from clinic NOT recorded on this line';
 if(/^REPLACEMENT|REPAIR-REPLACEMENT/.test(w)) return 'Replacement shipped to clinic';
 if(/TRT STOCK/i.test(r.bill_clinic||'')&&!/TRT STOCK/i.test(r.clinic_name||'')) return 'Stock unit prepared for the clinic (billed as TRT Stock)';
 return 'Service on clinic unit';};
const note=r=>{ if(!r.bdate) return 'NO BILLING LINE - '+(r.status==='pending_final_qc'?'still waiting in Final QC':r.status);
 if(r.status==='pending_final_qc'&&r.final_qc_status==='NOT_REQUIRED') return 'Billed already; job still shows pending Final QC (should not be in that queue)';
 return ''; };
const H=['On Amanda 27-list','Amanda Data row','Clinic (job)','Service ID','Record type','Work done','Serial received from clinic (App SN)','Replacement serial sent','Work completed','Checked in','Job status','Billing line created','Billing status','Billing type','Final QC status','Billed under clinic','Customer reported shock','Actual shock count','Outgoing shock count','Tracking','Doctor','Note'];
const esc=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
const dd=v=>v?String(v).slice(0,10):'';
const out=rows.sort((a,b)=>(a.clinic_name||'').toLowerCase().localeCompare((b.clinic_name||'').toLowerCase())||String(a.done).localeCompare(String(b.done))).map(r=>[r._row?'YES':'no',r._row,r.clinic_name,r.service_display_id,type(r),r.work_done,r.app_sn,r.replacement_sn,dd(r.done),dd(r.cin),r.status,dd(r.bdate),r.billing_status,r.billing_type,r.final_qc_status,r.bill_clinic,r.customer_reported_shock,r.actual_shock_count,r.outgoing_shock_count,r.tracking_number,r.doctor_name,note(r)]);
fs.writeFileSync('C:/tmp/rec/reconciled.csv','\ufeff'+[H,...out].map(a=>a.map(esc).join(',')).join('\r\n'));
const l27=rows.filter(r=>r._row);
const has=v=>!!String(v||'').trim();
console.log('rows',rows.length,'on list',l27.length);
console.log('27: actual shock',l27.filter(r=>has(r.actual_shock_count)).length,'| reported',l27.filter(r=>has(r.customer_reported_shock)).length,'| outgoing',l27.filter(r=>has(r.outgoing_shock_count)).length);
console.log('27 replacement lines with no app_sn:',l27.filter(r=>/^REPLACEMENT/.test(r.work_done)&&!r.app_sn).length,'of',l27.filter(r=>/^REPLACEMENT/.test(r.work_done)).length);
console.log(l27.map(r=>[r._row,r.clinic_name,r.work_done,r.app_sn||'-',r.replacement_sn||'-','rep='+(r.customer_reported_shock||''),'act='+(r.actual_shock_count||''),'out='+(r.outgoing_shock_count||'')].join(' | ')).join('\n'));
})()

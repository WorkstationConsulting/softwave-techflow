const path=require('path');
const { PGlite } = require((require('../lib/env').REPO_ROOT.replace(/\\/g, '/') + '/apps/techflow/supabase/tests/ledger/node_modules/@electric-sql/pglite'));
const fs=require('fs');const dir=(require('../lib/env').REPO_ROOT.replace(/\\/g, '/') + '/apps/techflow/supabase/migrations/');
(async()=>{
const db=new PGlite();
await db.exec(`create table service_requests(request_id text primary key,status text,constraint service_requests_status_check check (status = any (array['checked_in','in_progress','pending_qc','pending_room_qc','pending_final_qc','failed_qc','pending_shipping','shipped','voided','needs_sorting','out_of_order','stocked','backlog','credit_hold','to_mts','returned_from_mts','waiting_replacement','merged']::text[])));insert into service_requests values('A','in_progress'),('B','pending_final_qc');`);
let ok=true;const t=async(m,f)=>{try{await f();console.log('PASS ',m)}catch(e){ok=false;console.log('FAIL ',m,e.message)}};
await t('old DB refuses waiting_carts', async()=>{try{await db.exec(`update service_requests set status='waiting_carts' where request_id='A'`)}catch(e){return}throw new Error('accepted')});
await db.exec(fs.readFileSync(dir+'20260701000085_waiting_on_carts.sql','utf8'));
await t('after 85 accepts waiting_carts', async()=>{await db.exec(`update service_requests set status='waiting_carts', waiting_carts_at=now() where request_id='A'`)});
await t('after 85 still refuses nonsense', async()=>{try{await db.exec(`update service_requests set status='nope' where request_id='B'`)}catch(e){return}throw new Error('accepted')});
await t('existing rows untouched', async()=>{const r=await db.query(`select count(*) n from service_requests`);if(+r.rows[0].n!==2)throw new Error('rows')});
await t('rollback blocked while a unit waits', async()=>{try{await db.exec(fs.readFileSync(dir+'20260701000085_waiting_on_carts_ROLLBACK.sql','utf8'))}catch(e){return}throw new Error('ran')});
try{await db.exec('ROLLBACK')}catch(e){}
await db.exec(`update service_requests set status='pending_final_qc' where request_id='A'`);
await t('rollback works once nothing waits', async()=>{await db.exec(fs.readFileSync(dir+'20260701000085_waiting_on_carts_ROLLBACK.sql','utf8'));const c=await db.query(`select column_name from information_schema.columns where table_name='service_requests'`);if(c.rows.some(x=>/carts/.test(x.column_name)))throw new Error('cols remain')});
await t('migration can be run twice', async()=>{const m=fs.readFileSync(dir+'20260701000085_waiting_on_carts.sql','utf8');await db.exec(m);await db.exec(m)});
console.log(ok?'ALL PASS':'FAILED');process.exit(ok?0:1)})();

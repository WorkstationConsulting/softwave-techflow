// Migration 91 (close_stock_on_replacement) on PGlite with a minimal copy of the two tables. node test_close_stock_on_replacement.js
const fs = require('fs'), path = require('path');
const { PGlite } = require('@electric-sql/pglite');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (!c) fails++; };
(async () => {
  const db = new PGlite();
  await db.exec(`CREATE TABLE public.service_requests (request_id text PRIMARY KEY, app_sn text, replacement_sn text, voided boolean DEFAULT false, work_done text, status text);
    CREATE TABLE public.stock_records (stock_record_id serial PRIMARY KEY, app_sn text NOT NULL, condition text NOT NULL, entered_at timestamptz DEFAULT now(), exited_at timestamptz);`);
  const mig = fs.readFileSync(path.join(__dirname, '../../migrations/20261109000091_close_stock_on_replacement.sql'), 'utf8');
  await db.exec(mig); await db.exec(mig); // twice: re-running must be safe
  const open = async (sn) => (await db.query("select count(*)::int n from stock_records where upper(app_sn)=upper($1) and exited_at is null", [sn])).rows[0].n;
  const reset = async () => { await db.exec("delete from service_requests; delete from stock_records; insert into stock_records(app_sn,condition) values ('OP155004113','ready'),('OP155S005483','ready'),('OP155009999','ready'),('OP155007777','ready')"); };

  await reset(); await db.exec("insert into service_requests values ('SW-1','OP155000001','op155004113 ',false,'REPLACEMENT','in_progress')");
  ok(await open('OP155004113') === 0 && await open('OP155S005483') === 1, 'a job that names a replacement serial closes that unit\'s open stock record (case and spaces ignored); other units untouched');

  await reset(); await db.exec("insert into service_requests values ('SW-2','OP155S005483',null,false,'REPAIR','in_progress')"); await db.exec("update service_requests set replacement_sn='OP155S005483' where request_id='SW-2'");
  ok(await open('OP155S005483') === 1, 'replacement serial equal to the job\'s own App SN does nothing');

  await reset(); await db.exec("insert into service_requests values ('SW-3','OP155000003',null,false,'RETURN TO STOCK','in_progress')"); await db.exec("update service_requests set replacement_sn='OP155009999' where request_id='SW-3'");
  ok(await open('OP155009999') === 0, 'setting the replacement serial on an existing job closes the record (the Return to Stock / MTS path)');

  // re-save of the same replacement later must not close a record opened afterwards (the unit came back to stock)
  await db.exec("insert into stock_records(app_sn,condition) values ('OP155009999','needs_work')"); await db.exec("update service_requests set status='shipped', work_done='RETURN TO STOCK' where request_id='SW-3'"); await db.exec("update service_requests set replacement_sn='OP155009999' where request_id='SW-3'");
  ok(await open('OP155009999') === 1, 'saving the same replacement serial again does not close a later stock record (unit came back)');

  await reset(); await db.exec("insert into service_requests values ('SW-4','OP155000004','OP155007777',true,'REPLACEMENT','voided')");
  ok(await open('OP155007777') === 1, 'a voided job closes nothing');

  await reset(); await db.exec("insert into service_requests values ('SW-5','OP155000005','',false,'REPAIR','in_progress'),('SW-6','OP155000006',null,false,'REPAIR','in_progress')");
  ok((await db.query("select count(*)::int n from stock_records where exited_at is null")).rows[0].n === 4, 'blank or missing replacement serial closes nothing');

  await db.exec("drop table stock_records"); // stock bookkeeping failing must never block saving a job
  let blocked = false; try { await db.exec("insert into service_requests values ('SW-7','OP155000007','OP155004113',false,'REPLACEMENT','in_progress')"); } catch (e) { blocked = true; }
  ok(!blocked, 'if the stock table cannot be written, the job still saves');

  const rb = fs.readFileSync(path.join(__dirname, '../../migrations/20261109000091_close_stock_on_replacement_ROLLBACK.sql'), 'utf8'); await db.exec(rb);
  const t = await db.query("select count(*)::int n from pg_trigger where tgname='trg_close_stock_on_replacement'"); const f = await db.query("select count(*)::int n from pg_proc where proname='close_stock_on_replacement'");
  ok(t.rows[0].n === 0 && f.rows[0].n === 0, 'rollback removes the trigger and the function');
  console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack || e.message); process.exit(1); });

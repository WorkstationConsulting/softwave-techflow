// Creates a SEPARATE Supabase project for the staging link (Isaac 2026-10-27: staging tests were landing in the live database).
// Step 1 (this script): create the project, wait until it is healthy, apply every migration in order, add a staging-only test admin, read its keys, and write
// STAGING_SUPABASE_URL / STAGING_SUPABASE_ANON_KEY into tools/.env.local (git-ignored). No production data is read or copied. The live project is never written to.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const env = require('../lib/env');
const H = { Authorization: 'Bearer ' + env.supabaseToken, 'Content-Type': 'application/json' };
const API = 'https://api.supabase.com/v1';
const LIVE_REF = env.supabaseRef, ORG = process.env.SUPABASE_ORG_ID || 'knrokfwcnzaffyliwbpl';
const ENVFILE = path.resolve(__dirname, '../.env.local');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function api(m, p, b) { const r = await fetch(API + p, { method: m, headers: H, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { status: r.status, body: j }; }
async function sql(ref, query) { const r = await api('POST', '/projects/' + ref + '/database/query', { query }); if (r.status >= 300) throw new Error(typeof r.body === 'string' ? r.body : JSON.stringify(r.body).slice(0, 600)); return r.body; }
function envGet(k) { try { const m = new RegExp('^' + k + '=(.*)$', 'm').exec(fs.readFileSync(ENVFILE, 'utf8')); return m ? m[1].trim() : ''; } catch (e) { return ''; } }
function envSet(k, v) { let t = ''; try { t = fs.readFileSync(ENVFILE, 'utf8'); } catch (e) {} const re = new RegExp('^' + k + '=.*$', 'm'); t = re.test(t) ? t.replace(re, () => k + '=' + v) : t.replace(/\s*$/, '\n') + k + '=' + v + '\n'; fs.writeFileSync(ENVFILE, t); }
(async () => {
  let ref = envGet('STAGING_SUPABASE_REF');
  if (!ref) {
    const dbPass = crypto.randomBytes(18).toString('base64url');
    const c = await api('POST', '/projects', { name: 'techflow-staging', organization_id: ORG, organization_slug: ORG, db_pass: dbPass, region: 'us-east-1', desired_instance_size: 'micro' });
    console.log('create:', c.status, JSON.stringify(c.body).slice(0, 300));
    if (c.status >= 300) process.exit(1);
    ref = c.body.ref || c.body.id; envSet('STAGING_SUPABASE_REF', ref); envSet('STAGING_SUPABASE_DB_PASSWORD', dbPass);
  }
  if (ref === LIVE_REF) { console.log('STOP: staging ref equals the live ref'); process.exit(1); }
  console.log('staging project ref:', ref);
  for (let i = 0; i < 60; i++) { const p = await api('GET', '/projects/' + ref); console.log(' status', p.body.status); if (p.body.status === 'ACTIVE_HEALTHY') break; await sleep(10000); }
  await sleep(15000);
  const dir = path.resolve(__dirname, '../../apps/techflow/supabase/migrations');
  const files = fs.readdirSync(dir).filter(f => /^\d+_.*\.sql$/.test(f) && !/ROLLBACK/i.test(f)).sort();
  const done = new Set();
  try { (await sql(ref, "select name from public._staging_applied")).forEach(x => done.add(x.name)); } catch (e) { await sql(ref, "create table if not exists public._staging_applied (name text primary key, at timestamptz default now())"); }
  let n = 0;
  for (const f of files) {
    if (done.has(f)) continue;
    try { await sql(ref, fs.readFileSync(path.join(dir, f), 'utf8')); await sql(ref, "insert into public._staging_applied(name) values ('" + f + "')"); n++; }
    catch (e) { console.log('MIGRATION FAILED:', f, '\n', String(e.message).slice(0, 700)); process.exit(1); }
  }
  console.log('migrations applied this run:', n, 'of', files.length);
  const keys = await api('GET', '/projects/' + ref + '/api-keys'); const anon = Array.isArray(keys.body) ? (keys.body.find(k => k.name === 'anon') || {}).api_key : null;
  if (!anon) { console.log('no anon key', JSON.stringify(keys.body).slice(0, 200)); process.exit(1); }
  envSet('STAGING_SUPABASE_URL', 'https://' + ref + '.supabase.co'); envSet('STAGING_SUPABASE_ANON_KEY', anon);
  console.log('written to tools/.env.local: STAGING_SUPABASE_URL, STAGING_SUPABASE_ANON_KEY');
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

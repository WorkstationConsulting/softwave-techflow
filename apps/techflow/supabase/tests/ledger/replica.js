// Builds a replica of the REAL database schema on a throwaway PostgreSQL server by applying the repo's own migrations
// (everything before 83), with stand-ins for the Supabase-only pieces (auth, roles, storage, realtime).
// Returns helpers to clone it (so "before" and "after" can be compared on identical data) and to stop the server.
// It never touches the real database.
const fs = require('fs'), path = require('path'), os = require('os');
const EmbeddedPostgres = require('embedded-postgres').default;
const { Client } = require('pg');
const MIGDIR = path.resolve(__dirname, '../../migrations');
const PORT = 54331;
const STUB = `
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS auth; CREATE SCHEMA IF NOT EXISTS extensions; CREATE SCHEMA IF NOT EXISTS storage; CREATE SCHEMA IF NOT EXISTS vault;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions; CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
CREATE TABLE auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text, encrypted_password text, raw_user_meta_data jsonb, raw_app_meta_data jsonb, email_confirmed_at timestamptz, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(), aud text, role text, instance_id uuid, confirmation_token text, recovery_token text, email_change text, email_change_token_new text, is_super_admin boolean);
CREATE TABLE auth.identities (id uuid DEFAULT gen_random_uuid(), user_id uuid, identity_data jsonb, provider text, provider_id text, last_sign_in_at timestamptz, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(auth.jwt() ->> 'sub', '')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT coalesce(auth.jwt() ->> 'role', 'authenticated') $$;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE storage.objects (id uuid DEFAULT gen_random_uuid(), bucket_id text, name text, owner uuid, metadata jsonb);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql AS $$ SELECT string_to_array(name, '/') $$;
CREATE PUBLICATION supabase_realtime;
`;
// A previous run that was interrupted (or whose server did not exit in time) can leave its server holding the port.
// Stop only servers started from THIS folder's embedded-postgres package.
function stopOrphans() {
  if (process.platform !== 'win32') return;
  try {
    const marker = path.resolve(__dirname, 'node_modules').replace(/\\/g, '/');
    require('child_process').execSync(
      `powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name='postgres.exe'\\" | Where-Object { $_.CommandLine -like '*${marker}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"`,
      { stdio: 'ignore' });
    require('child_process').execSync('powershell -NoProfile -Command "Start-Sleep 2"', { stdio: 'ignore' });
  } catch (e) { /* nothing to stop */ }
}
async function start() {
  stopOrphans();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tfrep-'));
  const pg = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: 'pw', port: PORT, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'] });
  await pg.initialise(); await pg.start();
  const connect = async (database) => { const c = new Client({ host: 'localhost', port: PORT, user: 'postgres', password: 'pw', database }); await c.connect(); await c.query('SET search_path TO public, extensions'); return c; };
  await pg.createDatabase('base');
  const c = await connect('base');
  await c.query(STUB);
  const files = fs.readdirSync(MIGDIR).filter(f => /^\d+_.*\.sql$/.test(f) && !/ROLLBACK/i.test(f) && !/^20260701000083|^20260701000084/.test(f)).sort();
  const failed = [];
  for (const f of files) {
    try { await c.query('BEGIN'); await c.query(fs.readFileSync(path.join(MIGDIR, f), 'utf8')); await c.query('COMMIT'); }
    catch (e) { await c.query('ROLLBACK').catch(() => {}); failed.push(f + ': ' + String(e.message).slice(0, 100)); }
  }
  await c.end();
  const admin = await connect('postgres');
  return {
    failed, files: files.length,
    // an independent copy of the base schema, ready for a scenario
    async clone(name) { await admin.query('CREATE DATABASE ' + name + ' TEMPLATE base'); return connect(name); },
    connect,
    async stop() { try { await admin.end(); } catch (e) {} try { await pg.stop(); } catch (e) { /* Windows keeps the temp folder locked briefly */ } await new Promise(r => setTimeout(r, 1200)); },
  };
}
module.exports = { start, stopOrphans };

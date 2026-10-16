// Run the helpers AS THEY WILL SHIP (pulled out of the patched production bytes)
// against the real rows, and require identical output to the source version.
const fs = require('fs');
const B = (process.env.PATCH_BUILD_DIR || '');
const pat = fs.readFileSync(B + 'prod_patched9.html', 'utf8');
const src = fs.readFileSync(__dirname + '/../../apps/techflow/src/index.html', 'utf8');

const grabMin = (n) => {
  const i = pat.indexOf('function ' + n + '(');
  let d = 0, j = pat.indexOf('{', i);
  for (let k = j; k < pat.length; k++) {
    if (pat[k] === '{') d++; else if (pat[k] === '}') { d--; if (!d) return pat.slice(i, k + 1); }
  }
  throw new Error('unbalanced ' + n);
};
const grabSrc = (n) => {
  const m = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(src);
  if (!m) throw new Error('not found ' + n); return m[0];
};

const mk = (grab) => {
  const s = { APP: { data: { service: [] } } };
  const f = new Function('APP', grab('clinicIsTrtStock') + grab('trtStockUsedFor') + grab('trtStockUsedForText')
    + ';return {set:r=>APP.data.service=r, text:trtStockUsedForText};');
  return f(s.APP);
};
const P = mk(grabMin), S = mk(grabSrc);

const TOKEN = require('../lib/env').supabaseToken, REF = require('../lib/env').supabaseRef;
(async () => {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'SELECT request_id, app_sn, clinic_name, replacement_sn, voided, work_completed_at FROM service_requests;' }),
  });
  const raw = await r.json();
  const rows = raw.map(x => ({ ...x, clinic: x.clinic_name }));
  P.set(rows); S.set(rows);
  let diff = 0, shown = 0;
  for (const row of rows) {
    const a = P.text(row), b = S.text(row);
    if (a !== b) { diff++; if (diff < 4) console.log('  MISMATCH', row.request_id, JSON.stringify(a), JSON.stringify(b)); }
    if (a) shown++;
  }
  console.log('rows checked            :', rows.length);
  console.log('rows that get the line  :', shown);
  console.log('shipped vs source differ:', diff);
  console.log(diff === 0 ? '\nPASS  the bytes going to production behave exactly like the source' : '\nFAIL');
  process.exit(diff === 0 ? 0 : 1);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });

const fs = require('fs');
const html = fs.readFileSync('apps/techflow/src/index.html', 'utf8');
const js = html.match(/<script>([\s\S]*?)<\/script>/g).map(s => s.replace(/^<script>|<\/script>$/g, '')).join('\n');
try { new Function(js); console.log('script parses OK'); } catch (e) { console.log('SYNTAX ERROR:', e.message); process.exit(1); }
function grab(name) {
  const i = js.indexOf('function ' + name + '(');
  let d = 0, st = false;
  for (let j = i; j < js.length; j++) {
    if (js[j] === '{') { d++; st = true; }
    if (js[j] === '}') { d--; if (st && d === 0) return js.slice(i, j + 1); }
  }
}
eval(grab('splitTicketNotes')); eval(grab('noteHtml'));
const TOKEN = require('../lib/env').supabaseToken, REF = 'vqgdqjiobsxktkdalsgb';
(async () => {
  const r = await fetch('https://api.supabase.com/v1/projects/' + REF + '/database/query', {
    method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: "SELECT request_id, tech_notes, check_in_notes FROM service_requests WHERE voided IS NOT TRUE AND (tech_notes IS NOT NULL OR check_in_notes IS NOT NULL);" }),
  });
  const rows = await r.json();
  const cats = { legacy: 0, identical: 0, extended: 0, different: 0 };
  let lost = 0, samples = [];
  for (const row of rows) {
    const n = splitTicketNotes(row);
    const tn = (row.tech_notes || '').trim(), ci = (row.check_in_notes || '').trim();
    if (n.legacy) { cats.legacy++; if (n.tech !== tn) lost++; continue; }
    if (tn === ci) { cats.identical++; if (n.tech !== '' || n.checkIn !== ci) lost++; continue; }
    if (tn.startsWith(ci)) {
      cats.extended++;
      // nothing may be lost: rebuilding checkIn + (separator) + tech must reproduce the original text after the copy
      const rest = tn.slice(ci.length);
      if (!rest.endsWith(n.tech) || (rest.length - n.tech.length) > 0 && /[^\s|·:;,\-–—]/.test(rest.slice(0, rest.length - n.tech.length))) lost++;
      if (samples.length < 3 && n.tech) samples.push({ id: row.request_id, checkIn: n.checkIn.slice(0, 40), tech: n.tech.slice(0, 60) });
    } else { cats.different++; if (n.tech !== tn || n.checkIn !== ci) lost++; }
  }
  console.log('tickets with any notes:', rows.length, JSON.stringify(cats));
  console.log('rows where information would be LOST or altered (must be 0):', lost);
  console.log('sample of a split "extended" note:'); samples.forEach(s => console.log('  ', JSON.stringify(s)));
  console.log('noteHtml: newline ->', JSON.stringify(noteHtml('a\nb')), '| empty ->', JSON.stringify(noteHtml('')));
})().catch(e => { console.error('ERR', e.message); process.exit(1); });

// Runs TechFlow on your own computer: http://localhost:5500
//
//   node apps/techflow/serve-local.js                 serves src/index.html (the source in git)
//   node apps/techflow/serve-local.js path\to\file    serves any other copy, e.g. a saved copy of
//                                                     what is live, to test exactly what users see
//   PORT=5600 node apps/techflow/serve-local.js       different port
//
// No install needed (Node only). The file is re-read on every request, so saving
// an edit and refreshing the browser shows it straight away.
//
// IMPORTANT: the app has its database address and key built in, so a local copy
// talks to the REAL production database, the same one everyone is using. Anything
// you save from localhost is real. Test with a clearly named dummy serial/clinic
// and clean up afterwards (see docs/DEPLOY.md).
const http = require('http');
const fs = require('fs');
const path = require('path');

const file = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, 'src', 'index.html');
const port = Number(process.env.PORT) || 5500;
if (!fs.existsSync(file)) { console.error('Cannot find ' + file); process.exit(1); }

// The sign-in email's link normally sends you to the LIVE site (the project's
// default address), so a local session can never complete. When serving, this
// rewrites the one magic-link call so the link returns to whatever address the
// page was opened on. The file on disk is never modified, and nothing about
// authentication or database access is relaxed -- you still sign in as a real
// allowed account and pick a name + PIN exactly as usual.
//
// Supabase also has to allow that address (dashboard > Authentication > URL
// Configuration > Redirect URLs: http://localhost:5500/**). Without it Supabase
// ignores the request and falls back to the live site.
// Matches both spellings: `{ email }` in the source and `{email:email}` in the built file.
const MAGIC_LINK_CALL = /sb\.auth\.signInWithOtp\(\{\s*email(?:\s*:\s*email)?\s*\}\)/;
const MAGIC_LINK_LOCAL = 'sb.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin + window.location.pathname } })';

http.createServer((req, res) => {
  if (req.url.split('?')[0] === '/favicon.ico') { res.statusCode = 204; return res.end(); }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  let html = fs.readFileSync(file, 'utf8');
  if (MAGIC_LINK_CALL.test(html)) html = html.replace(MAGIC_LINK_CALL, () => MAGIC_LINK_LOCAL);
  res.end(html);
}).listen(port, () => {
  const probe = fs.readFileSync(file, 'utf8');
  if (!MAGIC_LINK_CALL.test(probe)) console.log('NOTE: could not find the sign-in email call in this file, so the emailed link will go to the live site. Use "sign in with password" instead.');
  console.log('TechFlow is running:  http://localhost:' + port);
  console.log('Serving:              ' + file);
  console.log('WARNING: this uses the REAL database. Use dummy test data only.');
  console.log('Stop with Ctrl+C.');
});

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

http.createServer((req, res) => {
  if (req.url.split('?')[0] === '/favicon.ico') { res.statusCode = 204; return res.end(); }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(fs.readFileSync(file));
}).listen(port, () => {
  console.log('TechFlow is running:  http://localhost:' + port);
  console.log('Serving:              ' + file);
  console.log('WARNING: this uses the REAL database. Use dummy test data only.');
  console.log('Stop with Ctrl+C.');
});

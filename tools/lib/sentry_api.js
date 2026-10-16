// Shared Sentry API helper. Read-only (event:read, project:read scopes).
const TOKEN = require('./env').sentryToken;
async function sentryApi(path) {
  const r = await fetch('https://sentry.io/api/0' + path, {
    headers: { Authorization: 'Bearer ' + TOKEN },
  });
  const j = await r.json();
  if (!r.ok) throw new Error('Sentry API ' + r.status + ': ' + JSON.stringify(j).slice(0, 400));
  return j;
}
module.exports = { sentryApi, TOKEN };

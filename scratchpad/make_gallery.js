// Builds a preview page that uses the REAL stylesheet from index.html with the app's real
// class names and markup shapes, so the redesign can be looked at without logging in.
const fs = require('fs');
const src = fs.readFileSync('apps/techflow/src/index.html', 'utf8');
// NB: an HTML comment near the top of index.html contains the literal text "<style>", so
// /<style>([\s\S]*?)<\/style>/ starts its capture inside that comment and drags the
// comment tail plus the <link> tags into the "CSS" -- which then breaks the stylesheet at
// the top. Slice from the stylesheet's own banner comment instead.
const cssStart = src.indexOf('/* ═');
const css = src.slice(cssStart, src.indexOf('</style>', cssStart));

const ic = (d, sz) => `<svg width="${sz || 18}" height="${sz || 18}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  live: '<path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2a6 6 0 0 1 0-8.4"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4"/><path d="M19.1 4.9C23 8.8 23 15.2 19.1 19.1"/>',
  grid: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  brief: '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  check: '<path d="M21.801 10A10 10 0 1 1 17 3.335"/><path d="m9 11 3 3L22 4"/>',
  truck: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  hist: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  team: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.65 1.65 0 0 0 15 19.4a1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09A1.65 1.65 0 0 0 15 4.6a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9c.16.58.66 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  menu: '<line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>',
  arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
};

const nav = (icon, label, on) => `<button class="nav-item${on ? ' on' : ''}"><span class="ni">${ic(icon, 17)}</span>${label}</button>`;
const kpi = (variant, label, val, note) => `
  <div class="kpi ${variant}">
    <div class="kpi-body">
      <div class="kpi-lbl">${label}</div>
      <div class="kpi-val">${val}</div>
      <div class="kpi-d">${note}</div>
    </div>
  </div>`;
const iconSvg = (inner, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
// Each ICONS entry in index.html is one line ending in "),", so the real SVG
// source can be lifted straight out rather than kept as a second copy here.
const ICONS = {};
for (const m of src.matchAll(/^  ([a-zA-Z0-9_]+):\s*(iconSvg\(.*\)),\r?$/gm)) {
  try { ICONS[m[1]] = eval(m[2]); } catch {}
}
const mini = (variant, icon, val, label) => `
  <div class="kpi-mini ${variant}"><div class="kpi-mini-top"><span class="kpi-mini-ic">${ICONS[icon] || ''}</span><div class="kpi-mini-v">${val}</div></div><div class="kpi-mini-l">${label}</div></div>`;
const row = (pr, prc, sn, clinic, type, st, stc, tech, due) => `
  <tr>
    <td><span class="badge ${prc}">${pr}</span></td>
    <td><span class="sn">${sn}</span></td>
    <td>${clinic}</td>
    <td>${type}</td>
    <td><span class="badge ${stc}">${st}</span></td>
    <td>${tech}</td>
    <td>${due}</td>
    <td><button class="tb-btn" style="padding:6px 10px">${ic(I.arrow, 14)}</button></td>
  </tr>`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>TechFlow redesign preview</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@600;700;800&family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
<style>${css}</style>
<style>#app{display:flex !important}</style>
</head><body>
<div id="app" class="show">
  <aside class="sidebar">
    <div class="sb-logo">
      <div class="sb-mark" style="background:var(--navy);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:15px">TF</div>
      <div><div class="sb-name">TechFlow</div><div class="sb-sub">SoftWave Ops</div></div>
    </div>
    <nav class="sb-nav">
      <div class="sidebar-section">
        <span class="sidebar-section-label">Operations</span>
        ${nav(I.grid, 'KPI Dashboard')}
        ${nav(I.hist, 'KPI History')}
        ${nav(I.live, 'Live Room', true)}
        ${nav(I.brief, 'My Work')}
        ${nav(I.flag, 'Tickets')}
      </div>
      <div class="sidebar-section">
        <span class="sidebar-section-label">Records</span>
        ${nav(I.clock, 'Client History')}
        ${nav(I.truck, 'Billing Log')}
        ${nav(I.lock, 'Audit Log')}
      </div>
      <div class="sidebar-section">
        <span class="sidebar-section-label">Admin</span>
        ${nav(I.cog, 'Admin Panel')}
        ${nav(I.team, 'Team')}
      </div>
    </nav>
    <div class="sb-user">
      <div class="user-chip">
        <div class="u-av av-c8">IS</div>
        <div><div class="u-nm">Isaac</div><div class="u-rl">Admin</div></div>
        <span class="u-out">Sign out</span>
      </div>
    </div>
  </aside>

  <main class="main">
    <div class="page">
      <div class="topbar">
        <div style="display:flex;align-items:center">
          <button class="sb-toggle">${ic(I.menu, 18)}</button>
          <div class="crumb">SoftWave / <span>Live Room</span></div>
        </div>
        <div class="tb-right">
          <div class="live-chip"><div class="ldot"></div>Live · 3:15 PM</div>
          <button class="tb-btn">${ic(I.cog, 14)} Theme</button>
          <button class="tb-btn priority">${ic(I.flag, 14)} Flag Priority</button>
          <button class="tb-btn dark">${ic(I.check, 14)} Sync</button>
        </div>
      </div>

      <div class="view on">
        <div class="pg-hd">
          <div>
            <div class="pg-title">Live Room</div>
            <div class="pg-sub">SoftWave TRT · Applicator Refurbishment Operations · Thu, Sep 25</div>
          </div>
          <button class="primary-action">${ic(I.check, 15)} Mark Ready</button>
        </div>

        <div class="kpi-row" id="liveKpis">
          ${kpi('kpi-ok', 'In Progress', '3', 'active across techs')}
          ${kpi('kpi-warn', 'Pending Final QC', '75', 'Sent to Final QC, not yet passed')}
          ${kpi('kpi-purple', 'Ready Queue', '62', 'unclaimed')}
          ${kpi('kpi-primary', 'To Be Shipped', '14', 'Leithan passed today')}
          ${kpi('kpi-primary', 'Confirmed Shipped', '21', "Leithan QC'd today (pass + fail)")}
        </div>

        <div class="smg" style="margin-bottom:20px" id="liveKpisCompact">
          ${mini('mini-warning', 'hourglass', '23d', 'Oldest Waiting Applicator')}
          ${mini('', 'kpiClock', '4.0 days', 'Avg Wait Before Pickup')}
          ${mini('mini-purple', 'wrench', '0.4 days', 'Avg Repair Time')}
          ${mini('mini-success', 'packageCheck', '0', 'Received Today')}
          ${mini('mini-success', 'kpiCheck', '0', 'Completed Today')}
          ${mini('mini-warning', 'database', '142', 'Current Backlog')}
          ${mini('mini-success', 'trendingUp', '98%', 'First Pass Yield')}
          ${mini('', 'timer', '\u2014', 'Avg Turnaround Today')}
          ${mini('', 'calendarDays', '3.6 days', 'Avg Turnaround This Week')}
        </div>

        <div class="subtabs">
          <div class="stab on">My Active Jobs <span class="stab-badge">8</span></div>
          <div class="stab">Ready Queue <span class="stab-badge">62</span></div>
          <div class="stab">+ Ad-Hoc Entry</div>
          <div class="stab">My History</div>
          <div class="stab">Confirmed Shipped <span class="stab-badge">7</span></div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 340px;gap:18px;align-items:start">
          <div class="panel">
            <div class="p-hd">
              <span class="p-title">Service Order Feed</span>
              <span class="p-meta live">Live · updated 3:15 PM</span>
            </div>
            <div class="tbl-wrap">
              <table>
                <thead><tr><th>Priority</th><th>Unit / Serial</th><th>Clinic</th><th>Type</th><th>Status</th><th>Technician</th><th>Due</th><th></th></tr></thead>
                <tbody>
                  ${row('Overnight', 'badge-danger', 'OP155001284', 'Riverside Medical', '100 APP', 'Repair', 'badge-warning', 'Magen', '10:32 AM')}
                  ${row('2-Day', 'badge-warning', 'OP155001278', 'Pinecrest Medical', '100 APP', 'Refurb', 'badge-info', 'Robert', '9:52 AM')}
                  ${row('Regular', 'badge-neutral', 'OP155S01296', 'Westside Clinic', 'S SERIES', 'Inspection', 'badge-purple', 'John', '11:20 AM')}
                  ${row('2-Day', 'badge-warning', 'OP155001301', 'Eastwood Hospital', '100 APP', 'Repair', 'badge-warning', 'Nick', '12:15 PM')}
                  ${row('Regular', 'badge-neutral', 'OP155001315', 'Grandview Medical', '100 APP', 'Refurb', 'badge-info', 'Cornelia', '1:05 PM')}
                  ${row('Regular', 'badge-neutral', 'OP155S01321', 'Lakeside Clinic', 'S SERIES', 'Final QC', 'badge-success', 'Leithan', '2:30 PM')}
                </tbody>
              </table>
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:18px">
            <div class="panel">
              <div class="p-hd"><span class="p-title">Priority Alerts</span><span class="p-meta alert">3 open</span></div>
              <div>
                <div class="ready-row"><span class="dot dr"></span><div class="rr-body"><div class="rr-name">Metro Radiology</div><div class="rr-meta"><span class="mono">OP155001281</span> <span class="badge badge-danger">MTS</span></div></div></div>
                <div class="ready-row"><span class="dot dy"></span><div class="rr-body"><div class="rr-name">Grandview Medical</div><div class="rr-meta"><span class="mono">OP155001275</span> <span class="badge badge-warning">High</span></div></div></div>
                <div class="ready-row"><span class="dot dg"></span><div class="rr-body"><div class="rr-name">Lakeside Clinic</div><div class="rr-meta"><span class="mono">OP155001262</span> <span class="badge badge-info">Info</span></div></div></div>
              </div>
            </div>

            <div class="panel">
              <div class="p-hd"><span class="p-title">Quick Check-In</span></div>
              <div class="pp">
                <div class="fg"><label class="fl">Applicator Serial *</label><input class="fi" placeholder="OP155XXXXXX"></div>
                <div class="fg"><label class="fl">Clinic</label><input class="fi" value="Riverside Medical"></div>
                <div class="fg"><label class="fl">Work Performed</label><select class="fi"><option>Refurb</option></select></div>
                <div style="display:flex;gap:8px;margin-top:14px">
                  <button class="primary-action" style="flex:1">Check In</button>
                  <button class="secondary-action">Cancel</button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="panel" style="margin-top:18px">
          <div class="p-hd"><span class="p-title">Component reference</span><span class="p-meta">badges · buttons · states</span></div>
          <div class="pp" style="display:flex;flex-direction:column;gap:16px">
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              <span class="badge badge-success">Shipped</span>
              <span class="badge badge-info">Refurb</span>
              <span class="badge badge-warning">Pending</span>
              <span class="badge badge-danger">Failed</span>
              <span class="badge badge-purple">Customer Service</span>
              <span class="badge badge-neutral">Regular</span>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              <button class="primary-action">Primary action</button>
              <button class="secondary-action">Secondary</button>
              <button class="done-action">Mark done</button>
              <button class="danger-action">Void record</button>
              <button class="btn-g">Small</button>
              <button class="primary-action" disabled>Disabled</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </main>
</div>
</body></html>`;
fs.writeFileSync('scratchpad/preview.html', html);
console.log('preview written,', html.length, 'bytes');

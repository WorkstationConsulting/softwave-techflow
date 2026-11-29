// Builds the "how a job moves through TechFlow" PDF (explanation + diagram). Run: node tools/docs/make_flow_pdf.js
// Rules shown here were read from index.html and the live billing triggers on 2026-11-30. Re-check them before re-issuing.
const fs = require('fs'), path = require('path');
const env = require('../lib/env');
const OUT = process.argv[2] || path.join(require('os').homedir(), 'Desktop', 'TechFlow flow diagram');
fs.mkdirSync(OUT, { recursive: true });

const C = {
  step: { fill: '#edf2fd', stroke: '#2c5bc7' },
  qc: { fill: '#fdf0d5', stroke: '#a86a00' },
  bill: { fill: '#e2f3ea', stroke: '#11724a' },
  out: { fill: '#ffffff', stroke: '#6b7185' },
};
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function box(x, y, w, h, lines, kind = 'step', dash = false) {
  const c = C[kind], lh = 14, top = y + h / 2 - ((lines.length - 1) * lh) / 2 + 4;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7" fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.4"${dash ? ' stroke-dasharray="5 4"' : ''}/>` +
    lines.map((l, i) => `<text x="${x + w / 2}" y="${top + i * lh}" text-anchor="middle" font-size="${i ? 10.5 : 11.5}" font-weight="${i ? 400 : 700}" fill="#171a23">${esc(l)}</text>`).join('');
}
const path_ = (d, head = true, dash = false) => `<path d="${d}" fill="none" stroke="#454b61" stroke-width="1.5"${head ? ' marker-end="url(#ah)"' : ''}${dash ? ' stroke-dasharray="4 3"' : ''}/>`;
const label = (x, y, t, anchor = 'start') => `<text x="${x}" y="${y}" font-size="10.5" font-weight="700" fill="#454b61" text-anchor="${anchor}">${esc(t)}</text>`;
const stageTag = (y, t) => `<text x="26" y="${y}" font-size="11" font-weight="700" fill="#2c5bc7">${esc(t)}</text>`;
const defs = '<defs><marker id="ah" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#454b61"/></marker></defs>';

// ---------- the clinic job, top to bottom ----------
let s = defs;
s += stageTag(22, '1  COMES IN');
s += box(250, 4, 240, 44, ['Clinic unit is checked in', 'Check In + Mark Ready']);
s += box(536, 4, 200, 44, ['Needs Sorting / Credit Hold', 'waits until it is cleared'], 'out', true);
s += path_('M490 26 H534', true, true);
s += path_('M370 48 V72');
s += stageTag(100, '2  SCHEDULED');
s += box(250, 74, 240, 44, ['Ready Queue', 'shipping priority shown on the job']);
s += path_('M370 118 V146');
s += box(536, 126, 200, 80, ['Important List', 'Customer Service or an admin', 'flags a unit and can assign', 'it to a technician'], 'out');
s += path_('M536 170 H492');
s += box(250, 148, 240, 44, ['A technician takes the job', 'it is now in their Active Jobs']);
s += stageTag(240, '3  JOB DONE');
s += path_('M370 192 V222', false);
s += label(378, 214, 'technician picks the outcome');
s += path_('M130 222 H620', false);
s += path_('M130 222 V250') + path_('M370 222 V250') + path_('M620 222 V250');
s += box(30, 252, 200, 66, ['Return Same Unit', 'or Upgrade', 'the clinic gets its own unit']);
s += box(270, 252, 200, 66, ['Replacement', 'the clinic gets a different unit', '(also: for an app not here)']);
s += box(520, 252, 200, 66, ['Scrap', 'only with Terrence’s approval', 'unit goes to Out of Order']);
s += box(520, 342, 200, 44, ['Scrapping on its own', 'creates no billing line'], 'out', true);
s += path_('M620 318 V340');
s += path_('M130 318 V340 H310 V402', true) + path_('M370 318 V402');
s += label(138, 334, 'Transfer to Final QC');
s += box(250, 404, 240, 58, ['Final QC (Leithan)', 'refurbs also need the', 'electrical safety test'], 'qc');
// fail loop back to Active Jobs
s += path_('M250 433 H10 V170 H248');
s += label(20, 424, 'fails: back to the technician, with the reason');
s += path_('M370 462 V500');
s += label(378, 480, 'passes: shipping type, cartridges and');
s += label(378, 493, 'tracking number entered (no tracking for pickup)');
s += stageTag(528, '4  BILLING');
s += box(250, 502, 240, 58, ['Billing line is created', 'status Ready', 'job shows as Shipped'], 'bill');
s += box(536, 502, 200, 58, ['Scan to Ship', 'scanning the UPS label', 'confirms the box left']);
s += path_('M490 531 H534');
s += path_('M370 560 V586');
s += box(250, 588, 240, 44, ['Accounting export', 'downloaded from the Billing Log'], 'bill');
s += path_('M370 632 V658', true, true);
s += box(250, 660, 240, 44, ['Invoice', 'made outside TechFlow'], 'out', true);

// ---------- two shorter routes ----------
function chain(y, items) {
  let o = ''; const w = 160, gap = 32;
  items.forEach((it, i) => {
    const x = i * (w + gap);
    o += box(x, y, w, 66, it[0], it[1]);
    if (i < items.length - 1) o += path_(`M${x + w} ${y + 33} H${x + w + gap - 2}`);
  });
  return o;
}
let a = defs + chain(4, [
  [['Returned unit', 'checked in to', 'TRT Stock'], 'step'],
  [['Waits on the', 'Return to Stock tab', 'link and shock count'], 'step'],
  [['Return to stock', 'and bill', 'actual shock count needed'], 'step'],
  [['Billing line created', 'export shows the', 'clinic it came from'], 'bill'],
]);
let b = defs + chain(4, [
  [['Technician grabs', 'a unit from the', 'TRT Stock tab'], 'step'],
  [['Does the work', 'and completes it', 'no Final QC'], 'step'],
  [['Unit goes back', 'to TRT Stock', ''], 'step'],
  [['Billing line created', 'right away, not', 'charged (record)'], 'bill'],
]);

const STAGES = [
  ['1', 'Comes in', 'step', 'The unit arrives and is checked in with its serial number, clinic and app type.',
    ['<b>Check In + Mark Ready</b> puts it straight into the Ready Queue.', '<b>Needs Sorting</b> or <b>Credit Hold</b> keep it aside until it is cleared.']],
  ['2', 'Scheduled', 'step', 'TechFlow has no calendar or booked dates. Here, scheduled means the job is waiting in the Ready Queue, marked with its shipping priority (Overnight, 2-Day and so on), until a technician takes it.',
    ['Urgent units can be put on the <b>Important List</b> and assigned to a named technician.', 'Once taken, the job sits in that technician’s <b>Active Jobs</b>.']],
  ['3', 'Job done', 'qc', 'The technician records the work and picks an outcome. A clinic unit going out then goes to <b>Final QC</b>.',
    ['<b>Same unit, upgrade or replacement:</b> Final QC. A replacement serial has to be a unit in TRT Stock marked Ready.', '<b>Replacement for an app not here:</b> the job also shows under Awaiting Original Return until the clinic’s unit arrives.', '<b>If it fails</b> Final QC, it goes back to the technician with the reason.', '<b>If it passes</b>, it shows as Shipped. Scan to Ship then confirms the box left.']],
  ['4', 'Invoiced', 'bill', 'TechFlow does not create or send invoices. It creates a <b>billing line</b> for each job and gives accounting a spreadsheet export. The export has no prices. The invoice is made outside TechFlow.',
    ['<b>Clinic job:</b> the line is created when it passes Final QC.', '<b>Replacement:</b> billed once, on the clinic’s job, which carries both serial numbers.', '<b>Returned unit:</b> the line is created when <b>Return to stock and bill</b> is pressed.', '<b>Work on TRT Stock’s own units:</b> the line is created when the work is completed. It is not charged; it is kept as a record.', 'The export can also list unfinished work. Those rows read <b>IN PROGRESS</b>; billable rows read <b>READY</b>.']],
];
const stageHtml = STAGES.map((x, i) => `<div class="row">
  <div class="rail"><div class="node" style="background:${C[x[2]].fill};border-color:${C[x[2]].stroke}"><span>${x[0]}</span>${x[1]}</div>${i < STAGES.length - 1 ? '<div class="down"></div>' : ''}</div>
  <div class="txt"><p>${x[3]}</p><ul>${x[4].map((l) => '<li>' + l + '</li>').join('')}</ul></div></div>`).join('');

const key = (k, t) => `<span><i style="background:${C[k].fill};border-color:${C[k].stroke}"></i>${t}</span>`;
const legend = `<div class="legend">${key('step', 'step')}${key('qc', 'Final QC check')}${key('bill', 'billing')}<span><i class="dash"></i>side case, or outside TechFlow</span></div>`;

const html = `<!doctype html><html><head><meta charset="utf-8"><title>How a job moves through TechFlow</title><style>
@page{size:Letter;margin:0}
*{box-sizing:border-box}
body{margin:0;font-family:"Segoe UI",system-ui,sans-serif;color:#171a23;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{width:8.5in;height:11in;padding:40px;overflow:hidden;position:relative;break-after:page}
.page:last-child{break-after:auto}
h1{font-size:24px;margin:0 0 4px;letter-spacing:-.01em}
h2{font-size:15px;margin:22px 0 8px}
.sub{font-size:12px;color:#51576a;margin:0 0 22px}
.row{display:flex;gap:22px}
.rail{width:150px;display:flex;flex-direction:column;align-items:center;flex:none}
.node{width:150px;border:1.6px solid;border-radius:9px;padding:12px 8px;text-align:center;font-weight:700;font-size:15px}
.node span{display:block;font-size:11px;color:#51576a;font-weight:700}
.down{flex:1;width:2px;background:#454b61;position:relative;margin:4px 0 12px;min-height:22px}
.down:after{content:"";position:absolute;bottom:-9px;left:-5px;border:6px solid transparent;border-top:9px solid #454b61;border-bottom:0}
.txt{flex:1;padding-bottom:20px}
.txt p{margin:0 0 6px;font-size:12.5px;line-height:1.5}
.txt ul{margin:0;padding-left:17px;font-size:12px;line-height:1.5;color:#2d3242}
.txt li{margin-bottom:2px}
.legend{display:flex;gap:18px;font-size:11px;color:#333949;margin:0 0 12px;flex-wrap:wrap}
.legend i{display:inline-block;width:12px;height:12px;border:1.4px solid;border-radius:3px;margin-right:6px;vertical-align:-2px}
.legend i.dash{border:1.4px dashed #6b7185}
svg{display:block;width:100%;height:auto;font-family:inherit}
.num{position:absolute;bottom:18px;right:40px;font-size:10px;color:#6b7185}
</style></head><body>
<section class="page">
<h1>How a job moves through TechFlow</h1>
<p class="sub">Comes in, scheduled, job done, invoiced. What happens at each step, as the system works on 11/30/2026.</p>
${stageHtml}
<div class="num">1 of 3</div>
</section>
<section class="page">
<h1>Diagram: a clinic’s unit, from arrival to invoice</h1>
<p class="sub">Follow the arrows from the top.</p>
${legend}
<svg viewBox="-2 0 740 710" role="img" aria-label="A clinic unit is checked in, waits in the Ready Queue, is worked by a technician, passes Final QC, gets a billing line, is exported and is invoiced outside TechFlow">${s}</svg>
<div class="num">2 of 3</div>
</section>
<section class="page">
<h1>Diagram: the two shorter routes</h1>
<p class="sub">Neither of these goes through Final QC.</p>
${legend}
<h2>A returned unit going into TRT Stock (check-in desk)</h2>
<svg viewBox="-2 0 740 76" role="img" aria-label="Returned unit is checked in to TRT Stock, waits, is billed with Return to stock and bill, and the export shows the clinic it came from">${a}</svg>
<h2>Work on a unit TRT Stock already owns</h2>
<svg viewBox="-2 0 740 76" role="img" aria-label="Technician grabs a stock unit, completes the work, it returns to TRT Stock and a zero dollar billing line is created">${b}</svg>
<p style="font-size:12px;line-height:1.55;margin:18px 0 0;color:#2d3242">If a unit from TRT Stock is later sent to a clinic as a replacement, it goes out through the clinic job on page 2, including Final QC.</p>
<div class="num">3 of 3</div>
</section>
</body></html>`;

const htmlFile = path.join(OUT, 'TechFlow-job-flow.html');
const pdfFile = path.join(OUT, 'TechFlow-job-flow.pdf');
fs.writeFileSync(htmlFile, html);
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await br.newPage({ viewport: { width: 816, height: 1056 }, deviceScaleFactor: 2 });
  await pg.goto('file:///' + htmlFile.split(path.sep).join('/'), { waitUntil: 'load' });
  await pg.waitForTimeout(500);
  // fail loudly if a page overflows or a diagram label is wider than the drawing
  const problems = await pg.evaluate(() => {
    const out = [];
    document.querySelectorAll('.page').forEach((p, i) => {
      const top = p.getBoundingClientRect().top;
      const low = Math.max(...[...p.querySelectorAll('.row,svg,p,h2')].map((e) => e.getBoundingClientRect().bottom - top));
      if (low > 1030) out.push('page ' + (i + 1) + ' overflows: ' + Math.round(low));
    });
    document.querySelectorAll('svg').forEach((v, i) => {
      const rects = [...v.querySelectorAll('rect')].map((r) => r.getBBox());
      v.querySelectorAll('text').forEach((t) => {
        const b = t.getBBox(), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
        const home = rects.find((r) => cx > r.x && cx < r.x + r.width && cy > r.y && cy < r.y + r.height);
        if (home && (b.x < home.x + 2 || b.x + b.width > home.x + home.width - 2)) out.push('svg ' + i + ' text spills its box: ' + t.textContent);
        if (!home && rects.some((r) => b.x < r.x + r.width && b.x + b.width > r.x && b.y < r.y + r.height && b.y + b.height > r.y)) out.push('svg ' + i + ' label touches a box: ' + t.textContent);
        if (b.x + b.width > 738) out.push('svg ' + i + ' off the edge: ' + t.textContent);
      });
    });
    return out;
  });
  if (problems.length) console.log(problems.join('\n'));
  const shots = await pg.$$('.page');
  for (let i = 0; i < shots.length; i++) await shots[i].screenshot({ path: path.join(env.tmpDir || require('os').tmpdir(), 'flow-p' + (i + 1) + '.png') });
  await pg.pdf({ path: pdfFile, printBackground: true, preferCSSPageSize: true });
  await br.close();
  const pages = (fs.readFileSync(pdfFile, 'latin1').match(/\/Type\s*\/Page(?!s)/g) || []).length;
  console.log('PDF pages:', pages, '|', pdfFile, '|', problems.length, 'layout problems');
})();

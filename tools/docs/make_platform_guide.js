// Builds the complete TechFlow flow guide from ONE content list, twice: a PDF (for the client) and docs/PLATFORM_FLOWS.md (for people and AI tools reading the repo).
// Run: node tools/docs/make_platform_guide.js
// Source of the content: every screen and tab opened per role in a real browser with saving blocked, plus index.html and the live billing triggers, on 11/30/2026. Re-check before re-issuing.
const fs = require('fs'), path = require('path'), os = require('os');
const env = require('../lib/env');
const OUT = path.join(os.homedir(), 'Desktop', 'TechFlow flow diagram');
const MD = path.resolve(__dirname, '../../docs/PLATFORM_FLOWS.md');
const DATE = '11/30/2026';

const P = (t) => ({ p: t });
const L = (...i) => ({ ul: i });
const H = (t) => ({ h3: t });
const T = (head, ...rows) => ({ table: [head, ...rows] });
const CHAIN = (caption, ...steps) => ({ chain: steps, caption });
const SPLIT = (caption, from, ...to) => ({ split: { from, to }, caption });
const s = (title, sub = '', kind = 'step') => ({ title, sub, kind });
const qc = (t, sub = '') => s(t, sub, 'qc');
const bill = (t, sub = '') => s(t, sub, 'bill');
const side = (t, sub = '') => s(t, sub, 'side');

const SECTIONS = [
  { title: 'The whole journey on one page', body: [
    CHAIN('A clinic’s unit, start to finish', s('Comes in', 'checked in'), s('Scheduled', 'waits in Ready Queue'), s('Worked on', 'in Active Jobs'), qc('Final QC', 'pass or fail'), bill('Billing line', 'created on pass'), s('Shipped', 'Scan to Ship confirms'), bill('Export', 'to accounting'), side('Invoice', 'outside TechFlow')),
    P('TechFlow has **no calendar**. “Scheduled” means the job waits in the Ready Queue with its shipping priority until a technician takes it. TechFlow also **does not create invoices**. It creates billing lines and an accounting export with no prices.'),
  ] },
  { title: 'Signing in and out', body: [
    P('Signing in has two steps: the **computer** signs in, then the **person** does. Work is recorded under the person, not the computer.'),
    CHAIN('Sign-in', s('Computer signs in', 'Microsoft, email link or device password'), s('Pick your name', 'Sign in with technician password'), s('Type your password', 'your own'), s('TechFlow opens', 'menu matches your role')),
    L('**Sign in with Microsoft**, or **Sign in with email link**: only @softwavetrt.com addresses. The email link screen also has a password option for a screen that cannot open email, such as the TV.',
      '**Forgot password** on that password option sends a reset email. The link opens **Set a new password**.',
      'If the computer has not been signed in yet, picking a name shows a message that an admin must sign in once with Microsoft or an email link.',
      '**Wrong personal password:** the screen counts down the attempts. After five it says **Too many attempts. Contact your admin.**',
      'An admin sets and resets personal passwords on the **Team** screen. A few sensitive actions ask for a password again.',
      '**View-only accounts** (people outside the company) sign in with their own email and password, skip the name list, and can only read. The database enforces this.',
      '**Sign out:** click your name at the bottom of the side menu.',
      '**Updates:** TechFlow checks for a new version every few minutes. The Live Room screen reloads itself; other screens only tell you, so a half-filled form is not lost.'),
  ] },
  { title: 'Who can do what', body: [
    P('Each person has a role plus optional switches. The switches follow the job, so they can be ticked for whoever is covering.'),
    T(['Switch on the Team screen', 'What it gives'],
      ['Can perform Final QC + create billing entries', 'Final QC queue and billing lines. Electrical safety testing too, unless the person is on the intake desk.'],
      ['Intake desk', 'Check-In, Credit Hold, sorting and editing units, and Edit in place of Grab. No electrical safety test.'],
      ['Staging and shipping only', 'Box and ship work with Scan to Ship. No Final QC and no Recharge Sheet.'],
      ['View Only', 'Can look at everything on their screens and change nothing.']),
    L('**Flag Priority** button: admins and Customer Service.', '**Return to Stock** check-in and billing: admins and the intake desk.', '**Void or correct** from the Billing Log: admins and the billing role.'),
    H('Side menus as seen on ' + DATE),
    P('Menus can differ person by person, because **Tab access** on the Team screen can hide or add tabs. The top bar shows five main places, and **More** has the rest.'),
    T(['Who', 'Menu'],
      ['Admin, and the check-in desk', 'KPI Dashboard, KPI History, Live Room, My Work, Important List, Tech Activity, Recharge Sheet, Scan to Ship, Waiting on Carts, Waiting on Replacements, Lookup, Client History, Billing Log, Voids & Corrections, Audit Log, Admin Panel, Team'],
      ['Technician (one example)', 'Live Room, My Work, Recharge Sheet, Waiting on Replacements, Client History, Billing Log, Voids & Corrections, Audit Log, Lookup'],
      ['Final QC (one example)', 'Live Room, Important List, Recharge Sheet, Scan to Ship, Waiting on Carts, Waiting on Replacements, Lookup, Client History, Billing Log, Voids & Corrections, Audit Log, Final QC Queue, Tech Activity'],
      ['Shipping (one example)', 'Live Room, Important List, Scan to Ship, Waiting on Replacements, Lookup, Client History, Billing Log, Voids & Corrections, Audit Log, Final QC Queue (Important List and activity only)'],
      ['Customer Service (one example)', 'Live Room, Important List, Lookup, Client History, Waiting on Replacements, Recharge Sheet, Audit Log']),
    P('Tickets and the old Repair / MTS Log are still in the system but were not in any of these menus.'),
  ] },
  { title: 'Check-in (Taylor and the check-in desk)', body: [
    P('The form is on **My Work** (check-in desk) and on the **Admin Panel**.'),
    P('**Fields:** App Type, Applicator Serial (or “App SN unknown” with a reason), SWID and Clinic (fill in automatically when known), Doctor Name, Clinic Email, Priority, Date of Arrival, Cartridges Received, Customer Reported Shock %, Manufacturing Date, Check-In Notes, Provider Form Link.'),
    P('**Required:** a serial or the reason it is unknown. Doctor name and a valid clinic email are required except for the TRT Stock button and a new unit back from MTS. A provider link, if typed, must start with https://. TRT Stock units get priority N/A.'),
    H('Warnings that can appear'),
    L('The serial does not look like a real one, or does not match the app type.', '**Different Clinic Than Last Time**: go back and check, or confirm.', '**On Credit Hold** notice for that clinic.', '**Already in the Ready Queue**.', 'The unit passed Final QC for a clinic but was never confirmed shipped. Checking it in needs a confirmation, and the note records it.'),
    SPLIT('The six check-in buttons', s('Check-in form'), s('Mark Ready', 'to Ready Queue'), side('Needs Sorting', 'decide later'), side('Credit Hold', 'wait for clearance'), side('Out of Order', 'not workable'), s('TRT Stock', 'asks: replaced already?'), s('From MTS', 'new app or repair?')),
    L('**TRT Stock** can wait for billing. The unit appears in the **Return to Stock** section under the form. There you add the provider link and shock counts, then press **Return to stock and bill**. The actual shock count is required and it always asks before billing. **Bill later** hides it from that section for now; it is not billed.',
      '**From MTS, new app:** goes to Held Units, Returned from MTS, to be sorted. Not billed. **From MTS, repair:** goes to TRT Stock under Needs Work.',
      '**Needs Sorting** units can be re-sorted into work, Ready Queue, TRT Stock, Out of Order or Credit Hold. When the intake desk sorts a unit into work, it waits unclaimed in the Ready Queue.',
      '**Edit unit details** (pencil): clinic, doctor, email, SWID, serial, notes, provider link, TRT Stock status, and **Move to**.',
      '**Import Queue from Excel** loads queue rows from a spreadsheet.'),
  ] },
  { title: 'My Work: the technician’s screen', body: [
    P('My Work opens on a **Summary** page. **Open workstation** shows the tabs below.'),
    T(['Tab', 'What it is for'],
      ['Ready Queue', 'Work waiting to be taken, sorted by priority, with app type filters. **Grab** takes a job. Some jobs first ask you to check the serial in your hand. The intake desk gets **Edit** and sorting buttons instead.'],
      ['My Active Jobs', 'Your open jobs, the Important box, your replacements, and your TRT Stock, To MTS, Credit Hold and Out of Order lists. **?FAQ** explains the outcomes.'],
      ['My History', 'What you worked on, including everything sent to Final QC, with filters by work type.'],
      ['Important List', 'Flagged urgent work (its own section below).'],
      ['TRT Stock', 'The stock units in the building (its own section below).'],
      ['Waiting on Replacements', 'Jobs waiting for a replacement unit.'],
      ['+ Ad-Hoc Entry', 'Start a job that was never checked in, then work it right away.'],
      ['Waiting on Carts', 'Admins, Final QC and the check-in desk: finished units waiting for cartridges.'],
      ['Confirmed Shipped', 'Units confirmed as having left, with tracking, time and who confirmed.'],
      ['Recharge Drafts', 'Recharge sheets still to be filled, and your history.']),
    P('The bell on My Work lists notifications about your work.'),
    H('Ad-Hoc Entry'),
    L('Asks for app type, serial (or unknown), clinic, doctor, priority, shock counts, arrival condition, work performed, outcome, parts, notes and provider link.', 'If that serial is already open somewhere, TechFlow says where it is and how to get to it.', 'It warns about Credit Hold, and asks before continuing without a provider form link.'),
    H('Buttons on an active job'),
    L('**Save Update**: saves without finishing.', '**Return to Ready Queue** or **Put Back**: gives the job back.', '**Delete this job**: only your own active job, and you type to confirm. A job already serviced and billed is only cleared from your list; the record stays.', '**Service completed: waiting on carts**: parks a finished unit until cartridges are ready.', '**Don’t Have It Yet**: no replacement serial yet. The job moves to My Replacements; **Add Replacement SN** brings it forward.'),
  ] },
  { title: 'Finishing a job: outcomes', body: [
    P('The technician picks **Work Performed** and an **Outcome**. The main button’s name changes to match.'),
    SPLIT('A clinic’s unit', s('Clinic job'), s('Return Same Unit', 'to Final QC'), s('Replacement', 'to Final QC'), s('App Not Here', 'replacement sent'), s('Upgrade', 'to Final QC'), side('Scrap', 'Terrence approves')),
    SPLIT('A TRT Stock job', s('TRT Stock job'), bill('Service complete', 'back to stock, line made'), s('Waiting on parts', 'to Needs Work'), s('Upgrade'), side('Scrap', 'Terrence approves')),
    H('What TechFlow insists on before sending a job on'),
    L('A serial number, a Work Performed choice and an Outcome.', '**Refurb, or Repair + Refurb:** actual shock count, El_Pos, outgoing shock count and reference drive levels 11-16.', '**Repair:** a replaced part other than the electrode.', '**Scrap:** a note.', '**Replacement:** the serial must be a TRT Stock unit marked Ready, with its app type picked. If it goes to another clinic, name that clinic.'),
    L('**Replacement for App Not Here:** the job also shows under **Awaiting Original Return** until the clinic’s unit arrives.', '**New App / Used App** (from the Important List): Work Performed is None and the Outcome is locked.', '**Send to MTS** and **Return to TRT Stock** are no longer offered on new clinic jobs. Older jobs that already have them still open.', 'Scrapping by itself creates no billing line. A replacement can be named and goes out as its own step.'),
  ] },
  { title: 'Final QC (Leithan)', body: [
    CHAIN('Final QC', s('Unit in the queue', 'on the Final QC rack'), qc('Check it', 'View Details'), qc('Pass', 'Final + Bill'), bill('Billing line', 'status Ready'), s('Shipped', 'then Scan to Ship')),
    L('**Pass** asks for shipping method (UPS Next Day Air Early, Next Day Air, Next Day Air Saver, 2nd Day Air, Ground, 3 Day Select, Saturday Delivery, or Pickup), cartridges, and tracking number (not for Pickup). The tracking format is checked unless **Other, not a UPS label** is ticked. Notes are optional.',
      '**Electrical safety:** for a refurb, someone with electrical safety access must complete and sign it before the unit can be confirmed. Those readings go on the recharge sheet.',
      'A Return to Stock or TRT Stock unit that passes goes into stock instead of showing as shipped.',
      '**Waiting on carts:** moves a unit that is not at the rack yet to Waiting on Carts. From there: **Send to Final QC** or back to **Active Jobs**.',
      'The screen also has Your Final QC History, Overnight Shipments, Billed Today & Yesterday, the Important List and an activity feed.'),
    SPLIT('Fail: pick a category and give a reason', qc('Fail'), s('Functional', 'back to technician'), s('Cosmetic', 'back to technician'), s('Typo', 'fix the serial'), side('Send back', 'not counted as a fail')),
    P('A Typo fix is refused if the corrected serial is already on another open job.'),
  ] },
  { title: 'Shipping', body: [
    P('“Shipped” on its own does not prove a unit left, because TechFlow also uses it for some internal records. A **tracking number or a Scan to Ship confirmation** is the proof.'),
    L('**Scan to Ship:** scan or type the UPS label’s tracking number, then **Verify Shipment**. Every unit on that tracking number is confirmed together. A repeat scan says it was already confirmed; an unknown number is reported.',
      '**Awaiting Confirmation:** tick shipped units that have tracking, or are pickups, and press **Confirm selected**. The audit log records it as manual.',
      '**Confirmed Shipments:** the list of what has been confirmed. Pickups read “Picked up”.',
      '**Pending Tracking #** (Billing Log): entering a number saves it on the billing line and marks the job shipped.'),
  ] },
  { title: 'Billing and the accounting export', body: [
    T(['When', 'Billing line'],
      ['Clinic job passes Final QC', 'Created, Ready.'],
      ['Replacement', 'Billed once, on the clinic’s job, which carries both serial numbers. Sending the replacement unit is not a second charge.'],
      ['Returned unit: Return to stock and bill', 'Created when pressed. The export shows the clinic it came from.'],
      ['TRT Stock’s own unit, work completed', 'Created right away. Not charged; kept as a record. No Final QC.']),
    CHAIN('From billing line to invoice', bill('Billing line'), bill('Billing Log', 'review'), bill('Accounting export', 'spreadsheet file'), side('Invoice', 'outside TechFlow')),
    L('**Billing Log** shows: Billing Export Diagnostics for a chosen day (work completed, passed QC, billed, shipped, verified, exported), all billing records, Return to Stock history, Pending Tracking and SWID coverage.',
      '**Accounting Export:** choose dates, whether the date means Final QC pass or work completed, and a status filter. Unfinished work reads **IN PROGRESS**; billable work reads **READY**.',
      '**Today’s export (QC pass, Ready):** one click. Before 5 pm New York time it asks you to type confirm. A 5 pm reminder banner can be switched on for a computer.',
      '**Full CSV** is also available. Every accounting export is recorded.'),
  ] },
  { title: 'TRT Stock and replacements', body: [
    CHAIN('A stock unit’s life', s('Enters stock', 'check-in or return'), side('Needs Work', 'review first'), s('Grab', 'inspect and service'), s('Ready', 'can be a replacement'), qc('Final QC', 'when it goes to a clinic'), s('Leaves the list', 'used or shipped')),
    L('The tab shows **Needs Work/Review**, **Ready**, **Scrap** and **All**, with Details, Grab, Edit and a “Return to Stock only” filter.', 'Only units in the building are listed. A unit leaves once it is used as a replacement or ships.', 'Only **Ready** units can be picked as a replacement.', '**Waiting on Replacements:** search by serial or clinic, then **Pick up & add SN** to take the job over. Your own are under My Replacements. Admins and the check-in desk can also **Move to Important** or **Delete**; delete offers to link the job to its replacement, and nothing is voided.', 'A returned clinic unit can record which serial already replaced it.'),
  ] },
  { title: 'Important List and Flag Priority', body: [
    CHAIN('An urgent request', s('Flag Priority', 'Customer Service or admin'), s('On the list', 'unassigned'), s('Claim or assign', 'a technician'), s('In Active Jobs', 'highlighted red'), qc('Final QC'), s('Shipped', 'or picked up')),
    P('**Reasons:** Here, Replacing App Here, Replacing App Not Here, New Applicator, Used Applicator, Replacing Applicator Lost in Transit, Carts.'),
    P('**Details:** clinic or SWID, app type and serial (a box covers an unknown serial), whether it is here, cartridges, shipping address, priority (Overnight, Early AM Overnight, 2-Day, Saturday Delivery, Pickup) and a note.'),
    L('**Claim** takes an entry. If the unit is not here yet, the job is created in your Active Jobs. When an admin assigns a technician to a New, Used or not-here entry, the job is created for them.', '**Add to active jobs** appears when your assigned entry has no job yet. It takes the checked-in unit, links your existing job, grabs the matching stock unit for a Replacing entry, or creates the job.', '**Status:** Assigned, In progress, Failed QC being fixed, Waiting for Final QC, Passed Final QC, Shipped or Picked up.', 'Finished entries move to **History: Handled**.'),
  ] },
  { title: 'Units on hold', body: [
    T(['List', 'Meaning'],
      ['Needs Sorting', 'Checked in; the next step is not decided.'],
      ['Backlog / Held Units', 'Set aside, for example while waiting on a replacement.'],
      ['Credit Hold', 'Waiting for the clinic to be cleared.'],
      ['Out of Order', 'Not workable now, or scrapped.'],
      ['TRT Stock', 'Company stock.'],
      ['To MTS / Returned from MTS', 'Older jobs sent to the manufacturer, and units that came back.']),
    P('From these lists a unit can go back to Active Jobs or move to another hold, depending on your permissions.'),
  ] },
  { title: 'Recharge Sheet', body: [
    CHAIN('Making a sheet', s('Open the form', 'or a draft'), s('Fill sections'), qc('Electrical safety', 'where required'), s('Sign', 'electronically'), s('Confirm', 'check serial and file name'), s('PDF', 'saved in history')),
    L('Sections: Customer, Electrode, Cartridge (can be marked N/A), Technician, Shipping, Function Check, Electrical Safety (section 10 on the paper form), Electronic Sign-Off, Full Reference Drive (section 12) and Compliance Items.', 'Presets can be saved and loaded. A job serial can be linked for billing.', 'Past sheets can be opened, edited and downloaded again.'),
  ] },
  { title: 'Finding and fixing records', body: [
    T(['Screen', 'What it does'],
      ['Lookup', 'Search a serial or clinic. Shows every record, including when the unit went out as a replacement, and its movement history.'],
      ['Client History', 'Search by serial, clinic, doctor or SWID. Filters by work type, grid view, column and full screen options, Export CSV.'],
      ['Merge Ticket', 'Joins two records for the same work. Needs a reason. The history stays visible.'],
      ['Voids & Corrections', '**Void** removes a wrong or duplicate entry from active use; it stays visible, marked void, with reason and notes. **Correction** adds a new record showing the old value, new value and reason.'],
      ['Audit Log', 'Who did what and when. Filters for QC, work orders, shipments, MTS, billing, voids and system, with monthly, date range, CSV and PDF downloads. It cannot be edited.']),
    P('Nothing is silently erased. Mistakes are voided or corrected so the trail stays.'),
  ] },
  { title: 'Live Room, KPIs and Tech Activity', body: [
    L('**Live Room:** the floor screen, by Day, Week or Month: priority alerts, failed QC rework, operational notices and the service order feed. **+ Post** adds a shop announcement with a type, title, details, priority and how long it stays up.',
      '**KPI Dashboard:** daily or weekly throughput and parts, first pass yield and QC results, backlog and a production calendar.',
      '**KPI History:** by quarter, month or week: received, completed, average wait, repair, first pass yield, turnaround and backlog.',
      '**Tech Activity:** what each technician did on a chosen day.'),
    H('What the numbers mean'),
    L('**Wait:** check-in to grabbed. **Repair:** grabbed to work completed. **Turnaround:** check-in to work completed. All in business days.', 'The Live Room “Avg Turn Around” tile is different: arrival to ship date, last 90 days, calendar days.', '**First pass yield:** shipped without ever failing Final QC, out of all units that went through QC.', '**Current backlog:** Checked In, TRT Stock, Needs Sorting and Credit Hold. **Customer backlog:** Checked In only. **Total:** Checked In, TRT Stock not yet refurbished, and Needs Sorting.', '**Shop day:** ends at 5 pm US Eastern. Weekends count as Monday.'),
  ] },
  { title: 'Team management (admins)', body: [
    L('**+ Add Team Member:** full name, role (Technician, Admin, Billing / Final QC, Customer Service), password, active or inactive, and the permission switches. The same panel edits a person.', '**Tab access (Who sees which tabs):** tick or untick menu tabs per person. Only an access manager can change it. It controls the menu only; it is not a security lock.', '**View-only access:** add someone outside the company who can look and change nothing.', 'The screen also has the Parts Replaced / Reason list used in the job forms, where entries can be added.'),
  ] },
];

// ---------- diagrams ----------
const C = { step: ['#edf2fd', '#2c5bc7'], qc: ['#fdf0d5', '#a86a00'], bill: ['#e2f3ea', '#11724a'], side: ['#ffffff', '#6b7185'] };
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function wrap(t, max) { const out = []; let line = ''; for (const w of String(t).split(' ')) { if (line && (line + ' ' + w).length > max) { out.push(line); line = w; } else line = line ? line + ' ' + w : w; } if (line) out.push(line); return out; }
function node(x, y, w, h, n) {
  const max = Math.floor((w - 10) / 6.3);
  const lines = wrap(n.title, max).map((t) => [t, 1]).concat(n.sub ? wrap(n.sub, Math.floor((w - 10) / 5.5)).map((t) => [t, 0]) : []);
  const top = y + h / 2 - ((lines.length - 1) * 13) / 2 + 4;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7" fill="${C[n.kind][0]}" stroke="${C[n.kind][1]}" stroke-width="1.3"${n.kind === 'side' ? ' stroke-dasharray="5 4"' : ''}/>` +
    lines.map((l, i) => `<text x="${x + w / 2}" y="${top + i * 13}" text-anchor="middle" font-size="${l[1] ? 11 : 10}" font-weight="${l[1] ? 700 : 400}" fill="#171a23">${esc(l[0])}</text>`).join('');
}
let mid = 0;
const defs = (id) => `<defs><marker id="${id}" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#454b61"/></marker></defs>`;
const ln = (d, id) => `<path d="${d}" fill="none" stroke="#454b61" stroke-width="1.4"${id ? ` marker-end="url(#${id})"` : ''}/>`;
function chainSvg(steps) {
  const id = 'a' + (++mid), per = steps.length <= 4 ? steps.length : (steps.length <= 6 ? 3 : 4), W = 700, gap = 28, w = Math.floor((W - gap * (per - 1)) / per), h = 62, rowGap = 26;
  let o = defs(id); const rows = Math.ceil(steps.length / per);
  steps.forEach((n, i) => {
    const r = Math.floor(i / per), c = i % per, x = c * (w + gap), y = 2 + r * (h + rowGap);
    o += node(x, y, w, h, n);
    if (i < steps.length - 1) {
      if (c < per - 1) o += ln(`M${x + w} ${y + h / 2} H${x + w + gap - 1}`, id);
      else o += ln(`M${x + w / 2} ${y + h} V${y + h + rowGap / 2} H${w / 2} V${y + h + rowGap - 1}`, id);
    }
  });
  return `<svg viewBox="-2 0 704 ${rows * (h + rowGap) - rowGap + 4}">${o}</svg>`;
}
function splitSvg(from, to) {
  const id = 'a' + (++mid), W = 700, gap = 10, n = to.length, w = Math.floor((W - gap * (n - 1)) / n);
  let o = defs(id) + node(250, 2, 200, 42, from) + ln('M350 44 V60') + ln(`M${w / 2} 60 H${(n - 1) * (w + gap) + w / 2}`);
  to.forEach((t, i) => { const x = i * (w + gap); o += ln(`M${x + w / 2} 60 V81`, id) + node(x, 82, w, 72, t); });
  return `<svg viewBox="-2 0 704 158">${o}</svg>`;
}

// ---------- the two outputs ----------
const rich = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
function blockHtml(b) {
  if (b.p) return `<p>${rich(b.p)}</p>`;
  if (b.h3) return `<h3>${rich(b.h3)}</h3>`;
  if (b.ul) return `<ul>${b.ul.map((i) => `<li>${rich(i)}</li>`).join('')}</ul>`;
  if (b.table) return `<table><thead><tr>${b.table[0].map((c) => `<th>${rich(c)}</th>`).join('')}</tr></thead><tbody>${b.table.slice(1).map((r) => `<tr>${r.map((c) => `<td>${rich(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  if (b.chain) return `<figure><figcaption>Diagram: ${rich(b.caption)}</figcaption>${chainSvg(b.chain)}</figure>`;
  return `<figure><figcaption>Diagram: ${rich(b.caption)}</figcaption>${splitSvg(b.split.from, b.split.to)}</figure>`;
}
const step = (n) => n.title + (n.sub ? ' (' + n.sub + ')' : '');
function blockMd(b) {
  if (b.p) return b.p;
  if (b.h3) return '### ' + b.h3;
  if (b.ul) return b.ul.map((i) => '- ' + i).join('\n');
  if (b.table) return ['| ' + b.table[0].join(' | ') + ' |', '|' + b.table[0].map(() => '---').join('|') + '|', ...b.table.slice(1).map((r) => '| ' + r.join(' | ') + ' |')].join('\n');
  if (b.chain) return `**Flow: ${b.caption}.** ` + b.chain.map(step).join(' → ');
  return `**Flow: ${b.caption}.** From ${step(b.split.from)}, one of: ` + b.split.to.map(step).join('; ') + '.';
}
const intro = `Every screen and flow in TechFlow, as the system works on ${DATE}: sign-in, each role, check-in, technician work, Final QC, shipping, billing and records. It was written from the program itself and by opening the screens for each kind of user with saving switched off. A few rules depend on a person’s permissions, so one screen can look a little different from person to person.`;
const key = (k, t) => `<span><i style="background:${C[k][0]};border:1.4px ${k === 'side' ? 'dashed' : 'solid'} ${C[k][1]}"></i>${t}</span>`;
const html = `<!doctype html><html><head><meta charset="utf-8"><title>TechFlow: complete flow guide</title><style>
*{box-sizing:border-box}body{margin:0;font-family:"Segoe UI",system-ui,sans-serif;color:#171a23;font-size:11.5px;line-height:1.5;-webkit-print-color-adjust:exact;print-color-adjust:exact;width:720px}
h1{font-size:24px;margin:0 0 6px}h2{font-size:16px;margin:20px 0 8px;padding-bottom:4px;border-bottom:2px solid #2c5bc7;break-after:avoid}h3{font-size:12.5px;margin:12px 0 4px;break-after:avoid}
p{margin:0 0 7px}ul{margin:0 0 8px;padding-left:17px}li{margin-bottom:3px;break-inside:avoid}
table{width:100%;border-collapse:collapse;margin:4px 0 10px}th,td{border:1px solid #cfd4e2;padding:4px 7px;text-align:left;vertical-align:top}th{background:#edf2fd}tr{break-inside:avoid}td:first-child{width:27%;font-weight:600}thead{display:table-header-group}
figure{margin:6px 0 12px;break-inside:avoid}figcaption{font-weight:700;font-size:11px;color:#2c5bc7;margin-bottom:5px}svg{display:block;width:100%;height:auto;font-family:inherit}
.legend{display:flex;gap:16px;margin:8px 0 6px}.legend i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:5px;vertical-align:-2px}
.toc{columns:2;margin:10px 0 4px;padding-left:20px}
</style></head><body>
<h1>TechFlow: complete flow guide</h1><p>${esc(intro)}</p>
<div class="legend">${key('step', 'step')}${key('qc', 'a check')}${key('bill', 'billing')}${key('side', 'side case or outside TechFlow')}</div>
<ol class="toc">${SECTIONS.map((x) => `<li>${esc(x.title)}</li>`).join('')}</ol>
${SECTIONS.map((x, i) => `<section><h2>${i + 1}. ${esc(x.title)}</h2>${x.body.map(blockHtml).join('')}</section>`).join('')}
</body></html>`;
const md = `# TechFlow: every flow in the platform\n\n*Generated by \`node tools/docs/make_platform_guide.js\`; edit that file, not this one.* ${intro}\n\nWhere this and the code disagree, the code is right. For what is live right now see [RELEASES.md](RELEASES.md).\n\n` +
  SECTIONS.map((x, i) => `## ${i + 1}. ${x.title}\n\n` + x.body.map(blockMd).join('\n\n')).join('\n\n') + '\n';

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(MD, md);
const htmlFile = path.join(OUT, 'TechFlow-complete-guide.html'), pdfFile = path.join(OUT, 'TechFlow-complete-guide.pdf');
fs.writeFileSync(htmlFile, html);
(async () => {
  const br = await env.playwright.chromium.launch({ executablePath: env.chromiumExe });
  const pg = await br.newPage({ viewport: { width: 720, height: 960 }, deviceScaleFactor: 1.6 });
  await pg.goto('file:///' + htmlFile.split(path.sep).join('/'), { waitUntil: 'load' });
  const problems = await pg.evaluate(() => {
    const out = [];
    document.querySelectorAll('svg').forEach((v, i) => {
      const rects = [...v.querySelectorAll('rect')].map((r) => r.getBBox());
      v.querySelectorAll('text').forEach((t) => {
        const b = t.getBBox(), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
        const r = rects.find((q) => cx > q.x && cx < q.x + q.width && cy > q.y && cy < q.y + q.height);
        if (!r || b.x < r.x + 1 || b.x + b.width > r.x + r.width - 1 || b.y < r.y || b.y + b.height > r.y + r.height) out.push('diagram ' + (i + 1) + ': ' + t.textContent);
      });
    });
    if (document.body.scrollWidth > 722) out.push('page too wide: ' + document.body.scrollWidth);
    return out;
  });
  console.log(problems.length ? problems.join('\n') : 'every diagram label sits inside its box');
  await pg.pdf({ path: pdfFile, format: 'Letter', printBackground: true, margin: { top: '0.55in', bottom: '0.65in', left: '0.5in', right: '0.5in' }, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="width:100%;font-size:8px;color:#6b7185;text-align:center">TechFlow flow guide · page <span class="pageNumber"></span> of <span class="totalPages"></span></div>' });
  await br.close();
  console.log('PDF pages:', (fs.readFileSync(pdfFile, 'latin1').match(/\/Type\s*\/Page(?!s)/g) || []).length, '|', pdfFile, '\nMarkdown:', MD);
})();

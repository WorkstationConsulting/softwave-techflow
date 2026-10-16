// Report for Isaac: Final QC and September billing cross-check (Word document)
const fs = require('fs');
const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, LevelFormat, Footer, PageNumber } = require('docx');
const OUT = require('path').join(require('os').tmpdir(), 'Final QC and September billing report.docx');

const FONT = 'Calibri';
const p = (text, o = {}) => new Paragraph({ spacing: { after: o.after ?? 120, line: 276 }, alignment: o.align, children: Array.isArray(text) ? text : [new TextRun({ text, font: FONT, size: 22, bold: o.bold, italics: o.italics })] });
const run = (text, o = {}) => new TextRun({ text, font: FONT, size: 22, bold: o.bold, italics: o.italics });
const h = (text) => new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 280, after: 100 }, children: [new TextRun({ text, font: FONT, size: 28, bold: true, color: '1F3A6E' })] });
const bullet = (parts) => new Paragraph({ numbering: { reference: 'bul', level: 0 }, spacing: { after: 70, line: 270 }, children: Array.isArray(parts) ? parts : [run(parts)] });
const b = (t) => run(t, { bold: true });

const children = [
  new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: 'Final QC and September billing: what the records show', font: FONT, size: 38, bold: true, color: '14224A' })] }),
  p('Prepared October 5, 2026, for Isaac. Read from the live database on the evening of October 5 (about 6:50 PM Eastern). These numbers move as people work, so they will be slightly different tomorrow.', { italics: true, after: 200 }),

  h('The short version'),
  bullet([run('Final QC shows '), b('68 units'), run(' right now. It showed 74 earlier today.')]),
  bullet([b('7 of the 68 are already billed'), run('. Four have their own billing line already. Three are real duplicates of another ticket that was already billed.')]),
  bullet([b('3 more look like duplicates but are not'), run('. The other line is the unit\u2019s separate $0 TRT Stock line, and the clinic\u2019s replacement still needs its own line when it passes.')]),
  bullet([b('The other 58 are not billed anywhere'), run('. For 19 of them the work was finished in September. For 39 it was finished in October.')]),
  p('So about one in ten of the units in Final QC is already billed, not half. Most of the queue is real work waiting for Leithan.', { after: 80 }),

  h('How I checked'),
  p('I loaded the live site\u2019s own code with the real records, so the list is exactly what Leithan sees. I then compared every unit with the billing records two ways: by its own ticket number, and by its serial number across other tickets. \u201CSeptember\u201D means a billing line created between September 1 and September 30, Eastern time. I also ran the app\u2019s own Accounting Export for those dates, by Final QC pass date, which gives 691 rows.'),
  p('The database marks 104 tickets as waiting for Final QC. The screen shows 68 because it already hides tickets that are the stock side of a replacement, or whose replacement has already shipped.'),

  h('Already billed: do not bill these again (7)'),
  bullet([b('SW-2985'), run(', Scenic City Clinic, OP155002684. It has a TRT Stock service line from October 1, although the work finished October 5. It was probably put in TRT Stock first. Worth a look.')]),
  bullet([b('SW-2803'), run(', Step Ahead Podiatry, OP155003958 (return to stock). Own TRT Stock line, billed September 25.')]),
  bullet([b('SW-2944'), run(', TRT Stock, OP155S007945. Own line, billed September 30.')]),
  bullet([b('SW-2806'), run(', TRT Stock, OP155003956. Own line, billed September 25.')]),
  bullet([b('SW-2951'), run(', Elevated Health, OP155003944 (return to stock). Duplicate of SW-2939, a TRT Stock return billed September 30.')]),
  bullet([b('SW-2638'), run(', Matt DiDuro, OP155S005672 (repair). Duplicate of SW-2568, the same clinic and the same work, already billed as a customer service on October 5.')]),
  bullet([b('SW-2553'), run(', TRT Stock, OP155S007336. Duplicate of SW-2941, a TRT Stock return billed September 30.')]),

  h('Looks like a duplicate, but is not (3)'),
  p('These are Tradeshow replacement tickets: SW-2279 (Not here clinic), SW-2335 (Tradeshow - ALEX) and SW-2802 (Tradeshow Sapp for Alex). Each one shares a unit with a TRT Stock service line that was billed in September. That is a different line. These three still need billing when Leithan passes them, so please do not skip them.'),

  h('Not billed anywhere (58)'),
  p('These are genuinely waiting for Final QC. When they pass they will be billed on the day they pass. That means the 19 units whose work was finished in September will fall into October\u2019s billing, not September\u2019s. That may explain part of the gap against September\u2019s goal, but only if those 19 were counted in the goal. I cannot tell from here what the goal counted.'),

  h('A warning about double billing'),
  p('SW-2951, SW-2638 and SW-2553 have no billing line of their own. If Leithan passes any of them, the system will create a second line. SW-2638 is the worst case, because it would bill Matt DiDuro a second time for the same repair. Until Leithan has the TRT Stock button (see below), please leave these three alone. The four units that already have their own line should not get a second one, because the system skips a ticket that already has a line.'),

  h('What is live and what is not'),
  p([b('Nothing from this work is live yet.'), run(' Everything below is on the test site only.')]),
  bullet('Complete service for returns to stock and units sent to MTS: the unit goes straight into TRT Stock and is billed, without waiting in Final QC. This is the fix for the duplicates, so new ones will keep appearing on the live site until it is pushed.'),
  bullet('A returned unit\u2019s billing line stays under the clinic\u2019s name, with the replacement serial or a \u201CNo replacement yet\u201D note.'),
  bullet('A plain TRT Stock refurb is billed as soon as the tech finishes it and never goes to Final QC.'),
  bullet('The TRT Stock button is back for Leithan in Final QC. It asks first, and it bills as a $0 TRT Stock line, never as a charge to the clinic.'),
  bullet('\u201CWhere this unit is now\u201D shows the clinic a unit was sent to. The Client History lookup by clinic finds a clinic from part of its name, and suggests names as you type.'),
  bullet('The replacement ledger preview is hidden. It was never on the live site.'),
  bullet('Billing and QC records now load in pages, so tracking numbers cannot silently go blank once the billing list passes 1,000 rows.'),
  p('Pushing this to the live site needs Tobiloba\u2019s go-ahead for that push. It will also bring the new look, since both are on the test site.', { after: 80 }),

  h('What I need from you'),
  bullet('The 5 TRT Stock refurbs you asked me to move out of Final QC (SW-2504, SW-2654, SW-2806, SW-2944 and SW-3112) have not been moved yet. Four more were left alone on purpose: SW-2545, SW-2977 and SW-3005 already shipped out as replacements, and SW-2553 is already in stock under SW-2941. Do you want those four marked as done, or looked at one by one?'),
  bullet('SW-2638 and SW-2568 (Matt DiDuro): which one should stand?'),
  bullet('When a clinic\u2019s unit is returned to stock, is the clinic charged anything? Right now the line is $0 TRT Stock service, only filed under the clinic\u2019s name.'),
  bullet('What did September\u2019s goal count, units passed in September or units finished in September?'),

  h('What I could not check'),
  bullet('The unit you called \u201C81B6\u201D. I searched every serial and ticket number and found nothing with those characters. Please send me the exact serial or clinic.'),
  bullet('I have not tested any of this signed in as Leithan or Amanda. The checks used the live site\u2019s code with the real records, but not a real login.'),
  bullet('I do not know what Amanda\u2019s export does with stock lines, so please have her look at the September file before relying on it.'),

  h('Files'),
  p('The files are in the folder \u201CFinal QC cross-check 2026-10-05\u201D.'),
  bullet('0: the September 1\u201330 Accounting Export, and the same month as a plain list of billing records.'),
  bullet('1: every unit in the Final QC queue, with its category.'),
  bullet('2: the 7 already billed (do not bill again).'),
  bullet('2b: the 3 that look like duplicates but are not.'),
  bullet('3: the 58 that are not billed and are still waiting for Final QC.'),
];

const doc = new Document({
  creator: 'TechFlow', title: 'Final QC and September billing report',
  styles: { default: { document: { run: { font: FONT, size: 22 } } } },
  numbering: { config: [{ reference: 'bul', levels: [{ level: 0, format: LevelFormat.BULLET, text: '\u2022', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } }] }] },
  sections: [{
    properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1260, bottom: 1260, left: 1440, right: 1440 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Page ', font: FONT, size: 18, color: '777777' }), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 18, color: '777777' })] })] }) },
    children,
  }],
});
Packer.toBuffer(doc).then(buf => { fs.writeFileSync(OUT, buf); console.log('saved', OUT, buf.length, 'bytes'); });

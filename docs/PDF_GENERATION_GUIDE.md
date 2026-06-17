# PDF Generation Guide — 1:1 Recharge Sheet

> How this app generates a pixel-perfect, print-ready, flattened PDF from the official MTS recharge sheet template.
> Use this as the authoritative reference when porting the logic to TechFlow / Cursor / any other codebase.

---

## Core Principle

**Load the original PDF. Fill its existing AcroForm fields. Flatten. Done.**

The generated PDF IS the original template with values injected into its form fields, then baked flat. No HTML-to-PDF, no canvas rendering, no recreated layout. Original spacing, logos, lines, tables, images, typography, and page sizing are preserved because they were never touched.

---

## Why Most Approaches Produce a "Weak File"

| Approach | Why it fails |
|---|---|
| HTML → PDF (puppeteer, jsPDF, html2pdf) | Recreates layout from scratch. Fonts, spacing, line weights, logo placement all drift. Never 1:1. |
| Draw text at guessed coordinates | Text lands in wrong cells. Off by 5px = unreadable. |
| Assume field names from visual inspection | Field names in this PDF are non-descriptive (`Text11`, `Check Box6`). You MUST inspect the real AcroForm. |
| Use a different template version | Even minor revisions change field names/positions. Map is version-locked to V.07. |

---

## The Correct Approach (what this app does)

```
Original PDF template (with AcroForm fields)
        ↓
   pdf-lib loads it as raw bytes
        ↓
   getForm() → access all 38 AcroForm fields
        ↓
   RESET all pre-checked state to blank (critical!)
        ↓
   Fill text fields with user values
        ↓
   Check/uncheck checkboxes per compliance selection
        ↓
   form.flatten() → bakes values into page content stream
        ↓
   Draw red counter overlay text (post-flatten, using drawText)
        ↓
   pdfDoc.save() → Uint8Array → download as .pdf
```

**Library:** `pdf-lib` (browser-native, no server, ~240KB gzipped)
**Template:** `public/recharge_template.pdf` — the MTS V.07 form with AcroForm fields

---

## How the Field Map Was Built (reproduce this for any new template)

### Step 1: Extract field metadata

```python
from pypdf import PdfReader
import json

reader = PdfReader("template.pdf")
fields = reader.get_fields()

for name, field in sorted(fields.items()):
    ft = field.field_type
    v = field.value
    kids = field.kids
    kid_count = len(kids) if kids else 0
    print(f"{name}: type={ft}, value={v!r}, kids={kid_count}")
```

Result: 38 fields — 16 text (`/Tx`), 7 standalone checkboxes, 15 multi-kid groups.

### Step 2: Fill each text field with its own name, render to image

```python
from pypdf import PdfWriter

writer = PdfWriter(clone_from=reader)
for page in writer.pages:
    for field_name in text_field_names:
        writer.update_page_form_field_values(page, {field_name: field_name})

with open("labeled.pdf", "wb") as f:
    writer.write(f)
```

Convert to images (e.g. via `pdf2image` or `pymupdf`) and visually identify which label appears where on each page. This is how you discover that `Text9` = Customer Name, `Text11` = Remaining shots Level 16, etc.

### Step 3: Map checkbox positions

For each multi-kid group, extract the bounding rect of every kid widget:

```python
for pg_idx in range(4):
    page = reader.pages[pg_idx]
    for annot in page.get('/Annots', []):
        obj = annot.get_object()
        parent = obj.get('/Parent')
        parent_name = parent.get_object().get('/T', '') if parent else ''
        rect = obj.get('/Rect', [])
        # Convert rect to image coordinates and cross-reference with rendered page
```

### Step 4: Identify pre-filled state

The template was saved with stale data from a prior refurb session:
- `Check Box3` (OP155) pre-checked
- `Check Box42` (Warranty/Goodwill) pre-checked
- All Section 5-17 procedure checkboxes pre-checked
- Text fields like `Text29` had "181", `Text41` had "100%"

**This is why reset-first is essential.**

---

## Complete AcroForm Field Map

### Text Fields

| Field ID | Section | Purpose |
|---|---|---|
| `Date14_af_date` | 1 | Date incoming good (large center) |
| `Date15_af_date` | 1-17 | Technician date (shared — one write fills ALL right-column date cells) |
| `Text46` | 1-17 | "IN" status (shared — leave alone, pre-filled) |
| `Text9` | 3 | Customer name |
| `Text10` | 4 | Remaining shots Level 10 |
| `Text11` | 4 | Remaining shots Level 16 |
| `Text12` | 5e | Electrode SN (in "SN: ___" box) |
| `Text35` | 7 | Cartridge S/N |
| `Text36` | 8 | Defect description |
| `Text33` | 10 | Device S/N tested on |
| `Text34` | 10 | Measurement Device |
| `Text29` | 10 | Test 1 PE-resistance 115VAC actual |
| `Text30` | 10 | Test 2 IPA actual |
| `Text100` | 10 | Test 3a IPA SFC actual |
| `Text31` | 10 | Test 3b IPA SFC operation actual |
| `Text32` | 10 | Test 4 IPA SFC open N actual |
| `Text40` | 12 | Row 1-10 Actual Value (pre-filled "100%") |
| `Text41` | 12 | Row 11-16 Actual Value |
| `Text42` | 12 | Row 1-16 El_Pos |
| `Text38` | 14 | Recharge-Counter (cleared; red overlay drawn instead) |
| `Text45` | 17 | Forwarder name (free text, used when ≠ UPS) |
| `Text3/4/5` | Header | Applicator SN for OE035/OE050/OP155 |
| `Text120/121/122` | Header | Applicator SN for OE035S/OE050S/OP155S |

### Applicator Checkboxes

| Applicator | Field | Type |
|---|---|---|
| OE035 | `Check Box1` | Standalone |
| OE050 | `Check Box2` | Standalone |
| OP155 | `Check Box3` | Standalone (**pre-checked — must reset**) |
| OE035S | `Check Box4` kid 0 | Kid of 2-kid group |
| OE050S | `Check Box4` kid 1 | Kid of 2-kid group |
| OP155S | `Check Box5` | Standalone |

### Procedure Groups (auto-checked)

| Field | Section | Kids | Purpose |
|---|---|---|---|
| `Check Box6` | 5 | 6 | Cleaning steps a–f |
| `Check Box12` | 5g | 1 | OW100S release |
| `Check Box18` | 6 | 6 | Function-Check |
| `Check Box19` | 7 | 6 | Cartridge prep |
| `Check Box20` | 8 | 1 | Defect: YES |
| `Check Box21` | 8 | 1 | Defect: NO |
| `Check Box22` | 9 | 3 | Calibration OK |
| `Check Box28` | 10 | 4 | Leakage OK |
| `Check Box27` | 11 | 3 | Endurance OK |
| `Check Box39` | 13 | 3 | Eject + clean + silicon |
| `Check Box41` | 15b | 1 | ERP done |
| `Check Box42` | 15c | 1 | Warranty (**pre-checked — must reset**) |
| `Check Box43` | 15c | 1 | MTS DEMO |
| `Check Box44` | 17 | 3 | Finalization |
| `Check Box45` | 17 | 1 | Packaging |
| `Check Box46` | 17 | 1 | UPS forwarder |
| `Check Box47` | 17 | 1 | "on Invoice" |

### "Invoice" at Section 15c is NOT a field

The checkbox art next to "Invoice" is decorative vector art baked into the page, not a fillable AcroForm field. No field exists to check it. "Invoice" is the implied default.

---

## The Checkbox Architecture (critical to understand)

This template uses **multi-widget groups where every kid exports `/Yes`**.

Normal radio groups have distinct option values. Here, EVERY kid in a group like `Check Box6` has export value `/Yes`. Consequence:

- Setting parent `/V` to `/Yes` → ALL kids checked
- Setting parent `/V` to `/Off` → ALL kids unchecked
- To check a SUBSET → must manipulate individual kid `/AS` states

### pdf-lib code:

```javascript
import { PDFName } from "pdf-lib";

// Check ALL kids in a group
function setGroupState(pdfDoc, form, fieldName, on) {
  const field = form.getField(fieldName);
  const dict = field.acroField.dict;
  const val = PDFName.of(on ? "Yes" : "Off");
  dict.set(PDFName.of("V"), val);

  const kids = dict.lookup(PDFName.of("Kids"));
  if (kids?.array) {
    kids.array.forEach(ref => {
      const kid = pdfDoc.context.lookup(ref);
      if (kid?.set) kid.set(PDFName.of("AS"), val);
    });
  } else {
    dict.set(PDFName.of("AS"), val);
  }
}

// Check ONE kid exclusively (e.g. OE035S = Check Box4 kid 0)
function setKidExclusive(pdfDoc, form, fieldName, kidIndex) {
  const field = form.getField(fieldName);
  const kids = field.acroField.dict.lookup(PDFName.of("Kids"));
  field.acroField.dict.set(PDFName.of("V"), PDFName.of("Yes"));
  kids.array.forEach((ref, i) => {
    const kid = pdfDoc.context.lookup(ref);
    kid.set(PDFName.of("AS"), PDFName.of(i === kidIndex ? "Yes" : "Off"));
  });
}

// Single checkbox
function setSingle(form, fieldName, on) {
  const field = form.getField(fieldName);
  try {
    on ? field.check() : field.uncheck();
  } catch {
    const val = PDFName.of(on ? "Yes" : "Off");
    field.acroField.dict.set(PDFName.of("V"), val);
    field.acroField.dict.set(PDFName.of("AS"), val);
  }
}
```

---

## The Reset-First Pattern

**This is the #1 reason other implementations produce weak files.**

```javascript
// MUST reset BEFORE applying user selections
const RESET_GROUPS = [
  "Check Box6","Check Box18","Check Box19","Check Box22",
  "Check Box28","Check Box27","Check Box39","Check Box44","Check Box45",
];
const RESET_SINGLES = [
  "Check Box1","Check Box2","Check Box3","Check Box5",
  "Check Box12","Check Box21","Check Box41","Check Box42","Check Box43",
  "Check Box46","Check Box47",
];

// In generateFilledPdf():
RESET_GROUPS.forEach(n => setGroupState(pdfDoc, form, n, false));
RESET_SINGLES.forEach(n => setSingle(form, n, false));
setGroupState(pdfDoc, form, "Check Box4", false); // OE035S/OE050S pair

// Also clear pre-filled text:
["Text3","Text4","Text5","Text120","Text121","Text122"].forEach(n => {
  try { form.getField(n).setText(" "); } catch {}
});

// And if compliance deselects leakage:
["Text29","Text30","Text31","Text32","Text100","Text33","Text34"].forEach(n => {
  try { form.getField(n).setText(" "); } catch {}
});
```

Without this reset, the template's pre-checked OP155, Warranty/Goodwill, all procedure checkboxes, and stale leakage values bleed through.

---

## Red Counter Overlay

After `form.flatten()`, form fields no longer exist. The counter is drawn as a post-flatten text overlay:

```javascript
import { rgb, StandardFonts } from "pdf-lib";

// BEFORE flattening — capture the field's position
const counterField = form.getField("Text38");
const widgets = counterField.acroField.getWidgets();
const rect = widgets[0].getRectangle();
// Clear the field so it doesn't double-print
form.getField("Text38").setText(" ");

// ... form.flatten() ...

// AFTER flattening — draw overlay
const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
const page = pdfDoc.getPages()[2]; // page 3

page.drawText(`#${counter}`, {
  x: rect.x + 2,
  y: rect.y + (rect.height - 7) / 2 + 1,
  size: 7,
  font: bold,
  color: rgb(0.85, 0.10, 0.10), // red
});

const cw = bold.widthOfTextAtSize(`#${counter}`, 7);
page.drawText('since May 9th 2026', {
  x: rect.x + 2 + cw + 3,
  y: rect.y + (rect.height - 7) / 2 + 1.5,
  size: 5,
  font: regular,
  color: rgb(0.75, 0.60, 0.0), // dark gold
});
```

---

## Defect Handling

When a defect description is provided:

1. Write description to `Text36`
2. After applying all compliance checks, force:
   - `Check Box21` (No) → OFF
   - `Check Box20` (Yes) → ON
3. Skip `Check Box21` during compliance iteration (even if compliance has "noDefect" selected)

```javascript
const hasDefect = !!(input.defectDescription?.trim());

// During compliance iteration:
for (const name of sel.singles) {
  if (hasDefect && name === "Check Box21") continue; // skip No
  setSingle(form, name, true);
}

// After compliance iteration:
if (hasDefect) {
  setSingle(form, "Check Box21", false);
  setSingle(form, "Check Box20", true);
}
```

---

## Files You Need to Port

| File | What it does |
|---|---|
| `src/lib/fieldMap.js` | Complete field names, applicator maps, text keys, reset lists |
| `src/lib/pdfFill.js` | The fill algorithm: load → reset → fill → flatten → overlay → save |
| `public/recharge_template.pdf` | The actual MTS V.07 PDF template with AcroForm fields |
| `src/lib/compliance.js` | (optional) Categories + items → which PDF fields each controls |

**Only dependency:** `pdf-lib` (`npm install pdf-lib`)

---

## If You Change the Template

1. Re-run the field extraction (Step 1 above)
2. Re-fill each field with its own ID (Step 2)
3. Re-map all checkbox kid positions (Step 3)
4. Re-check pre-filled state (Step 4)
5. Update `fieldMap.js` with new field names
6. Update `pdfFill.js` reset lists
7. Test every combination (all applicator types, defect/no-defect, N/A cartridge, all presets)

---

*WORKSTATION CONSULTING® · Tech Recharge Generator · PDF Generation Logic v7*

# Billing / Accounting Sheet Auto-Sync

Every time Final QC Pass creates a billing entry, TechFlow now pushes one
row to a Google Sheet automatically — no manual export needed. This is the
piece the app's own code already referenced ("CSV export — enable via Apps
Script") but was never actually wired up.

Google Sheets doesn't accept direct writes from a browser without either a
full OAuth login flow or a small **Google Apps Script Web App** deployed on
the sheet itself, which accepts a POST request and appends a row. This
guide is that second, lighter option.

## 1. Deploy the Apps Script

1. Open the actual Google Sheet you want rows pushed into (the real
   accounting/billing spreadsheet).
2. Make sure it has a tab named exactly **`Accounting`** (or change
   `SHEET_NAME` below to match whatever your tab is actually called).
3. **Extensions → Apps Script.**
4. Delete anything in the editor and paste this in:

```javascript
// TechFlow billing-sheet webhook. Receives one row per Final QC Pass and
// appends it to the sheet this script is bound to.

const SHARED_SECRET = 'PASTE_YOUR_SECRET_HERE'; // must match TechFlow's config exactly
const SHEET_NAME = 'Accounting'; // must match your tab's real name exactly

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.secret !== SHARED_SECRET) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unauthorized' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
    if (!sheet) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Sheet tab "' + SHEET_NAME + '" not found' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    sheet.appendRow(body.row || []);
    return ContentService.createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
```

5. Replace `PASTE_YOUR_SECRET_HERE` with a real random value — any long
   random string works (mash the keyboard, or use a password generator).
   It just has to match exactly what you enter into TechFlow in step 3
   below.

   This secret is the only thing stopping a stranger who somehow finds the
   deployed URL from writing fake rows into your real spreadsheet — treat
   it like a password: don't post it anywhere public, and don't commit it
   to this (or any) repo, including in a commit message or this file.

6. **Deploy → New deployment.**
   - Type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone** (this sounds scarier than it is — the
     shared secret is what actually protects it; "Anyone" here just means
     Google won't require the *caller* to log into a Google account, which
     TechFlow's server-side calls can't do anyway)
   - Click **Deploy**, authorize it when prompted.
7. Copy the **Web app URL** it gives you (ends in `/exec`).

## 2. Connect it in TechFlow

1. Sign in as an admin, go to **Billing Log**.
2. Under "Accounting Sheet Sync," paste the Web App URL from step 7 and the
   same shared secret from step 5.
3. Click **Save**. TechFlow will send a one-row test ping to confirm the
   connection works before saving.

That's it — every Final QC Pass from then on pushes a row automatically.
If a push ever fails (bad URL, sheet renamed, Apps Script redeployed with a
new URL), TechFlow shows a clear toast naming the failure — it never blocks
the actual QC Pass/billing action itself, so a spreadsheet hiccup can't
stop the shop floor.

## Row format

Matches the real billing spreadsheet's own column layout (the one with the
"Provider Form"/Backup Sheets column), so the header row on your sheet tab
should read, left to right:

```
Date | Technician | Clinic Name | Dr. Name | Type of Applicator | Applicator Serial Number | Customer Reported Shock Count | Actual Shock Count | What was done? | Parts Replaced/Reason for Repair | Replacement SN | Outgoing Shock Count | Technician Notes | Cartridges Sent | Backup Sheets
```

Rows are appended positionally (by column order, not header name), so the
tab's actual columns must be in exactly this order for the values to land
in the right place. "Date" reflects when the work was marked done, not
when the unit was checked in. "Backup Sheets" is a link to the Recharge
Sheet PDF generated for that job, if a technician generated one and tagged
it with the job's App SN — left blank otherwise.

## Rotating the secret later

If you ever need to change it: update `SHARED_SECRET` in the Apps Script,
**Deploy → Manage deployments → Edit → New version → Deploy**, then update
the matching secret in TechFlow's Billing Log config. The URL itself
usually stays the same across a redeploy unless you explicitly create a
brand new deployment.

# TechFlow — Staff FAQ

Quick answers for the parts of TechFlow that changed recently and might not
be obvious at a glance. If something here doesn't match what you're seeing,
it's worth flagging — this file gets updated whenever the app does.

## Where did Quick Update go?

It didn't — it moved. **Ad-Hoc Entry** (My Work → "+ Ad-Hoc Entry") is now
the one place to log an applicator, whether it's:

- a brand-new walk-in that's never been in the system, or
- a job you already have going and just need to update.

Type or scan the serial number. If it matches an open job you already have,
the rest of the form (Work Done, shock counts, replacement info, etc.)
fills itself in automatically and the button changes to **Save Update →**.
If it doesn't match anything, the button stays **Create Entry + Start
Working →** and saving creates a new entry, same as before.

Manufacturing Date is no longer part of this form — that field is now only
on Check-In.

## Why am I seeing "Already in the Ready Queue"?

If you type or scan a serial that's already checked in and sitting
unclaimed in the Ready Queue, Ad-Hoc Entry won't create a second entry for
it or silently grab it for you anymore. You'll get a popup telling you it's
already there — click **Go to Ready Queue →** and grab it from that tab
the normal way. This is deliberate: it keeps one job from accidentally
ending up logged twice.

## Editing a past Recharge Sheet

Open **Recent Generations**, click a row to see its details, then click
**✎ Edit**. That fills the Recharge Sheet form with everything from that
generation so you can change what needs changing, then Generate as usual.

This does **not** overwrite the original — the old sheet stays exactly as
it was, permanently on file. Your edit creates a brand-new sheet, marked
**✎ Edited** in Recent Generations, with a note pointing back to which
generation it was edited from. Both versions are always available.

## Why did this job disappear from my Recharge Drafts?

Once you generate a sheet for a job, it drops out of your Recharge Drafts
list automatically — it's not deleted, it's just no longer showing up
there since you're done with it. If you genuinely need to generate another
sheet for the same applicator later (it happens), you can still do that —
open the applicator's most recent generation from Recent Generations and
use **✎ Edit** to start from it, or fill in a fresh sheet by hand. The app
has always allowed more than one sheet per applicator over its life; this
didn't change, it's just no longer surfaced as a "draft" once you've
generated one.

## Cost fields are gone from Final QC and Billing

Service Cost no longer appears anywhere — not on Leithan's Final QC screen,
not on the Billing Log (no more Total Billing number or $ column), not on
Client History. Everything else on those screens (tracking, corrections,
etc.) works the same as before.

## A new job showed up in my Active Jobs that I didn't create

If you enter a Replacement SN on a job (Repair-Sent to MTS, Bad Chip, a
straight Replacement, etc.), that replacement applicator now automatically
gets its own entry in Active Jobs, claimed under your name — it's the unit
actually going out to the clinic, so it needs its own trip through Final
QC just like anything else you work. It also gets linked to the same
clinic as the original job. If the Replacement SN you entered matches a
unit already sitting in TRT Stock, it claims that existing unit instead of
creating a second record for it — you won't end up with two entries for
the same physical applicator.

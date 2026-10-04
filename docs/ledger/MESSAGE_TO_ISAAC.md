Isaac,

I built everything in the brief you sent. It is all on staging, nothing is on the live site, and every database change has a rollback. Most of it adds things and changes nothing about how the shop runs today. A few parts do change how work flows, so I want you to see exactly which, because you decide those, not me. Each one has a switch that is set to today's behaviour, so nothing changes until we flip it.

The changes to how things flow:

1. When the billing line gets created. Today it appears when Leithan passes a unit in Final QC. The brief says QC should only record QC and the service should be recorded when the work is done. I built that as a switch. If we turn it on, the billing line is created when the tech sends the job to Final QC, marked as waiting for Final QC, and it only becomes billable when the pass happens. A failed test leaves the line waiting. If a pass ever happens with no line yet, the pass still creates one, same as now. Stock and MTS units are billed exactly as they are today. What you will notice: lines show up in the Billing Log earlier, and Amanda's export will only count a line as ready once it is past QC. I changed the export check for that. Do you want this on, and when?

2. A check on the server for REPAIR and REFURB. The form already refuses to send an incomplete job to Final QC. The database can now refuse it too, so nothing can get around the form. REFURB and REPAIR-REFURB need actual shock count, outgoing shock count, El_Pos and drive levels 11 to 16, unless the unit already has a recharge sheet. REPAIR and REPAIR-REFURB need a replaced part that is not the electrode and not "no problem found". It has three settings: off, log, and enforce. Log only records what it would have refused. I suggest we run log for a week and look at what it catches before enforcing. Which do you want?

3. Electrical safety. You have not told me which units need it, so I did not invent an exemption list. I set the rule to what Final QC does now, every unit that goes out gets the test, and put it in a table so changing it is one row. On the new Replacements screen nobody can pick "not required" to skip it. If a test is skipped, it needs a named person and a reason, and that is kept. Tell me which models, if any, should be exempt.

4. Replacements. In the new Replacements screen, putting a customer's unit into TRT Stock no longer touches the replacement they are owed. The case stays open until a replacement is actually sent. A replacement unit is reserved, not moved. A test only counts for the exact serial it was done on, and if real work changes the unit afterwards, the old pass is thrown out. Shipping requires scanning the unit that was reserved. "Sent" and "delivered" are separate steps. I made a case count as fulfilled when it is sent, as the brief suggested. If you want it to wait for delivery, say so.

5. TRT Stock keeps "came from" separately. 72 of the 89 units in the pile have no recorded origin, and the screen says "origin not recorded" instead of guessing. Only 17 name a clinic.

6. Waiting for Replacement. All 16 jobs in that status are actually repair-sent-to-MTS jobs, waiting for the vendor to send the unit back. They are not counted as replacements owed. Both lists now show the same total.

7. Serials that need a person. About 5 serials look malformed, about 16 look like the same unit typed two ways (OP1553944 and OP155003944 for example), and 2 units are in the stock pile and also an open job. I did not merge or change any of them. There is a screen where someone says "same unit", "different units" or "dismiss". Who should do that? Alexa could.

8. Sign-in. There is an optional setting that makes the database check that the person really typed their own password on that computer. If we turn it on, people may need to sign in once more per day.

What I did not decide for you: I did not remove any existing screen. The old lists are still there, with a line added under each row showing what the new ledger says about it, so you can compare the two. There is also a section that lists every place the old screens and the new ledger disagree. Once that list is empty for a while, we can retire the old lists.

All of this needs the database change applied first. Tobiloba runs that, and the rollback is right next to it.

Tobiloba

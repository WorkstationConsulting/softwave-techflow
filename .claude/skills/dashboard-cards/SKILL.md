---
name: dashboard-cards
description: Build modern admin-dashboard metric cards — KPI/stat tiles, trend chips, sparklines, and chart cards. Use when adding or redesigning a metric box, stat tile, KPI row, summary card, or any "big number + trend + mini chart" block. Covers the card anatomy, the rules for when a trend % or sparkline is honest vs misleading, and how these are implemented in this repo (the .kpi system in apps/techflow/src/index.html).
---

# Dashboard Metric Cards

How to build a metric card that looks like a modern admin dashboard **and** tells
the truth. The visual half is easy; the honesty half is where these go wrong.

This is written from design principles, not copied from any template product.
Commercial dashboard kits (TailwindAdmin/WrapPixel, Modernize, Spike, etc.) are
fine as *visual* reference — their code is licensed and must not be copied.

## Card anatomy

The standard modern metric card, in reading order:

```
┌──────────────────────────────────┐
│ LABEL                    [icon]  │  label top-left, tinted icon badge top-right
│ 1,284                            │  the value — the thing read from across a room
│ (↗ +9%) vs prior week            │  trend chip + NAMED comparison period
│ ╭────── sparkline ──────╮        │  optional, full-bleed to the card edges
└──────────────────────────────────┘
```

Rules that make it read as "designed" rather than "a box with a number":

- **The value is the hero.** 28–32px minimum on a normal tile, semibold, tight
  negative tracking. Everything else is support.
- **Use proportional figures for the value, not `tabular-nums`.** Tabular gives
  every digit the width of a `0`, so `121` looks loose at display sizes. Reserve
  tabular for *columns* of numbers that must align vertically.
- **The icon badge is a tinted square, not a floating glyph** — a soft tint of the
  metric's own semantic hue, with the icon in the solid version of that hue.
  Top-right corner. It carries the color signal so the card doesn't need a
  decorative left-border stripe (one of the most recognizable AI-dashboard tells).
- **The sparkline bleeds to the card edges.** Negative margins equal to the card
  padding, with `overflow:hidden` on the card so it clips back to the corner
  radius. A sparkline inset in a padded box looks like an afterthought.
- **Label is small, uppercase, letter-spaced, muted.** It's a caption, not a title.

## When a trend % is honest — the part that matters

A trend chip asserts a *fact*. Most dashboards get this wrong and train people to
ignore the number. Before rendering one, all four must hold:

1. **A real per-day (or per-period) series exists.** Point-in-time counts — "how
   many are in progress right now", "how many are queued" — have no
   reconstructable history. You cannot say what that gauge read last Tuesday.
   Give those tiles the layout and **no chart**. Never synthesize the series.
2. **The current period is excluded from the comparison.** Today is a partial
   day. Including it shows a fake collapse every morning. Draw today on the
   sparkline; leave it out of the %.
3. **The two windows are calendar-comparable.** If the business is closed on
   weekends, those days are structural zeros — comparing a 5-day window against a
   7-day one lets calendar alignment alone swing the number. Compare **the last N
   complete days against the N before**, with N chosen so each side holds the same
   number of non-working days (N=7 is the usual answer).
4. **The comparison period is named in the UI.** "+9%" alone is meaningless.
   "+9% vs prior week" is a claim someone can check.

Also: **direction color depends on whether up is good.** Throughput up is green;
backlog up, defect count up, or wait time up is not. Don't hardcode green=up.

### Rates vs volumes — they need different math

- **A rate (yield %, pass rate, utilization) moves in percentage POINTS.** 94% → 98%
  is `+4pp`, not `+4%`. Percent-change-of-a-percent is a different claim and reads
  as a much bigger move than it is. Label it `pp`.
- **Pool rates across periods; never average them.** `sum(passed)/sum(total)` over
  the window, not the mean of each period's percentage. A week with 2 units and a
  week with 170 are not equal evidence, and averaging lets the tiny sample swing
  the headline as hard as the big one.
- **A volume metric may simply be too spiky for a %.** If one bulk week is 5× the
  others, any window you choose is dominated by whether it contains that week. The
  correct output there is no chip — the chart already shows the shape. Check the
  real distribution before committing to a trend chip; don't assume one fits.

### Never cycle a categorical palette

`palette[i % palette.length]` silently gives series 8 and 9 the *same colors* as
series 1 and 2. In a stacked bar or pie that is unreadable — two different things
in one chart, identical in color, with a legend claiming both. Rank the categories
by real volume, name as many as you have distinct colors (minus one), and fold the
tail into a single explicit **"Other"**. This was a real live bug on this repo's
throughput chart: 9 work types against 7 colors, 2 collisions.

If any of the four fail, render the descriptive caption instead and say nothing
numeric. A tile with no trend chip is fine. A wrong one is a bug with a nice font.

### The failure mode to watch for

The worst version of this is filling a gap with a plausible number. This repo has
a real instance in its history: a "units shipped last 7 days" chart fell back to
`Math.random()` whenever the true count was 0, inventing activity that directly
contradicted the KPI card sitting next to it. A zero day is zero.

## Sparkline implementation notes

- **Color must be `currentColor`.** A CSS custom property does **not** resolve
  inside an SVG *presentation attribute* (`stroke="var(--x)"` silently fails), and
  a hardcoded hex breaks theme switching. Set `color:` on the container per
  variant and let stroke + gradient stops inherit. `stop-color="currentColor"` is
  valid.
- **No round end-marker when the SVG is stretched.** With
  `preserveAspectRatio="none"` and a fluid card width, a `<circle>` renders as a
  visibly squashed ellipse. Either drop the marker or render it as separate
  positioned HTML.
- **Guard every edge case**: fewer than 2 points, a flat series (zero range →
  division by zero → `NaN` in the path data), an all-zero series, and a failed
  fetch. A `NaN` in a path `d` silently renders nothing.
- **Use `vector-effect="non-scaling-stroke"`** so the line keeps its weight when
  the viewBox stretches.
- 2px stroke, ~12–15 points, a soft top-down gradient area fill at ~20% opacity
  fading to 0.

## In this repo

The system lives in `apps/techflow/src/index.html`:

| Piece | What it is |
|---|---|
| `.kpi` | the card. `overflow:hidden` so sparklines clip to the radius |
| `.kpi:has(.kpi-icon)` | grid layout used **only** by Live Room's 5 tiles — body col 1, icon col 2, sparkline spanning row 2 |
| `.kpi:not(:has(.kpi-icon))` | the plain stacked variant used by Billing / CS / Audit / KPI Dashboard — color moves onto the number itself |
| `.kpi-lbl` / `.kpi-val` / `.kpi-d` | label / value / delta-or-caption line |
| `.kpi-trend` + `.kpi-trend-ic` + `.kpi-trend-note` | the trend chip |
| `.kpi-spark` | full-bleed sparkline slot, hue set per `.kpi-ok/-primary/-warn/-purple` |
| `sparklineSvg(values)` | area+line SVG, currentColor |
| `kpiTrendChip(series, note)` | returns `''` unless there are ≥14 complete days |
| `finalQcDailySeries(days)` | the one real series available — final `qc_events` per Eastern day |

Variants: `kpi-ok` (success), `kpi-primary` (info), `kpi-warn` (warning),
`kpi-purple` (a real semantic category here — billing / repair-refurb /
customer-service — not decoration).

**Day bucketing always goes through `nyDateFromTs`**, never the viewer's device
timezone. The shop floor runs on Eastern; two people opening the same dashboard
in different timezones must see a shipment counted on the same bar. EST/EDT
resolves automatically. This bug has been fixed here more than once — don't
reintroduce it with a fresh `toISOString().slice(0,10)`.

## Related

Load the bundled `dataviz` skill before building any chart or stat tile — it
carries the stat-tile contract (label · value · delta vs a named period · 12-point
sparkline), the color-assignment formula, and a runnable palette validator. Use
`lucide-icons` for the arrow glyphs rather than hand-drawing path data.

# Design v3 "studio" (staging only, 12/29/2026)

A visual redesign of every screen. Fonts, colours, layout order, words, buttons, ids, handlers and rules are unchanged. The only addition is one style block, `<style id="design-v3">`, placed after `#design-v2`. Remove it and v2 is back exactly.

**Not for production as a ride-along.** CLAUDE.md rule 8: it ships only as its own release, after Isaac has approved it on staging.

## How it was made

65 public style references on styles.refero.design were read in full, and each part of the screen takes its treatment from the reference that does that part best. They included Stripe, Vercel, Attio, Linear, Ramp, Brex, Mercury, Rox, Midday, Column, Raise, Dub, Clearbit, Raycast and Default. (The Refero MCP search tools refused the supplied key: "subscription not active".)

| Part | Treatment | Reference |
|---|---|---|
| Cards | 12px, a hairline ring instead of a blurred shadow | Vercel, v0, Attio, Clearbit |
| Card headers | title and meta on one line, a hairline under the header | Rox, Midday |
| Rows of counts | one surface split by thin dividers; large, tightly tracked figures | Column, Join Parker |
| Tables | tinted header band, roomier rows, soft row hover | Midday, Rox |
| Main button | solid app blue, 8px, lit top edge | Rox, Subframe |
| Second button | white with a hairline border | Attio |
| Fields | white, hairline border, soft blue focus ring | Dub |
| Tabs and filters | the chosen segment is a raised white segment with a hairline | Rox, Midday |
| Tags | 6px instead of round | Attio, Linear |
| Pop-ups | ring plus one deep soft shadow; header and footer separated by hairlines | v0, Rox |
| Headings | weight 600, tight tracking | Linear, Ordinal |
| Dark theme | inner light edge, no drop shadows | Linear, Raycast |

## History (12/29/2026)

Three earlier versions were rejected by Tobiloba and then removed:
1. Serif font with glass buttons.
2. Notion-style flat white.
3. A subtle Apple polish.

What was learnt: keep the grouped white cards on the grey ground, keep the fonts and colours, and change things the reader actually notices.

## Checks

- **Screens:** all 18 screens open with real data and saves blocked (0 errors). Light and dark screenshots were compared side by side with v2.
- **Code unchanged:** the page minus the style block equals the page before the redesign.

## Current version: "premium feel" (later on 12/29/2026)

Tobiloba then described exactly what he wanted, and the version above was replaced by this one:

- **Shape:** rounded throughout. Buttons, tabs, filters and tags are full pills; cards have 20px corners; fields 14px.
- **Top bar:** a floating capsule that stays pinned while the page scrolls under it, with Apple's soft scroll edge. The round icon buttons float the same way.
- **More:** opens as a centred pop-up with icon tiles, over a softly blurred page, with a short spring. Clicking anywhere outside closes it, as before.
- **Feel:** a hand cursor on everything clickable. Presses respond instantly (scale 0.96). Screens change with a quick 0.22 s rise and fade. Pop-ups rise from below over a blurred page.
- **Numbers:** each row of counts is one strip with thin dividers, and the figures are large and tightly tracked.
- **Alignment:** one control height (36px), so buttons, fields and filters in a row line up.
- **Depth:** cards lift slightly when you point at things you can open. No gradients.

The page minus the style block still equals the page before the redesign, byte for byte.

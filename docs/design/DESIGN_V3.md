# Design v3 (staging only, 12/29/2026)

A full visual pass over every screen. Nothing about how the app works changes: same layout and order, same words, same colours, same buttons, ids, handlers and rules. The page minus the three additions below is byte-for-byte the page before them.

**Not for production as a ride-along.** CLAUDE.md rule 8: a redesign never ships with a functional change. If it goes to production, it goes as its own release, after Isaac has approved it on staging.

## What was added

1. `<link id="design-v3-font">`: Source Serif 4 (display) and Schibsted Grotesk (interface), from Google Fonts. The site's CSP already allows Google Fonts.
2. `<style id="design-v3">`: comes after `#design-v2` and overrides it. No colour values: it uses v2's tokens in every theme (light, gray, dark).
3. `<script id="glass-glow">`: the glass main-action button. Look only.

Remove those three and v2 is back exactly.

## Direction

Taken from the Steep style reference Tobiloba supplied, adapted to a dense tool and to the app's own palette:

| Decision | Source | Why |
|---|---|---|
| Serif at regular weight (400), tight tracking, only for page titles, panel and pop-up titles, and the big numbers | Steep: Signifier 400 for display only | Gives each screen a clear head and makes the counts the thing you read first. Body text stays sans. |
| Interface sans with in-between weights (430 to 500) instead of bold | Steep: Söhne half-steps | Hierarchy without heavy type on a screen full of labels. |
| Pills for every button, tab, filter and badge; 24px cards; 16px fields | Steep: 9999px buttons, 24px cards, 16px inputs | One consistent shape language across 18 screens. |
| Flat cards with no shadow; shadow only on things that float (pop-ups, side panels, menus, toasts) | Steep: "only floating artifacts earn elevation" | Depth tells you what is on top. |
| Secondary actions as outlined pills; links not underlined until hover | Steep: filled + ghost pill pair; arrow links | The main action stands out, and the rest stays quiet. |
| Glass-glow on the main action of each screen (`.primary-action`, `.btn-p`, page-header filled buttons, the sign-in button) | Tobiloba's glass button brief | The one memorable detail. The lights are the app's own tint (`--navy`), a lighter tint and white, not violet: violet is the most common sign of machine-made design, and the app's colours stay as they are. |
| Equal-width figures only in tables and numbers | Craft (this typeface spaces punctuation in that mode) | Columns line up without odd gaps after commas and colons. |
| Visible keyboard focus everywhere; reduced motion respected | Craft and accessibility | Keyboard and scanner users see where they are. |

Not taken: Steep's white canvas with grey cards and its peach accent. Those are colour changes, and the colours stay.

## The glass button

One shared WebGL2 context draws each visible main-action button in turn into that button's own canvas, because browsers allow only a few WebGL contexts.
- **The light:** three blurred lights drift across the pill and back on different paths (6 to 8 seconds each, never an obvious loop), with fine grain and a rim that is brighter at the top. A soft highlight follows the cursor.
- **Interaction:** hover brightens the glow, and pressing scales the button to 0.97.
- **When it doesn't animate:** it pauses when off screen or when the tab is hidden. Without WebGL2 it falls back to CSS lights, which stand still when reduced motion is on.
- **Settings per button:** `data-gg-a`, `data-gg-b` and `data-gg-c` (colours), `data-gg-speed`, and `data-gg-glow` (0 to 1). Width and height follow the button.
- **What it adds to the page:** one empty, aria-hidden `<span class="gg-layer">` as the button's first child. It ignores clicks (`pointer-events: none`), so clicks still land on the button.

## How it was checked

- **Screens:** every one of the 18 screens was opened in a real browser with real data and saves blocked (0 errors), plus the sign-in screen, the dark theme, a side panel and a form.
- **Code unchanged:** the page minus the three additions equals the previous page byte for byte, and all 7 application script blocks are identical.
- **Clicks:** the click audit (`tools/audit/audit_clicks.js`) was run on the redesigned page.

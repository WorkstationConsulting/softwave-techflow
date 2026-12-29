# Design v3 "workspace" (staging only, 12/29/2026)

A visual redesign of every screen, Notion-style, chosen by Tobiloba. Nothing about how the app works changes: same layout and order, same words, same fonts, same colours, same buttons, ids, handlers and rules. The only addition is one style block, `<style id="design-v3">`, placed after `#design-v2`. Remove it and v2 is back exactly. The page minus that block is byte-for-byte the page before the redesign.

**Not for production as a ride-along.** CLAUDE.md rule 8: a redesign never ships with a functional change. If it goes to production, it goes as its own release, after Isaac has approved it on staging.

## What it looks like

| Area | Before (v2) | Now (v3) |
|---|---|---|
| Page | grey background, every section in a white rounded box | white page; sections sit on it, separated by thin lines |
| Page head | title and subtitle | a bold document title, then a line under the head |
| Numbers | each count in its own box | label over figure, counts side by side with thin dividers |
| Buttons | rounded, filled grey or blue | main action solid blue with 6px corners; secondary outlined; small buttons quiet with a grey hover |
| Tabs | grey segmented pill | text tabs with an underline on the chosen one |
| Tables | rows only | a database view: header row, thin column and row lines, grey hover on rows |
| Tags | rounded pills | small 4px tags in the same colours |
| Fields | grey filled | white with a thin outline, blue ring when typing |
| Job and history cards | boxes | light cards with a thin outline that deepens on hover |
| Pop-ups and panels | large radius and blur | 12px corners, crisp layered shadow, no blur |
| Sidebar | same colours | compact rows with 6px corners |

Fonts and colours are v2's in every theme (light, gray, dark).

## History

The first attempt that day used a serif display font, pills and a moving glass button. Tobiloba rejected it: the font had to stay, the glass effect looked off, and the change was not visible enough. It was replaced with this version. The glass button script and the extra font link were removed.

## How it was checked

- **Screens:** all 18 screens were opened in a real browser with real data and saves blocked (0 errors), plus the sign-in screen, the dark theme, a side panel and a form, with screenshots reviewed.
- **Code unchanged:** the page minus the style block equals the page before the redesign, byte for byte.

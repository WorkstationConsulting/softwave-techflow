# TechFlow visual design system (v0, decided 2026-10-04)

This replaces the old look. It is a redesign, not a polish: the old interface is evidence of what the product does, not a starting point.

## Who and where
About 15 people in one repair depot, on shared Windows workstations, with a barcode scanner in hand, all shift. Bright office light. They are completing tasks, so the interface should disappear into the work. Mode: Operate.

## The world
A quiet Apple-native workspace, in the spirit of iOS Settings and the macOS apps built on it. Familiar before clever.

## Rules
- One system font stack (SF Pro on Apple devices, Segoe UI Variable on Windows). No webfont. Numbers use tabular figures. Monospace only for serials and tracking numbers, never as decoration.
- One tint colour for everything interactive. Status colours (green, orange, red) are used only to mean a state, in soft tinted pills, never as a heavy fill on something inactive.
- Neutrals are tinted a hair toward the tint colour. No pure black or grey.
- Grouped lists are the container for almost everything: rounded group, inset separators, 52px rows. No cards, never a card inside a card.
- Large plain page titles (30px). Section titles are small sentence-case text above a group, not all-caps labels.
- Tabs are a segmented control. Sidebar is a translucent material. The top bar blurs only when content scrolls under it.
- One filled primary button per screen. Row actions are soft tinted pills or plain text.
- Sentence case everywhere. Controls name their action. No all-caps tracked labels, no eyebrows, no numbered sections.
- Motion: 150 to 250 ms, state changes only, ease-out, none on page load, respects reduced motion.
- Light is the default (bright office); dark is a first-class equal.
- A picture appears only when the data is itself a sequence: the pipeline bar on the Live Room shows where units pile up.

## Banned (the AI tells this app and most dashboards share)
Rows of identical big-number tiles with icon boxes; all-caps tracked labels; monospace as "technical" decoration; gradient or glowing charts; bordered cards around everything; heavy filled buttons repeated down a list; modals for things that could be inline.

## Tokens
See the `:root` block in the prototype (`TechFlow-redesign-prototype.html`). Light tint `#0a63e0`, dark tint `#4c9bff`; radii 12 (groups) and 8 (controls); spacing 4/8/12/16/24/32.

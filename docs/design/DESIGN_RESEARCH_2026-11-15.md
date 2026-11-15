# Design research (2026-11-15)

Two lists from 40 web searches: 20 on design rules, and 20 on what makes an interface look machine-made. Below each item is what TechFlow did about it. Most sources are practitioner blogs and design-system documents, not studies, so treat the numbers as starting points. The company blue and white are fixed and were never touched.

## A. Twenty design rules

1. Spacing comes from a small scale, multiples of 8 with 4 for fine steps (4, 8, 16, 24, 32, 48). Applied: page side margins 32, card gaps 16, dialog padding 26. [8pt grid](https://www.ls.graphics/blog/why-8pt-grid-the-math-behind-clean-ui)
2. Space groups things: close means related, far means separate; space inside a card is tighter than the gap between cards. Applied: the Live Room right column is one stack with equal gaps. [Proximity](https://www.ramotion.com/blog/proximity-gestalt-principle/)
3. Dense screens stay readable only with strong structure; keep colour for state and brand colour for chrome. [Dashboard principles](https://adminlte.io/blog/admin-dashboard-design/)
4. One primary button per view, a secondary beside it, sizes from a short scale. Applied: 36px buttons, 30px in rows, 40px in dialogs, all pills. [Button systems](https://cieden.com/book/atoms/button/how-to-organize-buttons-in-design-system)
5. Type: size, weight, line height and tracking are one set; tighten large headings, leave body at zero. Applied: headings at -0.03em. [UI typography](https://uxdesign.cc/10-principles-for-typography-usage-in-ui-design-a8f038f43ffd)
6. Alignment makes a layout look organised; use consistent margins and readable widths. Applied: one page width and side margin on every page. [Apple layout](https://developer.apple.com/design/human-interface-guidelines/layout.md)
7. Navigation: a handful of main destinations, the rest behind one More, bar always in the same place. Applied: five per role plus More. [Navigation bars](https://webflow.com/blog/navigation-bar-design)
8. Dialogs: 24px at the edges, 16px between parts, at most two buttons, one clearly primary, verb labels. [Modal guidelines](https://patternfly.org/components/modal/design-guidelines)
9. Autocomplete: highlight the matched text, show a detail on the right, mark the keyboard-selected row. Applied: the Flag Priority clinic box now uses the Lookup list. [Autocomplete](https://baymard.com/research-articles/autocomplete-design)
10. Tables: left-align text, never centre, quiet header, enough row padding, actions in a predictable place. [Data tables](https://blog.logrocket.com/ux-design/data-table-design-best-practices/)
11. Brand colour is an accent that works because it is rare; neutrals do most of the work; measure contrast. [Colour in UI](https://www.toptal.com/designers/ui/ui-color-guide)
12. Motion: 150 to 300 ms, ease-out in, ease-in out, exits shorter than entrances, honour reduced motion. Applied. [Motion guidance](https://www.linearity.io/blog/ui-animation-guide/)
13. Cards: one surface convention (border or shadow, not both), consistent padding, hierarchy from type rather than boxes. [Cards](https://polaris-react.shopify.com/components/layout-and-structure/card)
14. Forms: top labels, one column, related fields grouped, a label closer to its field than to the next one. [Forms](https://designsystem.gov.scot/guidance/forms/form-spacing)
15. Premium comes from many small consistent decisions in spacing, type, timing and feedback; whitespace is not waste. [Premium feel](https://1000logos.net/news/what-makes-an-app-feel-expensive-the-psychology-of-premium-digital-design/)
16. Density: dense components want a looser grid; touch targets stay large even when dense. [Material density](https://material.io/design/layout/applying-density.html)
17. Build hierarchy with spacing, weight and colour before borders; use borders sparingly. [Refactoring UI notes](https://rjseymour66.github.io/webdev/refactoring-ui/)
18. Fitts, Hick, Gestalt: bigger and nearer targets, fewer choices at once, shared regions to group. [Laws of UX](https://nulab.com/learn/design-and-ux/laws-of-ux/)
19. Design the empty, loading and error states, not only the happy path. [States](https://tecton.q2developer.com/patterns/designing-for-states/)
20. Dark mode: lighter surfaces mean higher elevation, desaturate colours, never just invert. [Dark mode](https://uxcel.com/blog/12-principles-of-dark-mode-design-627)

## B. Twenty things that read as machine-made, and what we did

1. Default fonts and an unmodified component-library look. [Tells](https://www.925studios.co/blog/ai-slop-web-design-guide)
2. Purple-blue gradients, gradient text, gradient buttons. Ours: the gradient side menu and gradient active item are now solid company blue. [Gradients](https://noqta.tn/blog/ai-design-slop-overused-ui-patterns-fix-2026)
3. A thick coloured stripe on one edge of a rounded card or row. Removed from rows (a thin outline now). [Side stripes](https://www.mintlify.com/pbakaus/impeccable/concepts/anti-patterns)
4. Everything in a card, identical grids, identical padding and radius. Reduced: header fills removed, side panels stacked as one column. [Card sprawl](https://aismells.pages.dev/bento-box-sprawl.html)
5. Every button equally prominent. Addressed with one primary per view and a size scale. [Button hierarchy](https://www.mintlify.com/pbakaus/impeccable/concepts/anti-patterns)
6. Glow, soft shadows on everything, pulsing dots. The pulsing Live dot is gone. [Shadows and glow](https://zeli.app/story/49848838)
7. "Live" badges and status dots everywhere. The Live chips are removed; dots stay only for real states. [Live badges](https://www.eleken.co/blog-posts/ai-dashboard-design)
8. Emoji as icons, mixed icon sets and stroke widths. Ours are one outline set; kept. [Icon consistency](https://dev.to/svgicons/why-svg-icon-consistency-matters-in-frontend-ui-1ak9)
9. Filler greetings and stock phrases. "Welcome back" removed from the workstation line. [Generic copy](https://www.925studios.co/blog/ai-slop-web-design-guide)
10. Centred hero plus three feature cards. Not applicable to this app.
11. The same fade-in on every element. Ours uses press feedback and one easing. [Generic motion](https://www.925studios.co/blog/ai-slop-web-design-guide)
12. Modals for everything. Kept only where the flow needs a decision. [Modal overuse](https://dev.to/ji_ai/impeccable-why-every-ai-generated-ui-looks-the-same-and-17-commands-to-fix-it-3e1a)
13. Too many colours and badges on a dashboard. Status colours kept for state only. [Dashboard colour](https://think.design/?p=2597)
14. Inconsistent spacing, misaligned items, too many typefaces. Addressed with one scale and one page width. [Amateur tells](https://www.designshifu.com/blog/design-review-checklist-for-non-designers)
15. Navigation duplicated in two places. The side menu now starts closed and the top bar carries the main five. [Duplicate links](https://www.nngroup.com/articles/duplicate-links/)
16. Rounded corners and pills to excess. Pills are kept for buttons only. [Excess rounding](https://brandonoxendine.squarespace.com/writing/era-of-excess-questioning-popular-ui-design)
17. Placeholder data and missing edge states. [Edge states](https://www.saasui.design/blog/saas-ui-looks-ai-generated)
18. Unexplained jargon. Labels follow what staff already say.
19. Decoration that carries no information. Header tints and stripes removed. [Intentional design](https://dev.to/a_shokn/how-to-break-the-ai-generated-ui-curse-your-guide-to-authentic-professional-design-2en)
20. Equal visual weight everywhere. Secondary text is muted and titles carry the weight. [Why it looks the same](https://geekyants.com/blog/why-everything-your-ai-builds-looks-the-same)

## The Apple feel

Quick, soft press feedback (scale .97), one springy easing, floating surfaces that are translucent (blur plus saturation), tighter large headings, and reduced-motion and reduced-transparency fallbacks. Apple's own typeface is not licensed for the web, so the system font stack stays (`-apple-system` first).

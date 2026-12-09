# Design decisions

Approved by the owner on 2026-12-09 after several rounds viewed on their Samsung S21.
Mockups: `docs/design/directions.html` (Log a drink, style **E**) and `docs/design/screens.html`
(every other screen). Tokens: `src/styles/tokens.css`. Implement these; don't invent a new look.

## References the owner gave
- **Onyx Coffee Lab** — brand and messaging overall.
- **Trade Coffee** — how individual coffees, notes and flavours are listed.
- **Hevy** — usability, infographics, visuals.
- **Dune Coffee, Airship Coffee** — branding.

## What was chosen
- **Style E "Refined"**: espresso-black ground, cream ink, hairlines; Instrument Serif for names,
  titles and every number, Geist for UI text. Chosen because D "still felt a little classic Claude".
- **Selected controls are filled cream** (chips, segmented control, switches on); unselected are hairline.
- **Primary button** cream with dark text, radius 14px, Geist 500 16px. No offset shadow (dropped from B).
- **Bag art from C**: every bean has a cover. **Cover rule (owner):** the owner's bag photo when one
  exists, otherwise a generated print (deterministic from the bean). Same rule on Journal, Cupboard,
  Hall of Fame and Bean page.
- **Taste section**: radar chart **above** the sliders (owner), filled with gradient wedges in the four
  taste colours (owner wanted colour inside the chart, not just lines); body and bitterness brightened
  at the owner's request (#cf7d3f, #b8473d). Sliders 6px track in the taste colour, 22px cream thumb,
  serif value.
- **Tags from A**, restyled: 6px radius, tinted by flavour family.
- **From "In your words" down** (notes, rating, save) from C, restyled in E.
- **Stars** orange #f0883e, empty #2b2724; rating number in serif beside them.
- **Navigation**: fixed bottom bar only — Journal · Cupboard · Hall of Fame · Profile · Settings.
  The owner loves the bottom bar and did not want tabs at the top. Floating cream "Log a drink" on Journal.
- **Journal is a diary**: italic serif day headings ("*Wednesday* 9 December · Today"), each drink a
  card "page", the drink photo when taken, and the owner's notes in **Caveat** handwriting on faint
  ruled lines.
- **Cupboard**: bag cards with days since roast, **Best as** (from ratings), **Try** (drink guide, orange
  link), Would rebuy switch, Finished (with undo).
- **Hall of Fame**: "My ranking" with drag handles (#1 numeral in orange) and keyboard reordering;
  "Best beans" as a top-3 podium of covers then a list, rebuy badge.
- **Drink guide entry**: round drink photo hero, serif title, lede, orange "Why it suits <bean>" box,
  numbered serif steps, sticky cream "Log this with <bean>".
- **Profile**: 3M / 6M / 1Y / All segmented control under the title; orange italic emphasis in the
  headline; radar with 4★+ filled over a dashed "Everything"; Hevy-style bars, top group in orange.

## Rejected
- Directions A, B, C, D as wholes (mixed instead, then refined into E).
- Radar beside the sliders (sliders too short on a phone).
- Offset/hard shadows on buttons.
- Top tab row for screens.
- A heavy cropped bag hero on the bean page (now a tilted bag on a glow of its colour).
- "What's next" wish list in the cupboard (owner dropped it for drink suggestions).
- Generated print as the cover even when a photo exists.

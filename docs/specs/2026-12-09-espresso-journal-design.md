# Espresso Tasting Journal — Design

*2026-12-09 · personal-use app · status: draft for owner approval*

## 1. Intent

The owner has recently got into espresso. When they taste something memorable — at a
high-end café/roaster (e.g. Onyx) or at home — they want to capture it before it fades:
what the drink was, what coffee it was made with, and how it tasted.

Over time the journal should answer three questions:

1. **"Which beans did I love, so I can buy them again?"** — a rebuy list.
2. **"What exactly was that bag?"** — the packaging as reference (photo + details).
3. **"What do I tend to like?"** — ratings and patterns, i.e. *my tasting profile*.

It is a **tasting diary**, not a brewing/dial-in log.

## 2. Goals, non-goals, anti-goals

**Goals**
- Log a drink at a café table in roughly 20 seconds, one-handed on a phone.
- Keep a record of each bean (bag) with a photo of the packaging.
- Rebuy list driven by an explicit "would rebuy" switch.
- A tasting-profile view that surfaces patterns from ratings and structured taste data.
- Works offline; never loses data; syncs to the owner's own Google Drive.
- Usable on a laptop browser too (same app, same data via Drive).

**Non-goals (v1)**
- Brewing parameters (dose, yield, grind, shot time, temperature). Explicitly out for now.
- Multiple users, sharing, social features.
- AI interpretation of free-text notes.
- Auto-lookup of roaster/bean info from the web or barcodes.
- Play Store distribution / native app.

**Anti-goals (would make it a failure even if it "works")**
- Logging feels like filling in a form — slow, many required fields.
- Losing entries (cleared browser data, phone change, sync bug overwriting data).
- Requiring a paid service or a server the owner has to maintain.
- The app having access to the rest of the owner's Google Drive.

## 3. Constraints

- **Primary device:** Samsung Galaxy S21 (Android), Chrome. Secondary: a laptop browser.
- **Single user.** Personal use only.
- **Free to run.** Static hosting only; no backend.
- **Offline-first.** Cafés often have poor signal; logging must never depend on network.
- **Data lives in the owner's Google Drive**, in a folder the app creates, using the
  narrowest Google scope that allows it (`drive.file` — access only to files the app created).

## 4. Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **1. Installable web app (PWA), data on the phone + manual export backup** | Fast to build, free, offline; but data at risk if browser data is cleared and no laptop access. | Base of the chosen approach. |
| **2. Native Android app** | Most native feel; much more work, and updates mean sideloading APKs. Little payoff over a PWA for this app. | Rejected. |
| **3. PWA + cloud sync via a hosted database (e.g. Firebase/Supabase)** | Automatic backup and laptop access, but adds an account/service to set up and maintain. | Rejected in favour of Drive. |
| **Chosen: PWA, offline-first, synced to the owner's Google Drive** | Data in the owner's own Drive, no third-party service, laptop + new-phone restore for free. Costs: one-time ~10-min Google Cloud OAuth setup (builder walks owner through it), an "unverified app" screen on first sign-in, and simple last-write-wins sync. | **Picked by the owner.** |

Taste-capture approaches also considered: tap-only (structured but form-like), free text +
AI tagging (natural but needs AI/network, unpredictable). **Owner picked the mix**: a few
sliders + tapped flavour tags + an optional free-text line.

## 5. What the owner decided

- It's a tasting journal for drinks at **cafés and at home**.
- Each drink entry records: **drink type** (espresso, cortado, latte, americano, …),
  **where** (café or home), **the coffee** (roaster, bean, roast), **what they tasted**.
- Taste capture = **mix**: four sliders (acidity, sweetness, body, bitterness), tap-to-add
  flavour tags, optional free-text notes.
- **Ratings** and a **"my tasting profile"** view are wanted.
- **Packaging reference** (bag photo) is wanted.
- **Rebuy list** is a core purpose.
- Platform: **installable web app on the S21, offline-first, synced to Google Drive.**

## 6. Proposals the owner has seen and not objected to

(Stated by Claude in conversation as proposals; owner did not correct them.)

- **Beans and drinks are separate records.** One bean → many drinks. Each bean has a page:
  bag photo, details, all drinks made with it, average rating.
- **"Would rebuy" switch per bean**, separate from star ratings. It is what puts a bean
  on the rebuy list.
- **Café drinks may have an unknown bean** ("house espresso — unknown"). The drink and its
  tasting still count; it just isn't linked to a bean.
- **No brewing numbers** for home drinks (see non-goals).
- **Roaster's tasting notes** (from the bag) stored on the bean, so the owner can compare
  "bag says X / I tasted Y" — a palate-training aid.

## 7. Data model

All records have `id` (UUID), `createdAt`, `updatedAt`, `deletedAt` (soft delete, for sync).

**Roaster** — `name`, `city/country` (optional), `website` (optional).
Roasters are picked from previous entries or created inline by typing a new name.

**Place** (café) — `name`, `city` (optional), `roasterId` (optional: café belongs to a roaster,
e.g. Onyx Coffee Lab). "Home" is a built-in place.

**Bean** — `roasterId`, `name` (e.g. "Geometry"), `origin` (country/region, free text, may be
"Blend"), `process` (washed / natural / honey / anaerobic / other / unknown), `variety`
(optional), `roastLevel` (light / medium-light / medium / medium-dark / dark / unknown),
`roastDate` (optional), `roasterNotes` (the bag's tasting notes, free text), `photos`
(0..n bag photos; first is the cover), `wouldRebuy` (bool), `whereToBuy` (optional
URL/text), `personalNotes` (optional).

**Drink** — `date/time`, `placeId`, `drinkType`, `beanId` (nullable = unknown bean),
`unknownBeanLabel` (optional, e.g. "house espresso"), `milk` (optional: none / whole / oat /
…, only shown for milk drinks), `sliders` {acidity, sweetness, body, bitterness} each 0–10,
`flavourTags` (list), `notes` (free text), `rating` (0.5–5 in half stars), `photo`
(optional photo of the drink).

**Drink types** (editable list, seeded): espresso, ristretto, lungo, macchiato, cortado,
gibraltar, flat white, cappuccino, latte, americano, long black, other.

**Flavour tags:** a two-level list modelled on the common coffee tasters' flavour wheel
categories — top level (fruity, floral, sweet, nutty/cocoa, spices, roasted, green/vegetal,
sour/fermented, other) with common second-level tags (e.g. fruity → berry, citrus, stone
fruit, tropical, dried fruit; nutty/cocoa → chocolate, dark chocolate, nutty, …). The owner
can add their own tags. Exact seed list is left to the builder.

## 8. Screens

1. **Home / Journal** — reverse-chronological list of drinks (drink type, bean/roaster,
   place, stars, top tags). Big "+ Log a drink" button. Search box.
2. **Log a drink** (the core screen; optimise for speed) — sketch:

   ```
   New drink          ☕ Cortado ▾
   @ Onyx Coffee Lab · Café        ← defaults to last place used
   Bean: Geometry (Onyx)    [📷]   ← pick existing, add new, or "unknown"
   Acidity    ●──────○────  6
   Sweetness  ●────────○──  8
   Body       ●────○──────  5
   Bitterness ●─○─────────  2
   [berry] [chocolate] [floral] +
   "jammy, like strawberry jam"
   ★★★★½                  [Save]
   ```
   Only drink type and rating are required. Adding a new bean inline should be possible
   with just roaster + name + optional photo; the rest can be filled in later.
3. **Beans** — *(superseded by §13: Best beans in Hall of Fame)* grid/list of beans with bag photo, roaster, average rating, rebuy flag.
   Filter: rebuy only, roaster, origin, process, roast level.
4. **Bean detail** — photo(s), details, roaster's notes vs. aggregate of owner's tags, all
   drinks with this bean, "would rebuy" toggle, where-to-buy link.
5. **Rebuy list** — *(superseded by §13: rebuy lives on Cupboard, Bean and Hall of Fame)* beans with `wouldRebuy`, sorted by average rating; tap through to the
   bean (photo + where to buy). Could be a filter preset of Beans; builder's call.
6. **My tasting profile** — see §9.
7. **Settings** — Google sign-in/out, sync status & last sync time, manual "Sync now",
   export/import JSON backup (belt-and-braces), manage drink types and flavour tags.

## 9. Tasting profile

Computed locally from drinks with ratings. v1 shows:

- **Favourite flavour profile:** average slider values of highly-rated drinks (≥4★)
  vs. all drinks — e.g. a radar/spider chart with two overlays.
- **Top flavour tags** among highly-rated drinks.
- **What you rate highest, by attribute:** average rating grouped by origin, process,
  roast level, roaster, and drink type (only groups with ≥ 3 drinks shown, to avoid noise).
- **Bag vs. you:** for beans with roaster notes, a simple side-by-side list of the roaster's
  notes and the owner's most-used tags for that bean.
- Plain-language headline summarising the strongest signals, generated by rules (not AI),
  e.g. "You rate light-roast, washed coffees highest — especially as espresso."

Show an encouraging empty state until there are enough drinks (e.g. < 5 rated).

## 10. Sync & storage

- **Local store:** IndexedDB on the device is the source of truth for the UI. App is fully
  usable signed-out and offline.
- **Photos:** resized client-side (longest edge ~1200 px, JPEG ~200 KB) before storing.
- **Drive layout:** a visible folder "Espresso Journal" in the owner's My Drive created by
  the app, containing `journal.json` (all non-photo records) and a `photos/` subfolder with
  one file per photo, referenced by id.
- **Scope:** `https://www.googleapis.com/auth/drive.file` only.
- **Auth & sync trigger (owner decided: "tap to sync"):** browser-only Google Identity
  Services token flow, no backend. Access tokens last ~1 hour with no refresh token. While a
  token is valid, sync runs automatically (on open, after save, on reconnect). When it has
  expired, show an unobtrusive "Tap to sync" banner with a count of unsynced changes; one
  tap re-requests a token (user gesture, so the popup is allowed) and syncs. Never block
  logging on sign-in. Owner accepts that entries made since the last sync exist only on the
  phone until that tap. Silent background sync via a server-side token exchange was
  considered and rejected (adds a service and a stored secret).
- **Sync model:** single user, record-level last-write-wins by `updatedAt`; deletes are
  soft (`deletedAt`) so they propagate. Sync runs on app open, after saving, and when the
  device comes back online; also a manual "Sync now". Photos upload/download separately
  and lazily.
- **Safety:** before overwriting `journal.json`, keep the previous version (Drive file
  revisions, or a rolling `journal.backup.json`). Export/import JSON available in Settings.
- **Restore:** fresh install + sign-in pulls everything from Drive.
- **Schema versioning (Claude's call):** `journal.json` and IndexedDB carry a `schemaVersion`
  with a migration step from day one, so the data model can change later without losing data.
- **Unsynced changes** are always kept in a local queue on the device; sync failures never
  discard them.

## 11. Platform & tech (builder's calls, stated here)

- Installable PWA (manifest + service worker, offline app shell), mobile-first layout tuned
  for the S21 (~360×800 CSS px), works on desktop widths too.
- Suggested stack: TypeScript, Vite, a light UI framework (React or similar), IndexedDB via
  a wrapper (e.g. Dexie), Google Identity Services for OAuth in the browser, Drive REST v3.
  Builder may substitute equivalents.
- **Hosting (owner decided):** GitHub Pages on the **owner's own GitHub account**
  (owner will create one), so the owner owns the code and the permanent origin. The
  origin must be registered as an authorised JavaScript origin in the OAuth client.
  Because Drive access under `drive.file` is tied to the OAuth client and origin, the
  origin must not change; if it ever must, the documented path is JSON export → import.
- Owner needs a short written guide for deploying updates (the owner is not assumed to be
  a developer).
- Camera: `<input type="file" accept="image/*" capture="environment">` is sufficient.
- Owner needs a short written guide for the one-time Google Cloud setup (create project,
  enable Drive API, OAuth consent screen, add self as test user or publish, create web
  OAuth client ID).

## 12. Left to the builder

- Exact visual design (should feel warm/coffee-appropriate, readable, thumb-friendly).
- Exact flavour tag seed list, chart library, component structure, test strategy.
- Whether Rebuy is its own tab or a filter preset of Beans.
- Hosting provider choice, within "free static HTTPS".

## 13. Revision 1 — Cupboard, Hall of Fame, drink guide (owner approved 2026-12-09)

Came out of the owner's review of the screen mockups. Where this section conflicts with
§7–§9 or §12, this section wins.

**Why.** The owner wants the app to feel like a real journal, to rank favourites by hand as
well as by score, and to know what to do with the bags they have at home.

### 13.1 Approaches

| Approach | Trade-off | Decision |
|---|---|---|
| **Extend the existing app:** new fields and one new synced table, drink guide bundled as static content | No new services; works offline; guide is fixed per release | **Chosen** |
| Owner-editable drink guide, synced | More UI to build and maintain for little gain | Rejected |
| Suggestions from an online coffee catalogue | Needs network, a service, maybe keys; against "no backend" | Rejected |

### 13.2 Navigation

Bottom bar (owner loves it): **Journal · Cupboard · Hall of Fame · Profile · Settings**.
No top tab row. Bean pages are reached by tapping a bean anywhere. The separate Beans list
and Rebuy list (§8 items 3 and 5) are dropped: Best beans (13.5) lists every bean, and the
rebuy switch lives on the Cupboard, the Bean page and as a badge in Hall of Fame.

### 13.3 Pictures (owner decided)

- A bean's cover is the owner's **bag photo** when one exists, otherwise a **generated
  print** (deterministic art from the bean's id and name, in the style of the approved
  mockups).
- Journal entries show the **drink photo** when one exists.

### 13.4 Journal

Feels like a diary: entries grouped under date headings, each entry reads like a page. The
owner's free-text **notes appear in a handwriting font** when present. All fonts (Geist,
Instrument Serif, the handwriting face) are bundled with the app so they work offline.

### 13.5 Hall of Fame (replaces Rebuy)

- **My ranking:** the owner's hand-ordered list of favourite **drink + bean pairs**
  (e.g. "Classic latte with Geometry"), reordered by drag. Pairs are added from pairs the
  owner has actually logged; each shows its average rating and count for that pair.
- **Best beans:** every bean with at least one rated drink, ranked by average rating
  (ties: more drinks first, then name), with the rebuy badge. Purely score-based.

### 13.6 Cupboard (new)

Shows beans marked **on hand**. Each bag shows:
- cover, name, roaster, days since roast date (if known);
- the **would-rebuy switch** (same field as the bean page);
- **Best as:** the drink type with the owner's highest average rating for this bean, with
  rating and count; "not tried yet" if none;
- **Try:** a suggestion from the drink guide (13.7). Tapping opens the guide entry; from
  there "Log this" opens Log a drink with bean and drink type prefilled;
- **Finished:** takes the bean off the cupboard (history stays).

A bean created while logging a drink at **Home** is on hand by default; any bean can be
put on or off the cupboard from its page. "What's next" / wish list was considered and
dropped by the owner.

### 13.7 Drink guide (new, bundled)

About 25 drinks (the existing seed types plus e.g. Cuban cortadito, café con leche,
piccolo, red eye, affogato, espresso tonic, iced latte, Vietnamese-style, cappuccino
variants). Each entry: name, one-line description, short how-to, whether it has milk, and
what kind of bean it suits (roast levels, processes, flavour families, taste leanings).

The **Try** suggestion scores guide drinks against the bean's roast level, process,
roaster's notes (matched against flavour words) and the owner's average sliders for that
bean, prefers drinks not yet logged with that bean, and is deterministic (no AI, no
network). Any guide drink can be added to the owner's drink types.

### 13.8 Profile

A period filter at the top: **3 months · 6 months · 1 year · All time** (default All
time). Every stat, chart and the headline use only drinks in the period.

### 13.9 Data model changes

No release exists yet, so `SCHEMA_VERSION` stays 1 and no migration is needed; snapshot
validation must accept the new fields with defaults.

- **Bean:** add `onHand: boolean` (default false).
- **New synced table `favourites`:** `id`, `drinkType`, `beanId`, `rank` (number; order
  ascending; fractional values so one move updates one record), plus the usual
  `createdAt/updatedAt/deletedAt`. Last-write-wins like every other record.
- **Drink guide:** static module in the app, not stored or synced.

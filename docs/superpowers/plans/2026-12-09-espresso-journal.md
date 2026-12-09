# Espresso Tasting Journal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An installable, offline-first web app (PWA) for logging espresso drinks and beans, with a cupboard, a Hall of Fame, a bundled drink guide, a "my tasting profile" view, and tap-to-sync backup to the owner's Google Drive.

**Architecture:** A static React single-page app. IndexedDB (via Dexie) is the source of truth on the device; every record carries `updatedAt`/`deletedAt` so a pure last-write-wins merge can reconcile it with a `journal.json` snapshot in an app-created Google Drive folder. Google sign-in is browser-only (Google Identity Services token flow, no backend); when the ~1 h token has expired the UI shows a "Tap to sync" banner. Hosted on GitHub Pages from the owner's own account.

**Tech Stack:** TypeScript, Vite, React 18, react-router-dom (HashRouter), Dexie 4, zod, vite-plugin-pwa, Vitest + @testing-library/react + fake-indexeddb, Playwright (pre-installed Chromium) for one end-to-end smoke test. No chart library (radar chart is hand-written SVG).

**Spec:** `docs/specs/2026-12-09-espresso-journal-design.md` — read it before any task. **§13 (Revision 1) overrides earlier sections where they conflict.**

**Revision 1 (2026-12-09):** Task 7c added; Tasks 7b, 8–11 and 13 rewritten for spec §13 (bottom bar Journal · Cupboard · Hall of Fame · Profile · Settings; Beans and Rebuy screens dropped).

## Global Constraints

- Primary device: Samsung Galaxy S21, Chrome, ~360×800 CSS px. Must also work at desktop widths.
- Single user. No backend, no paid services. Static hosting on GitHub Pages under the **owner's** account; Vite `base: '/Coffee/'` (repo `YompsDoops/Coffee`, ruling R8); use `HashRouter` (GitHub Pages has no SPA rewrites).
- Offline-first: logging never waits on network or sign-in.
- Google scope: exactly `https://www.googleapis.com/auth/drive.file`. Nothing broader.
- Drive layout: folder `Espresso Journal` in My Drive → `journal.json`, `journal.backup.json`, subfolder `photos/` with `<photoId>.jpg`.
- Photos resized client-side: longest edge 1200 px, JPEG, target ≤ ~200 KB (quality 0.8, step down to 0.6 if larger).
- Required fields on a drink: **drink type** and **rating** only. Rating 0.5–5 in 0.5 steps. Sliders (acidity, sweetness, body, bitterness) are integers 0–10 **or null** (untouched).
- Soft deletes only (`deletedAt`), so deletes sync.
- `SCHEMA_VERSION = 1` stored in IndexedDB and `journal.json`, with a migration step.
- Unsynced changes are never discarded by a failed sync.
- Google OAuth client ID comes from `import.meta.env.VITE_GOOGLE_CLIENT_ID`; the app must run (fully, minus sync) when it is unset.
- **UI is dialled in with the owner.** Task 7b (design session) is interactive and gates every UI task: no UI task (8–12) starts until the owner has approved the design direction and the key-screen mockups. Tasks 8–12 implement the approved mockups and their `tokens.css`; they do not invent a new look. Each UI task ends with an owner review of phone-size screenshots before it is marked done. Tap targets ≥ 44 px.
- Commit after every task. Commit messages end with the attribution lines the session provides.

## Review Focus

1. **Sync interrupted midway** (signal drops after photo uploads, or a 401 mid-sync) → no local change is lost, nothing on Drive is half-written, and the next sync completes. Test: Task 7 `interrupted sync keeps pending changes and recovers`.
2. **Drive holds `journal.json` from a newer app version** (laptop updated, phone not) → the phone must not overwrite it; it reports "update the app". Test: Task 5 `migrateSnapshot rejects newer schema` and Task 7 `newer remote schema aborts without writing`.
3. **A bag photo the browser can't decode or that is huge** (e.g. 12 MP, 6 MB) → the drink/bean still saves; the photo is either resized or skipped with a visible message. Test: Task 3 `resizeImage rejects undecodable file with PhotoError` and `savePhotoFromFile resizes large image under 1200px`.
4. **Importing a wrong or corrupted backup file** → rejected with a message; existing data untouched. Test: Task 5 `importBackup rejects malformed file and leaves db unchanged`.
5. **Tasting profile with sparse or unrated data** (2 drinks, all "unknown" process, one group of 2) → empty state / hidden groups, no NaN or divide-by-zero. Test: Task 4 `sparse data yields empty state without NaN`.
6. **A journal.json written before Revision 1** (no `onHand`, no `favourites`) → still loads; beans default `onHand: false`, favourites empty. Test: Task 7c `snapshot without favourites or onHand loads with defaults`.
7. **A ranked bean is deleted, or the same favourite is moved on two devices** → the ranking never shows a deleted bean, never shows duplicates, and stays in a stable order. Test: Task 7c `favourites hide deleted beans and keep stable order on equal ranks`.
8. **A bag with no drinks, no roast date and no roaster's notes** in the cupboard → "not tried yet", no days-since-roast, and still a Try suggestion (never empty, never NaN). Test: Task 7c `cupboard item for an untouched bean`.

---

## File Structure

```
espresso-journal/
  index.html
  vite.config.ts            # base path, PWA plugin, vitest config
  package.json, tsconfig.json
  .github/workflows/deploy.yml
  public/icons/             # PWA icons 192/512/maskable
  SETUP.md                  # owner guide: GitHub, Google Cloud, updating
  src/
    main.tsx, App.tsx       # router + layout + sync provider
    styles/tokens.css, styles/app.css
    db/schema.ts            # record types, SCHEMA_VERSION, ids
    db/db.ts                # Dexie database + migrations
    db/seeds.ts             # seed drink types, flavour tags, milk options, Home place
    db/repo.ts              # all reads/writes used by UI (validation, joins, stats)
    photos/resize.ts        # resizeImage, savePhotoFromFile
    photos/usePhotoUrl.ts   # local blob → object URL, lazy Drive download
    profile/profile.ts      # computeProfile (pure), periodStart
    guide/drinkGuide.ts     # bundled drink guide + suggestDrink (pure)
    db/collections.ts       # cupboard, best beans, favourites (Revision 1)
    sync/snapshot.ts        # export/apply snapshot, zod schema, migrateSnapshot
    sync/merge.ts           # mergeSnapshots (pure LWW)
    sync/backupFile.ts      # export/import JSON backup with photos
    sync/drive.ts           # Drive REST client
    sync/auth.ts            # Google Identity Services token wrapper
    sync/syncEngine.ts      # runSync orchestration
    sync/SyncProvider.tsx   # React context, triggers, banner state
    ui/components/          # Stars, Slider, TagPicker, Combo, PhotoInput, SyncBanner, RadarChart, BottomNav, BeanCover, GeneratedPrint
    ui/screens/             # Journal, LogDrink, Cupboard, HallOfFame, GuideEntry, BeanDetail, BeanEdit, Profile, Settings
  tests/e2e/smoke.spec.ts
```
Unit tests live next to the file they test as `*.test.ts(x)`.

---

### Task 1: Project scaffold

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/test-setup.ts`, `src/App.test.tsx`, `.gitignore`

**Interfaces:**
- Produces: `npm test` (vitest run), `npm run build`, `npm run dev`; `App` component rendering a `HashRouter` with placeholder routes `/`, `/log`, `/beans`, `/rebuy`, `/profile`, `/settings`.

- [ ] **Step 1:** `cd /home/user/espresso-journal && git init`, scaffold Vite React-TS in place (keep `docs/`), install deps: `react-router-dom dexie dexie-react-hooks zod` and dev deps `vitest jsdom @testing-library/react @testing-library/user-event @testing-library/jest-dom fake-indexeddb vite-plugin-pwa @playwright/test`. In `vite.config.ts` set `base: '/espresso-journal/'` and vitest `environment: 'jsdom'`, `setupFiles: ['src/test-setup.ts']` (imports `fake-indexeddb/auto` and jest-dom).
- [ ] **Step 2: Write the failing test** `src/App.test.tsx`:
  ```tsx
  test('renders journal home with log button', () => {
    render(<App />);
    expect(screen.getByRole('link', { name: /log a drink/i })).toBeInTheDocument();
  });
  ```
- [ ] **Step 3:** Run `npx vitest run src/App.test.tsx` → FAIL.
- [ ] **Step 4:** Implement `App` with HashRouter, placeholder screens, a "Log a drink" link to `/log`.
- [ ] **Step 5:** Run `npx vitest run && npm run build` → tests PASS, build succeeds.
- [ ] **Step 6:** Commit `chore: scaffold vite react app`.

---

### Task 2: Data model, database, seeds and repository

**Files:**
- Create: `src/db/schema.ts`, `src/db/db.ts`, `src/db/seeds.ts`, `src/db/repo.ts`
- Test: `src/db/repo.test.ts`

**Interfaces:**
- Produces (`schema.ts`):
  ```ts
  export const SCHEMA_VERSION = 1;
  export type ID = string;
  export interface Base { id: ID; createdAt: number; updatedAt: number; deletedAt: number | null }
  export interface Roaster extends Base { name: string; location?: string; website?: string }
  export interface Place extends Base { kind: 'home' | 'cafe'; name: string; city?: string; roasterId?: ID | null }
  export type Process = 'washed'|'natural'|'honey'|'anaerobic'|'other'|'unknown';
  export type RoastLevel = 'light'|'medium-light'|'medium'|'medium-dark'|'dark'|'unknown';
  export interface Bean extends Base { roasterId: ID; name: string; origin: string; process: Process;
    variety?: string; roastLevel: RoastLevel; roastDate?: string /* YYYY-MM-DD */; roasterNotes: string;
    photoIds: ID[]; wouldRebuy: boolean; whereToBuy?: string; personalNotes?: string }
  export interface Sliders { acidity: number|null; sweetness: number|null; body: number|null; bitterness: number|null }
  export interface Drink extends Base { at: number; placeId: ID; drinkType: string; beanId: ID | null;
    unknownBeanLabel?: string; milk?: string; sliders: Sliders; flavourTags: string[]; notes: string;
    rating: number; photoId?: ID | null }
  export interface PhotoMeta extends Base { driveFileId: string | null; width: number; height: number; bytes: number }
  export interface OptionRecord extends Base { kind: 'drinkType'|'flavourTag'|'milk'; value: string;
    parent?: string; hasMilk?: boolean; hidden: boolean; order: number }
  export interface Snapshot { schemaVersion: number; exportedAt: number; roasters: Roaster[]; places: Place[];
    beans: Bean[]; drinks: Drink[]; photos: PhotoMeta[]; options: OptionRecord[] }
  export const SYNCED_TABLES = ['roasters','places','beans','drinks','photos','options'] as const;
  ```
- Produces (`db.ts`): `export class JournalDB extends Dexie` with tables `roasters, places, beans, drinks, photos, options` (each indexed on `id, updatedAt`, plus `drinks: at, beanId, placeId`; `beans: roasterId`), `photoBlobs: {id, blob}` (not synced), `meta: {key, value}` (not synced; keys `lastSyncAt`, `folderId`, `photosFolderId`, `journalFileId`, `schemaVersion`). `export const db: JournalDB`. `export function makeDb(name?: string): JournalDB` (tests use a unique name per test).
- Produces (`seeds.ts`): `HOME_PLACE_ID = 'home'`; seed `OptionRecord`s with **deterministic ids** `seed:<kind>:<value>` (so two devices seeding independently merge cleanly):
  - drinkType (in order): espresso, ristretto, lungo, macchiato*, cortado*, gibraltar*, flat white*, cappuccino*, latte*, americano, long black, other — `*` = `hasMilk: true`.
  - milk: whole, semi-skimmed, oat, almond, soy, other.
  - flavourTag (parent → values): fruity → berry, citrus, stone fruit, tropical, dried fruit, apple/pear, grape; floral → jasmine, rose, tea-like; sweet → caramel, honey, brown sugar, vanilla, maple; nutty/cocoa → chocolate, dark chocolate, cocoa, hazelnut, almond, peanut; spices → cinnamon, clove, pepper; roasted → toasty, smoky, cereal; green/vegetal → herbal, grassy; sour/fermented → winey, boozy, fermented, sour; other → savoury, earthy.
  - `export async function ensureSeeds(db: JournalDB): Promise<void>` — inserts missing seeds and the Home place (`seedTime = 0` for createdAt/updatedAt so any user edit wins).
- Produces (`repo.ts`) — every write sets `updatedAt = Date.now()` and keeps `createdAt`:
  ```ts
  export class ValidationError extends Error { field: string }
  export type DrinkInput = Omit<Drink, keyof Base> & { id?: ID };
  export type BeanInput = Omit<Bean, keyof Base> & { id?: ID };
  export interface DrinkView extends Drink { beanName: string | null; roasterName: string | null; placeName: string }
  export interface BeanView extends Bean { roasterName: string; avgRating: number | null; drinkCount: number; coverPhotoId: ID | null }
  export interface BeanFilter { rebuyOnly?: boolean; roasterId?: ID; origin?: string; process?: Process; roastLevel?: RoastLevel }
  findOrCreateRoaster(db, name: string): Promise<Roaster>          // case-insensitive, trimmed match on non-deleted
  findOrCreatePlace(db, name: string, roasterId?: ID|null): Promise<Place>
  saveBean(db, input: BeanInput): Promise<Bean>                   // requires roasterId + non-empty name
  saveDrink(db, input: DrinkInput): Promise<Drink>                // validates (below)
  deleteDrink(db, id: ID): Promise<void>
  deleteBean(db, id: ID): Promise<number>                          // returns number of drinks re-pointed
  listDrinks(db, opts?: { search?: string }): Promise<DrinkView[]>
  listBeans(db, filter?: BeanFilter): Promise<BeanView[]>
  getBeanDetail(db, id: ID): Promise<{ bean: BeanView; drinks: DrinkView[]; myTopTags: string[] } | null>
  lastUsedPlaceId(db): Promise<ID>
  listOptions(db, kind: OptionRecord['kind']): Promise<OptionRecord[]>   // non-deleted, not hidden, by order
  saveOption(db, input: Omit<OptionRecord, keyof Base> & { id?: ID }): Promise<OptionRecord>
  pendingChangeCount(db, since: number): Promise<number>          // synced-table records with updatedAt > since
  ```

- [ ] **Step 1: Write the failing tests** in `src/db/repo.test.ts` (fresh `makeDb(uuid)` + `ensureSeeds` per test):
  - `ensureSeeds is idempotent` — run twice; `listOptions(db,'drinkType')` has 12 entries, first `'espresso'`; place `home` exists.
  - `saveDrink requires drinkType and valid rating` — rating `0`, `5.5`, `3.3` and drinkType `''` each reject with `ValidationError` naming the field; rating `4.5` succeeds.
  - `saveDrink rejects slider outside 0-10 or non-integer` — `{acidity: 11}` and `{acidity: 2.5}` reject; all-null sliders accepted.
  - `saveDrink update keeps createdAt and bumps updatedAt`.
  - `findOrCreateRoaster matches case-insensitively` — `'Onyx'` then `' onyx '` → same id.
  - `listDrinks returns newest first and excludes deleted`.
  - `listDrinks search matches bean, roaster, place, tag and notes` — search `'onyx'`, `'jam'`, `'berry'` each find the drink.
  - `listBeans computes avgRating and filters rebuyOnly` — drinks rated 4 and 5 → `avgRating 4.5`, `drinkCount 2`; with `{rebuyOnly:true}` only beans with `wouldRebuy` returned, sorted by avgRating desc (nulls last).
  - `deleteBean re-points its drinks to unknown with label` — returns `1`; drink now `beanId: null`, `unknownBeanLabel: 'Onyx Geometry'`; bean has `deletedAt`.
  - `getBeanDetail myTopTags orders by frequency` — tags `[berry, chocolate]`, `[berry]` → `['berry','chocolate']`.
  - `lastUsedPlaceId defaults to home`.
  - `pendingChangeCount counts records updated after since`.
- [ ] **Step 2:** Run `npx vitest run src/db` → FAIL.
- [ ] **Step 3:** Implement `schema.ts`, `db.ts` (Dexie `version(1)`; store `schemaVersion` in `meta` on populate), `seeds.ts`, `repo.ts`.
- [ ] **Step 4:** Run `npx vitest run src/db` → PASS.
- [ ] **Step 5:** Commit `feat: data model, seeds and repository`.

---

### Task 3: Photos

**Files:**
- Create: `src/photos/resize.ts`, `src/photos/usePhotoUrl.ts`
- Test: `src/photos/resize.test.ts`

**Interfaces:**
- Consumes: `JournalDB`, `PhotoMeta` (Task 2).
- Produces:
  ```ts
  export class PhotoError extends Error {}
  export interface Decoder { decode(file: Blob): Promise<{ width: number; height: number; draw(w: number, h: number, quality: number): Promise<Blob> }> }
  export const browserDecoder: Decoder;       // createImageBitmap + OffscreenCanvas/canvas.toBlob('image/jpeg')
  export function targetSize(w: number, h: number, maxEdge = 1200): { width: number; height: number }
  export async function resizeImage(file: Blob, decoder?: Decoder): Promise<{ blob: Blob; width: number; height: number }>
  export async function savePhotoFromFile(db: JournalDB, file: Blob, decoder?: Decoder): Promise<PhotoMeta>  // writes photos + photoBlobs, driveFileId null
  export function usePhotoUrl(photoId: ID | null | undefined): string | null   // object URL from local photoBlobs; null if missing (Task 7 adds Drive fallback)
  ```
  Quality: encode at 0.8; if blob > 200_000 bytes re-encode at 0.6; accept whatever results.

- [ ] **Step 1: Write the failing tests** (use a fake `Decoder`; jsdom has no canvas):
  - `targetSize keeps aspect ratio` — `(4000,3000)` → `{1200,900}`; `(3000,4000)` → `{900,1200}`; `(800,600)` → unchanged.
  - `savePhotoFromFile resizes large image under 1200px` — fake decoder reports 4032×3024 → stored `PhotoMeta` has width 1200, height 900, `driveFileId: null`; blob stored in `photoBlobs`.
  - `resizeImage retries at lower quality when over 200KB` — fake `draw` returns 300 KB at 0.8, 150 KB at 0.6 → result 150 KB; `draw` called with 0.8 then 0.6.
  - `resizeImage rejects undecodable file with PhotoError` — decoder throws → `PhotoError`; no rows written by `savePhotoFromFile`.
- [ ] **Step 2:** `npx vitest run src/photos` → FAIL.
- [ ] **Step 3:** Implement. `usePhotoUrl` revokes object URLs on unmount (no unit test; exercised in Task 13 e2e).
- [ ] **Step 4:** `npx vitest run src/photos` → PASS.
- [ ] **Step 5:** Commit `feat: photo resize and storage`.

---

### Task 4: Tasting profile computation

**Files:**
- Create: `src/profile/profile.ts`
- Test: `src/profile/profile.test.ts`

**Interfaces:**
- Consumes: `Drink`, `Bean`, `Roaster` (Task 2).
- Produces:
  ```ts
  export type SliderAvg = { acidity: number|null; sweetness: number|null; body: number|null; bitterness: number|null };
  export type Group = { key: string; avg: number; n: number };
  export interface Profile {
    ratedCount: number; enough: boolean;                       // enough = ratedCount >= 5
    favourite: SliderAvg; overall: SliderAvg;                    // favourite = drinks rated >= 4
    topTags: { tag: string; count: number }[];                  // top 5 among rating >= 4
    byAttribute: Record<'origin'|'process'|'roastLevel'|'roaster'|'drinkType', Group[]>;  // n >= 3 only, avg desc
    bagVsYou: { beanId: ID; beanName: string; roasterNotes: string; myTags: string[] }[];  // beans with roasterNotes and >=1 tagged drink
    headline: string | null;
  }
  export function computeProfile(input: { drinks: Drink[]; beans: Bean[]; roasters: Roaster[] }): Profile
  ```
  Ignore deleted records. Slider averages ignore nulls (all-null → null). Drinks with `beanId: null` count only for `drinkType`. `'unknown'` process/roast level and empty origin are excluded from groups.
  **Headline rule:** `overall` = mean rating of all drinks. For `roastLevel` and `process`, take the top group (n ≥ 3); keep it if `avg − overall ≥ 0.3`. Same for `drinkType`. Then:
  - roast and/or process kept → `` `You rate ${parts.join(', ')} coffees highest` `` where roast part is `` `${level} roast` `` and process part is the process name; append `` ` — especially as ${drinkType}` `` if a drinkType was kept; end with `.`
  - only drinkType kept → `` `You enjoy coffee most as ${drinkType}.` ``
  - nothing kept, or `!enough` → `null`.

- [ ] **Step 1: Write the failing tests:**
  - `headline names roast, process and drink type` — 3 drinks of a light/washed bean as espresso rated 5; 3 drinks of a dark/natural bean as latte rated 2 → `'You rate light roast, washed coffees highest — especially as espresso.'`
  - `groups below 3 drinks are hidden` — origin with 2 drinks absent from `byAttribute.origin`.
  - `favourite averages ignore null sliders` — two ≥4 drinks with acidity 8 and null → `favourite.acidity === 8`.
  - `sparse data yields empty state without NaN` — 2 rated drinks, process `unknown` → `enough false`, `headline null`, every `byAttribute` list empty, no `NaN` anywhere in `JSON.stringify(profile)`.
  - `bagVsYou pairs roaster notes with my tags`.
- [ ] **Step 2:** `npx vitest run src/profile` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npx vitest run src/profile` → PASS.
- [ ] **Step 5:** Commit `feat: tasting profile computation`.

---

### Task 5: Snapshots, merge, migrations and backup files

**Files:**
- Create: `src/sync/snapshot.ts`, `src/sync/merge.ts`, `src/sync/backupFile.ts`
- Test: `src/sync/merge.test.ts`, `src/sync/snapshot.test.ts`, `src/sync/backupFile.test.ts`

**Interfaces:**
- Consumes: Task 2 types, `JournalDB`.
- Produces:
  ```ts
  // snapshot.ts
  export class NewerSchemaError extends Error {}
  export class InvalidSnapshotError extends Error {}
  export const snapshotSchema: z.ZodType<Snapshot>;
  export function migrateSnapshot(raw: unknown): Snapshot      // validates; upgrades older versions (v1: identity); throws the errors above
  export async function exportSnapshot(db: JournalDB, now?: number): Promise<Snapshot>   // includes soft-deleted records
  export async function applySnapshot(db: JournalDB, s: Snapshot): Promise<void>         // bulkPut in one transaction
  // merge.ts
  export function mergeSnapshots(local: Snapshot, remote: Snapshot | null): Snapshot     // per table, per id: higher updatedAt wins; tie → local
  export function sameContent(a: Snapshot, b: Snapshot): boolean                         // ignores exportedAt
  // backupFile.ts
  export interface BackupFile extends Snapshot { kind: 'espresso-journal-backup'; photoData: Record<ID, string /* data URL */> }
  export async function buildBackup(db: JournalDB): Promise<BackupFile>
  export async function downloadBackup(db: JournalDB): Promise<void>     // saves espresso-journal-YYYY-MM-DD.json
  export async function importBackup(db: JournalDB, file: Blob): Promise<{ records: number; photos: number }>  // merges, never replaces
  ```

- [ ] **Step 1: Write the failing tests:**
  - `merge: newer remote edit wins, newer local edit wins` — same drink id, two orderings.
  - `merge: tie keeps local`.
  - `merge: remote soft delete propagates` — remote has `deletedAt` and newer `updatedAt` → merged record deleted.
  - `merge: null remote returns local`.
  - `migrateSnapshot accepts v1 and round-trips exportSnapshot/applySnapshot`.
  - `migrateSnapshot rejects newer schema` — `schemaVersion: 2` → `NewerSchemaError`.
  - `migrateSnapshot rejects wrong shape` — `{foo: 1}` → `InvalidSnapshotError`.
  - `importBackup merges records and photos` — build backup from db A, import into empty db B → same drinks; photo blob present.
  - `importBackup rejects malformed file and leaves db unchanged` — file text `'not json'` and a valid JSON with `kind` missing → both throw `InvalidSnapshotError`; db B record counts unchanged.
- [ ] **Step 2:** `npx vitest run src/sync` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npx vitest run src/sync` → PASS.
- [ ] **Step 5:** Commit `feat: snapshot merge, migration and backup files`.

---

### Task 6: Google auth and Drive client

**Files:**
- Create: `src/sync/auth.ts`, `src/sync/drive.ts`
- Test: `src/sync/drive.test.ts`, `src/sync/auth.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // auth.ts
  export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
  export interface Auth {
    configured: boolean;                 // false when VITE_GOOGLE_CLIENT_ID unset
    hasValidToken(): boolean;            // token present and > 60 s before expiry
    getToken(): string | null;
    requestToken(): Promise<void>;       // MUST be called from a user gesture; loads https://accounts.google.com/gsi/client lazily; prompt: '' after first consent
    signOut(): void;                     // revokes token, clears storage
    signedInBefore(): boolean;
  }
  export function createGoogleAuth(clientId: string | undefined, deps?: { loadGis?: () => Promise<GisLike>; storage?: Storage; now?: () => number }): Auth
  // drive.ts
  export class AuthExpiredError extends Error {}
  export interface DriveApi {
    ensureFolders(cached?: { folderId?: string; photosFolderId?: string }): Promise<{ folderId: string; photosFolderId: string }>
    readJournal(folderId: string): Promise<{ fileId: string; content: unknown } | null>
    writeJournal(folderId: string, content: Snapshot, existingFileId: string | null): Promise<string>
    uploadPhoto(photosFolderId: string, photoId: ID, blob: Blob): Promise<string>
    downloadPhoto(driveFileId: string): Promise<Blob>
  }
  export function createDriveApi(getToken: () => string | null, fetchFn?: typeof fetch): DriveApi
  ```
  Drive REST v3: folders found by `q` = `name='Espresso Journal' and mimeType='application/vnd.google-apps.folder' and trashed=false` (and `'<folderId>' in parents` for `photos`); created if missing. `writeJournal` when `existingFileId` set: first copy current content to `journal.backup.json` (create or update that file), then `PATCH` media upload of `journal.json`; otherwise multipart create. Any HTTP 401 → `AuthExpiredError`; other non-2xx → `Error` with status.

- [ ] **Step 1: Write the failing tests** with a fake `fetch` that records requests and serves an in-memory file map:
  - `ensureFolders creates folder and photos subfolder once` — second call with no cache finds existing ones (no new create requests).
  - `writeJournal backs up previous content before overwrite` — order of requests: read/copy to `journal.backup.json`, then update `journal.json`; backup contains old content.
  - `readJournal returns null when absent`.
  - `401 raises AuthExpiredError`.
  - `every request sends Bearer token`.
  - `auth: hasValidToken false after expiry window` — fake `now` 59 s before expiry → false.
  - `auth: unconfigured when client id missing` — `configured false`, `requestToken` rejects.
- [ ] **Step 2:** `npx vitest run src/sync/drive.test.ts src/sync/auth.test.ts` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat: google auth and drive client`.

---

### Task 7: Sync engine and provider

**Files:**
- Create: `src/sync/syncEngine.ts`, `src/sync/SyncProvider.tsx`, `src/ui/components/SyncBanner.tsx`
- Modify: `src/photos/usePhotoUrl.ts`
- Test: `src/sync/syncEngine.test.ts`, `src/ui/components/SyncBanner.test.tsx`

**Interfaces:**
- Consumes: Tasks 2, 5, 6.
- Produces:
  ```ts
  export type SyncResult =
    | { status: 'ok'; at: number } | { status: 'needs-auth' } | { status: 'offline' }
    | { status: 'newer-schema' } | { status: 'error'; message: string } | { status: 'not-configured' };
  export async function runSync(deps: { db: JournalDB; drive: DriveApi; auth: Auth; now?: () => number; online?: () => boolean }): Promise<SyncResult>
  // SyncProvider
  export interface SyncState { lastResult: SyncResult | null; lastSyncAt: number | null; pending: number; syncing: boolean;
    canSilentSync: boolean; syncNow(fromUserGesture: boolean): Promise<SyncResult>; drive: DriveApi | null }
  export function SyncProvider(props: { children: ReactNode; auth?: Auth; drive?: DriveApi; db?: JournalDB }): JSX.Element
  export function useSync(): SyncState
  ```
  **runSync algorithm** (single-flight: concurrent calls share one promise):
  1. not configured → `not-configured`; `!online()` → `offline`; `!auth.hasValidToken()` → `needs-auth`.
  2. `start = now()`. `ensureFolders` (cache ids in `meta`).
  3. Upload photo blobs whose `PhotoMeta.driveFileId` is null; after each upload set `driveFileId` and bump `updatedAt`.
  4. `readJournal` → `migrateSnapshot` (`NewerSchemaError` → return `newer-schema`, write nothing).
  5. `merged = mergeSnapshots(await exportSnapshot(db), remote)`; `applySnapshot(db, merged)`.
  6. If no remote or `!sameContent(merged, remote)` → `writeJournal`.
  7. Only after step 6 succeeds: `meta.lastSyncAt = start`. Return `ok`.
  `AuthExpiredError` anywhere → `needs-auth`; other errors → `error`. `lastSyncAt` is not advanced on any non-ok result.
  **Photo download:** extend `usePhotoUrl` (Task 3): when the local blob is missing, the `PhotoMeta` has a `driveFileId`, and `auth.hasValidToken()`, call `drive.downloadPhoto`, store into `photoBlobs`, then return the URL. Test: `usePhotoUrl downloads missing blob from drive once`.
  **Provider triggers** (only when `auth.hasValidToken()`): on mount, 3 s after the last local write (listen with Dexie `liveQuery` on `pendingChangeCount`), and on window `online`. `syncNow(true)` calls `auth.requestToken()` first if the token is invalid.
  **Banner copy:** pending > 0 and no valid token → signed in before: **"Tap to sync · N unsynced"**; never signed in (and configured): **"Back up to Google Drive · N unsynced"**; `newer-schema`: **"Your journal was updated by a newer version of this app. Reload to update."**; `error`: **"Sync failed — tap to retry"**. Hidden when pending is 0 and last result ok/null, or not configured. Banner never blocks navigation.

- [ ] **Step 1: Write the failing tests** (in-memory `FakeDrive` implementing `DriveApi`; fake `Auth`):
  - `first sync uploads local data and photos` — Drive ends with journal containing the drink; photo `driveFileId` set; `pendingChangeCount(db, lastSyncAt) === 0`.
  - `sync pulls remote edits from another device` — two dbs share one FakeDrive; edit on A, sync A, sync B → B has edit.
  - `interrupted sync keeps pending changes and recovers` — FakeDrive throws on `writeJournal` once → result `error`, `lastSyncAt` unchanged, local drink still present; next sync `ok` and Drive has the drink.
  - `expired token mid-sync returns needs-auth without advancing lastSyncAt` — `readJournal` throws `AuthExpiredError`.
  - `newer remote schema aborts without writing` — remote `schemaVersion: 2` → `newer-schema`; FakeDrive write count 0.
  - `edits made during sync stay pending` — local edit with `updatedAt` after `start` → still counted pending after ok.
  - `concurrent calls share one run` — two calls, `readJournal` called once.
  - Banner tests: `shows "Tap to sync · 2 unsynced" when token expired`, `hidden when nothing pending`, `tap calls syncNow(true)`.
- [ ] **Step 2:** `npx vitest run src/sync/syncEngine.test.ts src/ui/components/SyncBanner.test.tsx` → FAIL.
- [ ] **Step 3:** Implement; wire `SyncProvider` + `SyncBanner` into `App`.
- [ ] **Step 4:** Same command → PASS; `npx vitest run` all green.
- [ ] **Step 5:** Commit `feat: tap-to-sync engine with google drive`.

---

### Task 7c: Revision 1 data — on hand, favourites, drink guide, cupboard and best beans

Not UI; may run before the 7b gate closes.

**Files:**
- Modify: `src/db/schema.ts`, `src/db/db.ts`, `src/sync/snapshot.ts`, `src/db/repo.ts` (saveBean default), `src/profile/profile.ts`
- Create: `src/guide/drinkGuide.ts`, `src/db/collections.ts`
- Test: `src/guide/drinkGuide.test.ts`, `src/db/collections.test.ts`, additions to `src/sync/snapshot.test.ts`, `src/profile/profile.test.ts`

**Interfaces:**
- Consumes: Task 2 repo and types, Task 4 `SliderAvg`, Task 5 snapshot.
- Produces (`schema.ts`): `Bean.onHand: boolean`; `export interface Favourite extends Base { drinkType: string; beanId: ID; rank: number }`; `Snapshot.favourites: Favourite[]`; `SYNCED_TABLES` gains `'favourites'` (last). `SCHEMA_VERSION` stays 1.
- Produces (`db.ts`): Dexie `version(2)` adding `favourites: 'id, updatedAt, beanId'` (version 1 block kept).
- Produces (`snapshot.ts`): bean `onHand: z.boolean().default(false)`; top-level `favourites: z.array(favourite).default([])`.
- Produces (`repo.ts`): `saveBean` defaults `onHand` to `false` when the input omits it (BeanInput makes `onHand` optional).
- Produces (`drinkGuide.ts`):
  ```ts
  export type Leaning = Partial<Record<keyof Sliders, 'high' | 'low'>>;
  export interface GuideDrink { id: string; name: string /* lowercase, matches drinkType option values */;
    description: string; howTo: string[]; hasMilk: boolean;
    suits: { roast: RoastLevel[]; process: Process[]; families: string[] /* flavour-tag parents */; leaning: Leaning } }
  export const DRINK_GUIDE: GuideDrink[];          // >= 25; includes every seeded drink type except 'other'
  export function findGuideDrink(name: string): GuideDrink | undefined;   // case-insensitive
  export function suggestDrink(input: { bean: Bean; myAvg: SliderAvg; triedTypes: string[] }): GuideDrink;
  export async function addGuideDrinkToTypes(db: JournalDB, g: GuideDrink): Promise<OptionRecord>; // no-op returns existing when present
  ```
  Must include `cuban cortadito` (families nutty/cocoa, sweet; roast medium…dark; leaning body high), `classic latte` is the seeded `latte`. Content is the builder's; descriptions ≤ 90 chars, how-to 2–4 short steps.
  **suggestDrink score** (highest wins; ties → guide order): +2 if `bean.roastLevel` in `suits.roast`; +1 if `bean.process` in `suits.process`; +1 per family in `suits.families` whose name or any of its seed sub-tags occurs (case-insensitive) in `bean.roasterNotes`; +1 per leaning met (`high`: avg ≥ 6, `low`: avg ≤ 4; null never meets); −5 if `name` is in `triedTypes`. Always returns a drink.
- Produces (`collections.ts`):
  ```ts
  export interface BestAs { drinkType: string; avg: number; n: number }
  export interface CupboardItem extends BeanView { daysSinceRoast: number | null; bestAs: BestAs | null; tryNext: GuideDrink }
  export interface PairStat { drinkType: string; beanId: ID; beanName: string; roasterName: string; avg: number; n: number }
  export interface FavouriteView extends Favourite { stat: PairStat }
  listCupboard(db, now?: number): Promise<CupboardItem[]>       // onHand && !deleted; order: most recent drink with bean desc, then name
  setOnHand(db, beanId: ID, onHand: boolean): Promise<void>
  setWouldRebuy(db, beanId: ID, v: boolean): Promise<void>
  listBestBeans(db): Promise<BeanView[]>                         // drinkCount > 0; avg desc, drinkCount desc, name
  listPairs(db): Promise<PairStat[]>                             // logged (drinkType, beanId) pairs; avg desc
  listFavourites(db): Promise<FavouriteView[]>                   // rank asc, ties by id; skips deleted favourites and deleted beans
  addFavourite(db, drinkType: string, beanId: ID): Promise<Favourite>   // rank = last + 1; returns existing if the pair is already ranked
  moveFavourite(db, id: ID, toIndex: number): Promise<void>      // rank = midpoint of new neighbours (or ±1 at ends); updates only that record
  removeFavourite(db, id: ID): Promise<void>                     // soft delete
  ```
  `bestAs`: group the bean's drinks by drinkType; highest avg, ties → higher n, then name. `daysSinceRoast`: whole days from `roastDate` (local midnight) to `now`; null when absent.
- Produces (`profile.ts`): `export type Period = '3m'|'6m'|'1y'|'all'`; `export function periodStart(p: Period, now: number): number` (calendar months back via `Date#setMonth`; `'all'` → `-Infinity`). Callers filter `drinks` by `at >= periodStart` before `computeProfile`.

- [ ] **Step 1: Write the failing tests:**
  - `snapshot without favourites or onHand loads with defaults` — v1 snapshot lacking both → `migrateSnapshot` result has `favourites: []` and each bean `onHand: false`; `exportSnapshot` keys now include `'favourites'` (update the existing key-list test).
  - `saveBean defaults onHand false; setOnHand puts bean in cupboard` — `listCupboard` empty, then contains it.
  - `cupboard item for an untouched bean` — no drinks, no roastDate, empty notes → `bestAs null`, `daysSinceRoast null`, `tryNext` defined.
  - `bestAs picks highest-rated drink type` — latte 5, latte 4, espresso 4 → `{ drinkType: 'latte', avg: 4.5, n: 2 }`.
  - `daysSinceRoast counts whole days` — roastDate `'2026-12-01'`, now = 2026-12-13 10:00 local → `12`.
  - `listBestBeans ranks by score then count` — A avg 4.5 n 2, B avg 4.5 n 1, C no drinks → `[A, B]`.
  - `favourites: add, reorder, remove` — add 3 pairs, `moveFavourite(third, 0)` → order third, first, second and only one record's `updatedAt` changed; `addFavourite` same pair again returns existing id; `removeFavourite` hides it.
  - `favourites hide deleted beans and keep stable order on equal ranks` — two favourites with equal `rank` list in id order; `deleteBean` on one hides it.
  - `suggestDrink matches chocolatey medium roast to cuban cortadito` — bean roast `medium`, process `natural`, notes `'milk chocolate, brown sugar'`, myAvg body 7, tried `[]` → `'cuban cortadito'`.
  - `suggestDrink avoids tried drinks` — same bean, tried `['cuban cortadito']` → not `'cuban cortadito'`.
  - `guide covers every seeded drink type and has >= 25 entries` — each seeded drinkType except `other` has `findGuideDrink`.
  - `addGuideDrinkToTypes adds once with hasMilk`.
  - `periodStart 3m and all` — now 2026-12-09 → 2026-09-09 same time; `'all'` → `-Infinity`.
- [ ] **Step 2:** `npx vitest run src/guide src/db src/sync src/profile` → new tests FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npx vitest run` → all PASS; `npm run build` OK.
- [ ] **Step 5:** Commit `feat: cupboard, favourites, drink guide and profile periods`.

---

### Task 7b: UI design session with the owner (interactive gate)

Not a coding task and not delegated to a subagent: run in the main session with the owner. Use the `frontend-design:frontend-design` skill for direction.

**Files:**
- Create: `docs/design/` (approved mockups as HTML + phone screenshots), `docs/design/DECISIONS.md`, `src/styles/tokens.css`

**Interfaces:**
- Produces: `src/styles/tokens.css` (colour, type, spacing, radius, shadow, motion variables, font families incl. the handwriting face) and approved mockups for **Log a drink**, **Journal**, **Cupboard**, **Hall of Fame**, **Bean detail**, **Drink guide entry**, **Profile**, which Tasks 8–12 implement.

- [ ] **Step 1:** Ask the owner for references: apps, roaster websites/packaging (e.g. Onyx) or cafés whose look they like or dislike, light vs dark preference, and how it should feel in the hand at a café.
- [ ] **Step 2:** Build 2–3 distinct visual directions, each shown as the **Log a drink** screen at 360×800 with real-looking content, as a private page the owner can open **on their S21**. Owner picks one (or a blend).
- [ ] **Step 3:** Iterate on the chosen direction with the owner — type, colour, density, slider and star feel, tag chips, photo treatment — until they say it's right. Expect several rounds; don't rush this.
- [ ] **Step 4:** Extend the approved direction to Journal (diary style, handwritten notes, drink photos), Cupboard, Hall of Fame, Bean detail, Drink guide entry and Profile (period filter) mockups, navigated by the bottom bar only; owner approves each.
- [ ] **Step 5:** Write `tokens.css` and `DECISIONS.md` (what was chosen and why, rejected options, cover rule: bag photo else generated print); commit `design: approved ui direction and tokens`.

---

### Task 8: App shell, visual direction and Journal screen

**Files:**
- Create: `src/styles/app.css`, `src/styles/fonts.ts`, `src/ui/components/BottomNav.tsx`, `src/ui/components/Stars.tsx`, `src/ui/components/BeanCover.tsx`, `src/ui/components/GeneratedPrint.tsx`, `src/ui/screens/Journal.tsx`
- Modify: `src/App.tsx`, `package.json` (font packages)
- Test: `src/ui/screens/Journal.test.tsx`, `src/ui/components/Stars.test.tsx`, `src/ui/components/BeanCover.test.tsx`

**Interfaces:**
- Consumes: `listDrinks`, `ensureSeeds` (Task 2), `usePhotoUrl` (Task 3), `SyncBanner` (Task 7).
- Produces: `Stars({ value: number; onChange?: (v: number) => void; size?: 'sm'|'lg' })` — interactive when `onChange` given; tapping left half of a star = x.5. Bottom nav (fixed): **Journal `/`, Cupboard `/cupboard`, Hall of Fame `/fame`, Profile `/profile`, Settings `/settings`**; no top tab row; floating "Log a drink" button on Journal. App calls `ensureSeeds(db)` on startup. Fonts (Geist, Instrument Serif, the approved handwriting face) are bundled from npm `@fontsource*` packages, never fetched from a CDN.
  `GeneratedPrint({ seed: string; name: string })` — deterministic art for a bean (same seed → same output) in the approved mockup style. `BeanCover({ bean: Bean; size })` — first bag photo via `usePhotoUrl` when `photoIds.length`, otherwise `GeneratedPrint` (also while the photo is loading or failed).
  Journal is a diary, per the approved mockup: entries grouped under date headings (e.g. "Tuesday 9 December"); each entry shows drink type, bean name + roaster (or `unknownBeanLabel` / "Unknown bean"), place, time, rating, up to 3 tags, the drink photo when `photoId` is set, and `notes` in the handwriting face when non-empty. Tap → `/log/:id` (edit). Search input filters via `listDrinks({search})`. Empty state copy: **"No drinks yet. Had something great? Log it."**

- [ ] **Step 1:** Read `docs/design/DECISIONS.md` and the approved mockups; import `tokens.css` (from Task 7b — do not change it without the owner).
- [ ] **Step 2: Write the failing tests:** `Stars: tapping 4th star left half sets 3.5`, `Stars: renders 4.5 as four full and one half`, `BeanCover: shows generated print without photos and photo when present`, `GeneratedPrint: same seed renders identical markup`, `Journal: shows empty state`, `Journal: lists drinks newest first grouped by day`, `Journal: shows notes in handwriting class only when present`, `Journal: search filters list`, `BottomNav: has the five destinations`.
- [ ] **Step 3:** `npx vitest run src/ui` → FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** `npx vitest run src/ui` → PASS. Take Playwright screenshots at 360×800 (deviceScaleFactor 2), compare against the approved mockup, and get the owner's OK.
- [ ] **Step 6:** Commit `feat: app shell and journal screen`.

---

### Task 9: Log / edit a drink (core screen)

**Files:**
- Create: `src/ui/screens/LogDrink.tsx`, `src/ui/components/Slider.tsx`, `src/ui/components/TagPicker.tsx`, `src/ui/components/Combo.tsx`, `src/ui/components/PhotoInput.tsx`
- Test: `src/ui/screens/LogDrink.test.tsx`

**Interfaces:**
- Consumes: Task 2 repo (`saveDrink`, `saveBean`, `findOrCreateRoaster`, `findOrCreatePlace`, `lastUsedPlaceId`, `listOptions`, `saveOption`, `deleteDrink`), `savePhotoFromFile` (Task 3), `Stars` (Task 8).
- Produces: routes `/log` (new) and `/log/:id` (edit, with Delete). Layout per spec §8 sketch, top to bottom: drink type (chips of drink types, current selection highlighted), place (`Combo`: Home + previous cafés, type to add new), bean (`Combo`: existing beans "Name · Roaster", **"+ New bean"**, **"Unknown bean"** with optional label field), milk (only when the drink type `hasMilk`), four `Slider`s (untouched = null, shown as "–"; tap the label to clear), `TagPicker` (categories expand to sub-tags; "+" adds a custom tag via `saveOption`), notes textarea, optional drink photo, `Stars`, Save.
  - **"+ New bean" inline:** roaster (Combo over roasters, type to add), bean name, optional bag photo (camera: `accept="image/*" capture="environment"`). Saves bean with defaults `origin ''`, `process 'unknown'`, `roastLevel 'unknown'`, `roasterNotes ''`, `wouldRebuy false`; full details editable later on the bean page.
  - Save disabled until drink type and rating are set. On save → navigate to `/`. Photo failure (`PhotoError`) shows **"Couldn't read that photo — saved without it."** and the drink still saves.
  - Place defaults to `lastUsedPlaceId`; drink type defaults to the last used drink type.
  - Query prefill: `/log?bean=<id>&type=<drinkType>` (from a guide entry's "Log this") preselects both; an unknown `type` from the guide is added with `addGuideDrinkToTypes` on save.
  - A bean created inline while the place is Home is saved with `onHand: true`.
- [ ] **Step 1: Write the failing tests:**
  - `save disabled until drink type and rating chosen`.
  - `logs a cortado at a new cafe with a new bean` — type café "Onyx Coffee Lab", new bean roaster "Onyx" name "Geometry", sliders acidity 6, tag berry, notes, rating 4.5 → `listDrinks` returns one drink with those values and `beanName 'Geometry'`, `roasterName 'Onyx'`.
  - `milk field shown only for milk drinks` — espresso: absent; latte: present.
  - `unknown bean saves with label` — label "house espresso" → `beanId null`, `unknownBeanLabel 'house espresso'`.
  - `untouched sliders save as null`.
  - `photo failure still saves drink and shows message` (inject failing decoder via props/context).
  - `edit loads existing drink and delete removes it`.
  - `prefill from guide selects bean and drink type`.
  - `new bean logged at home goes in the cupboard; at a cafe it does not`.
- [ ] **Step 2:** `npx vitest run src/ui/screens/LogDrink.test.tsx` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same command → PASS. Playwright screenshots at 360×800 compared against the approved mockup; confirm one-handed use (Save reachable, no horizontal scroll); get the owner's OK.
- [ ] **Step 5:** Commit `feat: log and edit drinks`.

---

### Task 10: Cupboard, Hall of Fame, drink guide entry and bean pages

**Files:**
- Create: `src/ui/components/RadarChart.tsx` (spec below in Task 11's Interfaces; built here because the bean page uses it), `src/ui/screens/Cupboard.tsx`, `src/ui/screens/HallOfFame.tsx`, `src/ui/screens/GuideEntry.tsx`, `src/ui/screens/BeanDetail.tsx`, `src/ui/screens/BeanEdit.tsx`
- Test: `src/ui/screens/Cupboard.test.tsx`, `src/ui/screens/HallOfFame.test.tsx`, `src/ui/screens/BeanDetail.test.tsx`

**Interfaces:**
- Consumes: Task 7c (`listCupboard`, `setOnHand`, `setWouldRebuy`, `listBestBeans`, `listPairs`, `listFavourites`, `addFavourite`, `moveFavourite`, `removeFavourite`, `findGuideDrink`), Task 2 (`getBeanDetail`, `saveBean`, `deleteBean`), `BeanCover`, `Stars`, `PhotoInput`, `Combo`.
- Produces: routes `/cupboard`, `/fame`, `/guide/:id`, `/beans/:id`, `/beans/:id/edit`, `/beans/new`.
  - **Cupboard:** one card per `CupboardItem`: cover, name, roaster, "Roasted N days ago" (when known), **Rebuy** switch (saves immediately), **Best as** `drinkType ★avg (n)` or "Not tried yet", **Try** `tryNext.name` → `/guide/:id?bean=<beanId>`, **Finished** (sets `onHand` false; undo toast). "+ Add a bag" → `/beans/new` (saved with `onHand: true`). Empty state: **"Nothing in the cupboard. Add the bags you have at home."**
  - **Guide entry:** name, description, how-to steps, "Log this" → `/log?bean=<bean>&type=<name>` (bean param passed through when present).
  - **Hall of Fame:** two sections. **My ranking** — numbered list of `FavouriteView` (cover, "Drink with Bean", ★avg (n)); drag handle reorders (pointer drag on touch; also Move up/Move down buttons for accessibility) via `moveFavourite`; remove; "+ Add a favourite" opens a picker over `listPairs` not already ranked. **Best beans** — `listBestBeans` with rank, cover, name, roaster, ★avg, drink count, rebuy badge; tap → bean page. Empty states: **"Rank the drinks you can't stop thinking about."** / **"Rate a few drinks and your best beans appear here."**
  - **Bean detail:** cover hero (photo carousel when several photos, generated print otherwise), facts, **In my cupboard** switch, **Would rebuy** switch, where-to-buy link (new tab when URL), "Bag says / You tasted", average taste, drinks list (tap → `/log/:id`), Edit, Delete (confirm: **"Delete this bean? Its N drinks will be kept as 'unknown bean'."**).
  - **Bean edit:** all `Bean` fields incl. `onHand`; add/remove bag photos (first = cover).
- [ ] **Step 1: Write the failing tests:** `cupboard shows best as and try for a bag`, `cupboard rebuy switch saves`, `finished removes bag from cupboard`, `try opens guide entry and log this prefills`, `hall of fame move up reorders my ranking`, `add favourite only offers logged pairs`, `best beans ranked by score`, `bean detail in-my-cupboard switch`, `delete bean keeps drinks as unknown`.
- [ ] **Step 2:** `npx vitest run src/ui/screens/Cupboard.test.tsx src/ui/screens/HallOfFame.test.tsx src/ui/screens/BeanDetail.test.tsx` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same command → PASS; screenshots at 360×800 compared against the approved mockups (incl. a drag in progress); get the owner's OK.
- [ ] **Step 5:** Commit `feat: cupboard, hall of fame, guide and bean pages`.

---

### Task 11: My tasting profile screen

**Files:**
- Create: `src/ui/screens/Profile.tsx` (`RadarChart` comes from Task 10)
- Test: `src/ui/screens/Profile.test.tsx`

**Interfaces:**
- Consumes: `computeProfile` (Task 4); raw tables from `db`.
- Consumes (also): `Period`, `periodStart` (Task 7c).
- Produces: route `/profile`. A segmented period filter at the top — **3 months · 6 months · 1 year · All time** (default All time) — filters drinks by `at >= periodStart(p, Date.now())` before `computeProfile`; every section below follows it. Sections in order: headline (if any); radar chart of four sliders with two overlays — **"Your favourites (4★+)"** vs **"Everything"** (axes 0–10, null axes drawn at 0 and labelled "–"); top flavour tags as chips with counts; "What you rate highest" — one small list per attribute (origin, process, roast, roaster, drink type) showing key, avg stars, n; "Bag vs you" list. `RadarChart({ series: { label: string; values: SliderAvg; tone: 'primary'|'muted' }[] })` — plain SVG with accessible `<title>` and a text table fallback.
  Empty state (`!enough`): **"Rate at least 5 drinks and your tasting profile will start to appear. (N so far)"**.
- [ ] **Step 1: Write the failing tests:** `shows empty state with count under 5`, `shows headline and attribute lists with enough data`, `radar chart has accessible title`, `period filter excludes older drinks` (6 drinks, 2 older than 3 months → 3 months shows the empty state "(4 so far)").
- [ ] **Step 2:** `npx vitest run src/ui/screens/Profile.test.tsx` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same command → PASS; screenshots at 360×800 compared against the approved mockup; get the owner's OK.
- [ ] **Step 5:** Commit `feat: tasting profile screen`.

---

### Task 12: Settings

**Files:**
- Create: `src/ui/screens/Settings.tsx`
- Test: `src/ui/screens/Settings.test.tsx`

**Interfaces:**
- Consumes: `useSync`, `Auth` (Tasks 6–7); `downloadBackup`, `importBackup` (Task 5); `listOptions`, `saveOption` (Task 2).
- Produces: route `/settings` with:
  - **Google Drive:** not configured → "Sync isn't set up yet — see SETUP.md". Otherwise Connect / Sync now / Disconnect, last sync time ("Last synced 10:42 today"), pending count, last error text.
  - **Backup:** "Export backup file" and "Import backup file" (file picker; shows "Imported N records and M photos" or the error).
  - **Drink types / Flavour tags / Milk options:** list with hide/unhide and add; seeded entries can be hidden but not deleted.
  - App version (from `package.json`) at the bottom.
- [ ] **Step 1: Write the failing tests:** `shows not-configured message when no client id`, `sync now calls syncNow(true)`, `import shows error for bad file and success count for good file`, `hiding a drink type removes it from log screen options`.
- [ ] **Step 2:** `npx vitest run src/ui/screens/Settings.test.tsx` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same command → PASS; screenshots at 360×800 in the approved style; get the owner's OK.
- [ ] **Step 5:** Commit `feat: settings screen`.

---

### Task 13: PWA, deploy pipeline, owner guide and end-to-end smoke test

**Files:**
- Modify: `vite.config.ts`
- Create: `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/maskable-512.png` (simple generated cup mark in the palette's colours), `.github/workflows/deploy.yml`, `SETUP.md`, `playwright.config.ts`, `tests/e2e/smoke.spec.ts`

**Interfaces:**
- Consumes: everything.
- Produces:
  - `vite-plugin-pwa` with `registerType: 'prompt'` (show **"New version available — Reload"** toast; also used by the `newer-schema` banner), manifest: name **"Espresso Journal"**, short_name **"Espresso"**, `display: 'standalone'`, `start_url`/`scope` `/Coffee/`, theme/background colours from tokens. Workbox precaches the app shell; Google endpoints are network-only.
  - `deploy.yml`: on push to `main` → `npm ci`, `npm test`, `npm run build` with `VITE_GOOGLE_CLIENT_ID: ${{ vars.GOOGLE_CLIENT_ID }}`, deploy `dist/` with `actions/upload-pages-artifact` + `actions/deploy-pages`.
  - `SETUP.md` for a non-developer, numbered, with exact click paths: (1) the repo is `YompsDoops/Coffee`; merge to `main`, enable Pages (Source: GitHub Actions); app URL is `https://yompsdoops.github.io/Coffee/`. (2) Google Cloud: create project → enable Google Drive API → OAuth consent screen (External, app name, own email, scope `drive.file`, publish to **In production** — no verification needed for this scope; expect the "unverified app" screen once) → Credentials → OAuth client ID (Web application) with authorised JavaScript origin `https://yompsdoops.github.io` → copy client ID. (3) GitHub repo → Settings → Secrets and variables → Actions → Variables → `GOOGLE_CLIENT_ID`; re-run deploy. (4) On the S21: open the URL in Chrome → ⋮ → **Add to Home screen / Install app** → open → Settings → Connect Google Drive. (5) Updating the app later. (6) Never change the repo name or username without exporting a backup first (Drive access is tied to the address).
- [ ] **Step 1: Write the failing e2e test** `tests/e2e/smoke.spec.ts` (Playwright, viewport 360×800, against `npm run preview`):
  - `log a drink offline-first and see it everywhere` — open app, Log a drink → latte at Home, new bean Onyx "Geometry", acidity slider, tag "berry", notes "jammy", 4.5 stars, Save → Journal shows the latte with the note; Cupboard shows Geometry with "Best as latte"; toggle Rebuy; Hall of Fame Best beans lists Geometry; add "latte with Geometry" to My ranking; Profile shows empty state "(1 so far)".
  - `manifest and service worker are served` — `/Coffee/manifest.webmanifest` 200 with `display: standalone`; `navigator.serviceWorker.ready` resolves.
- [ ] **Step 2:** `npx playwright test --trace off` → FAIL.
- [ ] **Step 3:** Implement PWA config, icons, workflow, `SETUP.md`.
- [ ] **Step 4:** `npm test && npm run build && npx playwright test --trace off` → all PASS.
- [ ] **Step 5:** Commit `feat: pwa, deploy workflow and setup guide`.

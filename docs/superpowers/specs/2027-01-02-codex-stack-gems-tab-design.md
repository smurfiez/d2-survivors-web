# Stackable Horadric Codex + D2R-style Gems Tab

*2027-01-02 — approved in conversation (brief: "can we make codexes stackable? Also I'd like
a separate stash tab for gems and a 'collect gems' button"; "gems" = jewels, the socketable
items; "I'd like it the way d2r does it".)*

## Intent and why

Two inventory-quality-of-life changes for D2 Survivors:

1. **Horadric Codex stacks.** Extra Codex books (2×2 each) fill inventory and stash space. They
   should stack like Larzuk's Essence does today, so a player can hold many while still reading
   one per right-click for +1 Skill Modifier Point.
2. **Dedicated Gems tab.** Jewels ("gems" in the request; the game's own name is jewels) should
   live on their own account-wide stash tab, like Diablo II: Resurrected's Reign of the Warlock
   dedicated tab: account-wide, separate from the standard shared tabs, only its item kind
   allowed, and items sent from the inventory are auto-routed into it no matter which tab is
   open. On that tab the big Collect stone becomes **Collect gems**, which sweeps all jewels
   from the inventory into the tab.

## Goals

- Codex items stack up to `STACK_MOST` (99), with `Item.count` as essences use it. Picking a
  Codex up joins a stack; right-clicking reads one off the stack; selling to Charsi sells the
  whole stack at unique price × count; dropping in a run drops the whole stack; discarding
  between runs discards the stack. Online/replay rules accept the stack and count reads.
- New account-wide grid tab **Gems** (10×12), placed between the six shared tabs and Uniques:
  `stashTabs.gems`. It accepts jewels only. Jewels may still lie in any other tab.
- D2R-style auto-routing: Ctrl-click from the inventory (`toStash`) and the phone's move-to-stash
  (`moveHeld`) route a jewel to the Gems tab regardless of the open tab; if the Gems tab is
  full, fall back to the open tab if it can take the item; otherwise refuse (`tabRoom`).
  Explicit cell drops (`putDown`) are not rerouted, only checked for jewels-only on the Gems tab.
- On the Gems tab the big Collect stone becomes **Collect gems**: moves every jewel in the
  hero's inventory into the Gems tab (first free cells, up to 100 in inventory), leftovers stay
  in the inventory, hint says how many went in, refuses with a line when the tab is full or no
  jewels are in the bag. Other tabs keep Collect for Uniques; Sort stays available on Gems.
- Save version 27, save codes, server layout rules, end-of-run junking, leaderboard packing,
  docs, translations, replay mirror and build lock updated.

## Non-goals

- No socketable gem item types (chipped..perfect) are added; jewels are rolled items and do
  not stack by type. The Codex is the only new stack.
- No per-type grid slots or "Chronicle" collection for jewels; the Gems tab is an ordinary
  10×12 grid like the shared tabs.
- No auto-routing of jewels found on the ground at pickup time; only moves into the stash
  (`toStash`, `moveHeld`) route.
- No change to existing essence stacking, Uniques tab rules, or the Uniques Collect button on
  other tabs.

## Approaches considered

- **Codex stack**: (chosen) reuse the essence stack machinery (`Item.count`, `sameStack`,
  `fillStacks`, `stackCount`/`setCount`, count badge, Quantity line) widened to the Codex.
  Alternative — a save-side codex counter like essences' `Save.essences` — rejected: a Codex
  sits in inventory/stash cells, can be sold/dropped, and must remain a normal item.
- **Gem storage**:
  1. Dedicated shared grid tab "Gems" (10×12), jewels-only, badge/tab like the Uniques page;
     big stone becomes Collect gems on that tab, pulling from inventory only. **(chosen)**
  2. Same tab but Collect gems pulling from every stash tab too — rejected: consistent with
     Uniques Collect's inventory-only rule (HOR-8407).
  3. An ordinary shared tab merely labelled Gems with a second button — rejected: no
     enforcement, cluttered footer.
- **D2R behaviour** (user: "the way d2r does it"): account-wide dedicated tab outside the
  numbered shared tabs, contents restricted to its item kind, and auto-routing of moves into
  the stash to the matching tab. D2R also stacks gems per type in those tabs; jewels here are
  rolled (random affixes/rare), so there is no per-type stacking — the Gems tab holds distinct
  jewels in its grid. Recorded as a deliberate divergence.

## Design

### A. Stackable Horadric Codex

**Item and save shape**
- `questItems.ts`: `readQuestItem` accepts `count` for the Codex (`base === 'hcx'`): integer
  >= 2, capped at `STACK_MOST` (99) as `readItem` does for essences. A stack of 1 writes no
  `count` (`items.ts setCount`).
- `items.ts`:
  - `isStackable(item) = isEssence(item) || isCodex(item)`.
  - `sameStack(a, b)`: two essences of the same base, or two Codexes.
  - `fillStacks(items, item)`: works for any `isStackable`, unchanged merge loop.
  - `takeOne(stack)`: works for any `isStackable` (used by lift/use paths that already use it
    for essences; Codex stack extraction not required elsewhere).
  - `stackLines(item)`: for a Codex return the Quantity line only (same text as essences,
    `${ItemStats1i || 'Quantity:'} ${stackCount(item)}`).
- `describeQuestItem` / `describeItem`: Codex box shows the Quantity line (always, as essences
  do) before/with its existing lines; price from `sellPrice` already multiplies `stackCount`.
- `character.ts showStack`: draw the count badge for `isStackable` when count >= 2 (was essence
  only), in both web and replay mirror.

**Pickup, moving, reading, selling, dropping**
- `Game.carry` (run pickup into inventory): before placing in a free cell, call `fillStacks` on
  the inventory for a stackable; if the whole stack merged, still write save/return true; a
  remainder places as today.
- `saveActions.ts`:
  - `stacksTake` guard becomes `isStackable(item)` so `toStash`/`fromStash` join Codex stacks
    with room before placing a new cell, as essences do.
  - `readCodex`: requires `isCodex(item)`, `addModPoint(save, cls)`; on success if
    `stackCount(item) > 1` set count to count-1, else lift it out. Refusal at max points
    leaves the stack untouched.
- `Game.readCodex` (run path `runOwns`): same decrement-or-remove on the found item, both web
  and replay mirror.
- Sell (`sell` action / Charsi): whole stack sold for `sellPrice` × count; Codex is unbound so
  already sellable. Drop in a run drops the whole stack item (floor pickup merges back on
  pickup). `discardHeld` already deletes the held item (whole stack).
- Place/merge nuance: manual `putDown` of a Codex onto a grid cell keeps existing drop/swap
  semantics; merging happens on pickup, `toStash` and `fromStash`.

**Online / replay**
- `online/itemCheck.ts countFault`: allow `count` (2..`STACK_MOST`) when `isCodex(item)` as
  well as essences. Comments updated. `onlineItemFault`/`addedItemFault` inherit this.
- `online/serverRules.ts`:
  - Replace `codexesOf` (set of ids) with weighted Codex counts by item id
    (`codexCountsOf`: id → stackCount for every Codex in `itemsOf(save)`).
  - `runWriteFault`: `raised = modPoints(after, cls) - modPoints(before, cls)`; allowance
    `read` = total decrease of Codex counts on ids held before (sum over before ids of
    `max(0, beforeCount - afterCount)`), and `runReadCodexes` rewritten for counts: the run
    started with S (by id), after holds A; consumed from start = S - Σ min(start_i, after_i);
    new Codex held from the run = A ids not in start (count); total allowed reads over the run
    = consumedFromStart + max(0, run.found - newHeld), where `run.found` is the run's claimed
    Codex drops (0/1). This keeps the HOR-7684/HOR-7090 rule intact for stacked Codexes.
  - `stashTabs.gems` layout check (see B).
- `runPatch.ts`: `MOVED` already allows `count`; `gainsOf`'s existing size/stacked logic covers
  Codex stack growth. `leaderboard/pack.ts` already packs any `count > 1`; confirm roll checks
  (`onlineItemCheck`) pass with Codex stack.
- Tests to cover: reading one from a stack in camp save action and in a run; pickup merge;
  Charsi sale price; online `countFault`; accepted run read from a stack; refused point gain
  with no stack decrease; replay/wipe rules unaffected.

### B. Gems tab (jewels)

**Model and save**
- `itemGrid.ts`: `export const GEMS_TAB = 'gems' as const`;
  `StashTab = 'personal' | SharedTab | 'gems'`; `STASH_TABS = ['personal', ...SHARED_TABS,
  'gems']`; `STASH_PAGES = [...STASH_TABS, 'uniques']` (Gems before Uniques).
  `SHARED_TABS` stays the six numbered tabs. Helper `stashTabAccepts(tab, item)` (or
  `isJewelTab(tab) && item.type !== 'jewel'`) in `itemGrid.ts`, no new import needed beyond
  `Item` type (already imports from items.ts), mirrored byte-identically.
- `meta.ts`: `StashTabId` union includes `'gems'`; `STASH_TAB_IDS = [...SHARED_TABS, 'gems',
  ...CLASSES]`; StashTabs type includes `gems`. `readStashTabs`: strict import refuses a
  non-jewel on the gems tab (`NOT_A_SAVE`); a stored save moves non-jewels out of gems to the
  first shared tab with room (else shared1 loose, as `stashShared` does), preserving items.
  `SAVE_VERSION` 26 → 27. `putBackTo` skips the gems tab unless the item is a jewel;
  `putBackLine` names the Gems tab ("went to the Gems tab"). `firstStashTab` unchanged (starts
  personal then numbered shared tabs; never auto-opens Gems). `stashItems`, `stashTabOf`,
  grids loops inherit gems via `STASH_TABS`/`STASH_TAB_IDS`.
- Rollback safety: add a v27 `DROPPED_BELOW` entry (`path[0] === 'stashTabs' && path[1] ===
  'gems'`) in both `meta.ts` copies so a v27 save loaded and resaved by a v26 build keeps the
  Gems tab aside and `bringNewerBack` returns its jewels to `stashTabs.gems` (v18's
  `NEW_SHARED_TABS` rule as the model). Surviving Codex stacks' `count` comes back through the
  existing item-field merge from the aside; a Codex consumed on the old build (point gained)
  stays consumed. Add a rollback test modeled on the six-shared-tabs recovery test.
- Save codes / import: accepted keys now include gems; old saves load with no gems list
  (empty tab); test round-trip and old-save case in `sixStashTabs.test.ts` or a new
  `gemsTab.test.ts`.
- `uniquesTab.ts` / collect: unchanged; Uniques keeps only uniques/sets/runewords.

**Rules and actions**
- `saveActions.ts` (must stay byte-identical with replay mirror):
  - New refusal `'jewels'` ("Only jewels go here") used for a non-jewel put down directly on a
    Gems tab cell (`putDown`).
  - `putDown` stash grid: if `name === 'gems'` and held item is not a jewel → `no('jewels')`.
  - `toStash`: after item lookup and before Uniques handling, if `isJewel(item)` and
    `page !== 'gems'`: target = gems if `roomFor(gemsTab, item, STASH)` exists, else the open
    page (if it is `uniques` or has no room, `no('tabRoom')` — never a silent drop). If the
    item is not a jewel and `page === 'gems'`: auto-sort to the first numbered shared tab
    (`SHARED_TABS` order) with room, else `no('tabRoom')` (D2R sends a non-gem move to the
    normal shared stash). Bound check stays before as today (jewels are never bound).
    Placement uses target tab with existing `fillStacks`/`roomFor` flow.
  - `moveHeld`: same routing decision for a non-stash-held item moved to the stash: jewel →
    gems if room, else open page (refused if uniques or full); non-jewel → first numbered
    shared tab with room when `page === 'gems'`, else the open page; `page === 'uniques'`
    still `keepHeld` for uniques only, with a jewel routed to Gems (if full, `no('tabRoom')`).
  - New step `collectGems` (`ActionBody { kind: 'collectGems'; cls }`): moves every jewel in
    the inventory into `stashTabs.gems` in inventory order using `roomFor`/`put`; stops when
    tab is full; returns `done({ item: firstMoved, count })`; if no jewels in inventory
    `no('nothing')`; if none fit `no('tabRoom')`. Tab list may be created lazily.
  - Helper module `gemsTab.ts` (new, mirrored byte-identically, or logic kept in
    `saveActions.ts` plus UI text in a mirrored module): exporting `collectableJewels(save,
    cls)` (count of jewels in inventory), `collectJewels(save, cls)` (mutates save, returns
    moved items), and message helpers:
    - `COLLECT_GEMS_BUTTON = 'Put every jewel from your inventory in the Gems tab'`
    - `collectGemsLine(count)`: `'No jewels to collect'` / `'1 jewel to collect'` / `'# jewels to collect'`
    - `collectGemsTapAgain(count)`: touch second-tap confirmation
    - `collectedGemsLine(count)`: `'1 jewel put in the Gems tab'` / `'# jewels put in the Gems tab'`
    - `NOTHING_TO_COLLECT_GEMS = 'Nothing to collect'`
  - `online/actionCheck.ts` (byte-identical mirror): add `collectGems` reader (`cls` only).
  - `commands.ts` `SCREEN_CALLS.gear`: add `'collectGems'` so a mid-run stash collection is
    logged/replayed like `collectAll`.
- `online/serverRules.ts`: add `stashTabs.gems` to the rules: grid layout (`laysOut` on STASH)
  and jewels-only check (every item is a jewel).
- End-of-run junking (`online/src/junkLoot.ts`) needs no gems-specific edit: its `PLACES`
  walk already covers all of `stashTabs` and `NEVER_KEPT` already takes jewels of any rarity.
  `online/refusedItems.ts` is essences-only and stays untouched (do not add `gems` to
  `giveEssencesBack`'s grid list: essences must never land on the Gems tab). Its `spotsOf`
  generic walk already finds items in any stash tab.
- All fallback placement loops over `STASH_TABS` filter through `stashTabAccepts(grid, item)`
  so a non-jewel never lands on Gems and trips the server layout rule: `saveActions.ts`
  `craftClaim`, `meta.ts` `buybackRoom` and `keepGear`, `online/craftTakeBack.ts` `stowFor`,
  plus `meta.ts` `putBackTo`. `stashShared` / `gearSets.ts` / `giveEssencesBack` stay on
  numbered `SHARED_TABS` only.
- `online/runPatch.ts`: `stashTabs` top-level already account-writable; no key restriction
  needed for `gems` (only class ids are restricted). `ruleFault` item-change rules already
  generic; verify a run moving a jewel into gems passes `layoutFault`/checks.
- `gearSets.ts`, `craftSave.ts`, `forgeAnvil.ts`, `cowLevel.ts` iterate `STASH_TABS`/`STASH`
  grids automatically; ensure loops that assume every non-personal tab is shared numbered
  (`SHARED_TABS` usages for fallback placement) remain numbered-only. `meta.ts` `stashShared`
  stays numbered-only.
- `gridSort.ts`: Sort works on gems tab via `GridName`; no changes beyond type.

**UI**
- `character.ts`:
  - `STASH_TAB_LABELS.gems = 'Gems'`; `STASH_TAB_NOTES` becomes a map for `'personal' |
    'shared' | 'gems'` with `gems: 'Only jewels go here'` (or map keyed by page); `plainStashTabs`
    draws the gems note and on gems tab the big button reads `Collect gems`, title/hover from
    `COLLECT_GEMS_BUTTON` + `collectGemsLine(stash.gems ?? 0)`, click calls the new
    `collectGems` callback (touch first tap asks via `collectGemsTapAgain`), greyed when count
    is 0. Sort still shown on gems.
  - `StashView` adds `gems?: number` (jewels in inventory available to collect).
  - `CharacterActions` adds `collectGems?: () => void`; `stashTabs$` signature gains the
    collectGems callback; `hud.ts` and `d2hud.ts` wiring updated in web and replay mirrors.
- `d2hud.ts`:
  - `STASH_TAB_WIDE.gems = 46` (or another width that fits the label at font16/font8; numbered
    tabs shrink by the formula; verify 9 tabs fit across the grid width).
  - Draw the tab button labelled `Gems`; note uses the gems note; `uniques` special case only
    for Uniques.
  - Big stone: on Gems tab, label `Collect gems`, hover lines `[COLLECT_GEMS_BUTTON white,
    collectGemsLine(gems) grey]`, action collects gems, greyed when `gems === 0`, frame/rect
    same `STASH_COLLECT` slot; on other tabs keep Collect for Uniques. Touch second-tap text
    `collectGemsTapAgain`. Sort remains beside it on Gems.
- `Game.ts`:
  - `stashView`: add `gems: collectableJewels(this.save, cls)`.
  - `gearActions`: add `collectGems` action calling `this.act({ kind: 'collectGems', cls })`:
    on success `landed(first)`, `hud.charLine(collectedGemsLine(count))`, refresh, stay on gems
    tab; on `nothing`/`tabRoom` show refusal (`NOTHING_TO_COLLECT_GEMS` / `'No room in the
    Gems tab'` via hud.refuse/charLine); pass into screen nodes.
  - `putDown` refusal handling: error `'jewels'` → show the refusal line (`Only jewels go
    here`) without dropping cursor. `toStash`/`moveHeld` errors already handled (`tabRoom`);
    add `'jewels'` similarly.
  - `openStashTab`: stash page type includes gems; wheel/switching works via `STASH_PAGES`.
- CSS: no new layout needed; existing `.stash-tab`, `.stash-collect`, `.stack-count` styles
  apply. Check gems tab button class behavior (`uniques` class only on uniques).

**Strings / translations**
New English player-facing strings go in `src/game/lang/ko.json`, `zh.json`, `zh-TW.json`
(and changelog entry lines too):
- `Gems` (tab label), `Only jewels go here`, `Collect gems`,
  `Put every jewel from your inventory in the Gems tab`, `No jewels to collect`,
  `# jewel to collect`, `# jewels to collect`, `Tap again to collect them`,
  `1 jewel put in the Gems tab`, `# jewels put in the Gems tab`,
  `Nothing to collect`, `No room in the Gems tab`, `Only jewels go here`,
  `Jewels only. Every hero can reach it.` (if note combines both — pick one exact copy in
  implementation and translate consistently), plus the meta putBack line
  `* went to the Gems tab`, plus changelog lines for both features.
Check `tests/koreanCoverage.test.ts`, `chineseCoverage.test.ts`,
`traditionalCoverage.test.ts` pass; add strings to `english-only.json` only if not
player-facing (avoid unless needed).

**Docs**
- `docs/reference/items.md`: document Codex stacking (stack size, read one, sell/drop rules,
  online checks) and the Gems tab (account-wide, jewels-only, auto-routing, Collect gems,
  save version 27).
- `docs/reference/code-map.md`: one-line entry for new `src/game/gemsTab.ts` (required by
  `tests/docs.test.ts`); update entries for touched files if their summaries mention tabs.
- `docs/reference/saves.md`: version 27 entry (Gems tab + stackable Codex; rollback and
  `DROPPED_BELOW` recovery as versions 13/18 describe).
- Optionally `docs/reference/menus-and-controls.md` stash tab descriptions if tests/docs
  reference; check `node tools/docs.ts check`.

## Constraints and sync

- Monorepo mirror: `apps/web/src/game/**` is mirrored by hand in `packages/replay/src/sim/**`.
  Files that are byte-identical today (`itemGrid.ts`, `questItems.ts`, `saveActions.ts`,
  `online/actionCheck.ts`, `online/refusedItems.ts`, `essences.ts`, `uniquesTab.ts`,
  `gridSort.ts`, `lootFilter.ts`) must stay byte-identical; `saveActions.ts` and
  `online/actionCheck.ts` parity is enforced by `check-repo-sync`. Differing mirror files
  (`items.ts`, `meta.ts`, `character.ts`, `d2hud.ts`, `hud.ts`, `online/serverRules.ts`,
  `online/itemCheck.ts`, `online/runPatch.ts`, `Game.ts`) get equivalent edits. New
  `gemsTab.ts` (if added) mirrored identically.
- Do not modify lock hashes by hand; after source edits: `bun run build:replay`, then
  `D2S_BUILD=<YYYYMMDD.N> bun run sync:lock`, update `apps/web/public/changelog.json[0]`
  build and add a new top entry with translations, run `bun run check:sync`, then tests.
  Never force-push, no deploy, no commits unless asked (implementation may commit by explicit
  path per workspace plan conventions if requested; default: leave uncommitted unless user
  asks—the plan will use TDD operations without pushing).
- Save version: bump `SAVE_VERSION` to 27 in web and mirror; update tests asserting 26
  (`tests/tierBoxes.test.ts`, `sixStashTabs.test.ts`, others found by running).
- Every new source file under `apps/web/src` requires a `docs/reference/code-map.md` entry.
- Keep unrelated dirty files untouched (`AGENTS.md`, `package.json`, `IMPLEMENTATION_PLAN.md`,
  scripts, etc.).

## Testing

- New/updated Vitest suites in `apps/web/tests`:
  - Codex stacking: `questItems` read/write count, `sameStack`/`fillStacks`, box Quantity
    line, sell price × count, `readCodex` save action decrements/removes; pickup merge through
    `Game.carry` if practical; online `countFault` acceptance and refusal (non-integer, >99,
    non-stackable types unchanged).
  - Gems tab: `STASH_TABS`/`STASH_PAGES`/labels; save round-trip + save code + strict import
    rejection of non-jewel on gems; stored save migrates stray non-jewel out; `toStash`
    auto-routing (jewel from inventory with any page open → gems; full gems → fallback open
    tab; non-jewel to gems refused `jewels`; `moveHeld` same); `putDown` non-jewel on gems
    refused; `collectGems` moves jewels from inventory until full, leaves rest, counts; Sort
    on gems; existing random save-action fuzz tests
    (`saveActionPicks.ts`, `stashNeverLoses.test.ts`) adjusted to respect jewels-only tab;
    online server rules accept valid gems tab and reject non-jewel; junking removes
    run-brought jewels from gems tab.
  - Online run rules: stacked Codex read accepted, point gain without count decrease refused,
    `runReadCodexes` with stack counts; `apps/web/online/test/saves.test.ts` update expected
    codex removed behavior for stack of 1 and add stack of N read.
- UI checks via existing plain/D2 hud rendering tests where available; at minimum unit-test
  strings/buttons helpers.
- Full verification: `bun run check:sync`, focused vitest suites, `bun run test` (fast gate),
  and relevant online/replay tests (`bun --cwd=apps/web ...` or root scripts per workspace).

## What is left to the builder

- Exact width constants for the Gems tab and `STASH_TAB_WIDE` (fit 9 tabs; font8 fallback
  exists); exact copy where two strings could combine ("Only jewels go here" note vs reach
  note).
- Exact helper placement (`gemsTab.ts` vs `saveActions.ts`) as long as saveActions/
  actionCheck parity and mirror parity hold.
- Whether non-jewel strays removed from `stashTabs.gems` on stored-save load go through
  `stashShared` or another first-room helper; must never lose items.
- Test file names/details and PR/changelog wording (must translate all three languages).

# Stackable Horadric Codex + D2R-style Gems Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development, superpowers:executing-plans, or the workspace's Single-agent mode to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Horadric Codexes stack to 99 with one-at-a-time reading, and the stash gains a D2R-style account-wide Gems tab for jewels with jewels-only placement, auto-routing from inventory, and a Collect gems button.

**Architecture:** Reuse the essence stack machinery (`Item.count`, `fillStacks`, `stackCount`/`setCount`, online `count` rules) for the Codex. Add `gems` as a shared grid tab in `itemGrid.ts`/`meta.ts` (`stashTabs.gems`, SAVE_VERSION 27) with jewels-only rules centralized in `itemGrid.ts stashTabAccepts`, a new mirrored `gemsTab.ts` for collect helpers/strings, and save-action routing in `saveActions.ts`. Mirror every sim edit into `packages/replay/src/sim/**`, then sync the replay lock, changelog and translations.

**Tech Stack:** TypeScript, Vite, Vitest, Bun workspace monorepo (`apps/web`, `packages/replay`, `apps/server`).

**Spec:** `apps/web/docs/superpowers/specs/2027-01-02-codex-stack-gems-tab-design.md`

## Global Constraints

- Work on `main`; do not run `git add` / `git commit` / push / deploy unless the operator asks; preserve unrelated dirty files (`AGENTS.md`, `package.json`, `IMPLEMENTATION_PLAN.md`, `scripts/*`).
- Mirror every `apps/web/src/game/**` edit into `packages/replay/src/sim/**`: byte-identical for `itemGrid.ts`, `questItems.ts`, `saveActions.ts`, `online/actionCheck.ts`, `online/refusedItems.ts`, `commands.ts`, `online/craftTakeBack.ts`, `lootFilter.ts`, `gemsTab.ts` (new); equivalent edits for differing mirror files (`items.ts`, `meta.ts`, `character.ts`, `d2hud.ts`, `hud.ts`, `online/serverRules.ts`, `online/itemCheck.ts`, `online/runPatch.ts`, `Game.ts`).
- Every new source file gets an entry in `apps/web/docs/reference/code-map.md` (`node tools/docs.ts check`).
- Every new player-facing string and changelog line needs `ko.json`, `zh.json`, `zh-TW.json` entries (`tests/{korean,chinese,traditional}Coverage.test.ts`).
- `SAVE_VERSION` goes 26 → 27; add a v27 `DROPPED_BELOW` rule for `stashTabs.gems` in both `meta.ts` copies.
- No live deploy, no force-push, no changes to `replay.lock.json` by hand (use `bun run build:replay` then `D2S_BUILD=20270102.1 bun run sync:lock`).
- Refused save actions leave `save` byte-for-byte unchanged.

## Review Focus

- Online run accepts reading one Codex off a stack (point + count decrease) and refuses a point gain with no codex count decrease; replay `codex` events still bound reads to one found per run.
- Old v26 build loading a v27 save drops the Gems tab into the newer aside; this build's `bringNewerBack` puts every jewel back in `stashTabs.gems`; a v26 save loads with empty Gems tab.
- Non-jewels never land on the Gems tab through any path (`putDown`, `toStash`, `moveHeld`, `craftClaim`, `buybackRoom`, `keepGear`, `stowFor`, `putBackTo`, server `readStashTabs`, online layout rule).
- Ctrl-click on the Gems tab with a non-jewel routes to a numbered shared tab with room; Ctrl-click on any page with a jewel routes to Gems, falling back to the open grid tab when Gems is full, refusing `tabRoom` only when neither fits.
- `collectGems` mid-run is logged/replayed (`SCREEN_CALLS.gear`) and online server rules accept it; partial fills leave the rest in the inventory, never nowhere or duplicated.

---

### Task 1: Codex stack item model

**Files:**
- Modify: `apps/web/src/game/questItems.ts` (mirror `packages/replay/src/sim/questItems.ts`, byte-identical)
- Modify: `apps/web/src/game/items.ts` (mirror `packages/replay/src/sim/items.ts`, preserve its shim lines)
- Modify: `apps/web/src/game/character.ts` (mirror `packages/replay/src/sim/character.ts`)
- Test: `apps/web/tests/codexStack.test.ts` (new)

**Interfaces:**
- Produces: `items.ts` `isStackable(item: Pick<Item, 'type' | 'base'>): boolean`; `sameStack` accepts two Codexes; `fillStacks`/`takeOne` work on Codexes; `questItems.ts` `readQuestItem` reads Codex `count` (integer ≥2 capped at `STACK_MOST` = 99); `describeQuestItem` shows a `Quantity: n` line for a Codex (always, as essences do).

- [ ] **Step 1: Write failing tests** in `apps/web/tests/codexStack.test.ts`:
  - `readItem` of a serialized `codexItem()` with `count: 7` returns `count: 7`; `count: 100` returns `99`; `count: 1`, `count: 0`, `count: 1.5`, `count: '3'` return no `count`; `count` on another quest item (`standardItem()`) is ignored (no `count`).
  - `sameStack(codexItem(), codexItem())` is true; `sameStack(codexItem(), standardItem())` false; `sameStack(codexItem(), makeEssence(1))` false; `isStackable` true for both.
  - `fillStacks([stackOf(95)], stackOf(10))` leaves target `count: 99` and incoming `count: 6`, returns 6; second stack of same kind joins in order.
  - `describeItem(stackOf(3)).lines` contains `{ text: 'Quantity: 3', ... }`; `describeItem(codexItem()).lines` contains `Quantity: 1`.
  - `sellPrice(stackOf(3)) === sellPrice(codexItem()) * 3`.
- [ ] **Step 2: Run test to verify it fails**: `cd apps/web && npx vitest run tests/codexStack.test.ts` — fails on `isStackable` / count parse.
- [ ] **Step 3: Implement**:
  - `questItems.ts`: import `STACK_MOST, stackCount` from `./items.ts`; in `readQuestItem` destructure `count`; after building `item` for kind `'codex'`, if `Number.isInteger(count) && (count as number) > 1` set `item.count = Math.min(count as number, STACK_MOST)`. Reject/ignore nothing else (keep existing validation). In `describeQuestItem`, for `kind === 'codex'`, prepend `{ text: `Quantity: ${stackCount(item)}`, implicit: true, unusable: false }` to `lines` (or push quantity before quest line; exact text `Quantity: n`).
  - `items.ts`: import `isCodex` from `./questItems.ts`; add `export const isStackable = (item: Pick<Item, 'type' | 'base'>) => isEssence(item) || isCodex(item);`; update `sameStack` to `(isEssence(a) && isEssence(b) && a.base === b.base) || (isCodex(a) && isCodex(b))`; in `fillStacks` replace `if (!isEssence(item)) return left;` with `if (!isStackable(item)) return left;`; in `takeOne` replace `if (!isEssence(stack) || ...)` with `if (!isStackable(stack) || ...)`. Update comments mentioning "essence alone stacks".
  - `character.ts` `showStack`: import `isStackable` and use `if (!isStackable(item) || stackCount(item) < 2) return;`.
  - Mirror all three files (`questItems.ts` identical; mirror `items.ts`/`character.ts` by making the same edits alongside their existing shim differences).
- [ ] **Step 4: Run test to verify it passes**: `cd apps/web && npx vitest run tests/codexStack.test.ts tests/questItems.test.ts`.
- [ ] **Step 5: Typecheck**: `cd apps/web && npx tsc` and `bun --cwd=packages/replay run typecheck`.

### Task 2: Codex reading, pickup merge and stash transfer

**Files:**
- Modify: `apps/web/src/game/saveActions.ts` (mirror `packages/replay/src/sim/saveActions.ts`, byte-identical)
- Modify: `apps/web/src/game/Game.ts` (mirror `packages/replay/src/sim/Game.ts`)
- Test: extend `apps/web/tests/codexStack.test.ts`

**Interfaces:**
- Consumes Task 1 `isStackable`, `sameStack`, `stackCount`, `setCount`.
- Produces: `readCodex` save action decrements a stack by 1 or removes the last Codex; `stacksTake` in `saveActions.ts` works for any stackable; `Game.carry` merges stackable pickups into inventory stacks first.

- [ ] **Step 1: Write failing tests** in `codexStack.test.ts`:
  - Save action `readCodex`: fresh save with inventory Codex stack `count: 3` and `skillMods[cls]` 0 points → after action points 1, same item id present with `count: 2`; reading to `count: 1` deletes `count` field; reading last removes item; at 10 points action refuses with `rule` and stack unchanged.
  - `toStash` from inventory with a Codex stack joins a matching stack on `shared1` up to 99 (room first) before placing a new cell; works when inventory stack partially joins (remainder stays in inventory or placed as new stack).
  - `Game.carry` (or extracted carry behavior via bare Game like `tests/essencePlainMove.test.ts`) of a Codex onto an inventory with a Codex stack increments the stack count and writes save without adding a new item; a full stack 99 places a new stack in a free cell; no room returns false and leaves save unchanged.
- [ ] **Step 2: Run tests to verify failure**: `cd apps/web && npx vitest run tests/codexStack.test.ts`.
- [ ] **Step 3: Implement**:
  - `saveActions.ts` `readCodex`: after `if (!addModPoint(save, cls)) return no('rule');`, find `item`; if `stackCount(item) > 1` call `setCount(item, stackCount(item) - 1)` and return `done({ item })`; else lift out of its bag as today.
  - `saveActions.ts` `stacksTake`: change guard `if (!isStackable(item)) return false;` and import `isStackable` from `./items.ts`.
  - `Game.ts` `readCodex` run path (`this.runOwns` branch): after `addModPoint`, if `stackCount(item) > 1` `setCount(item, stackCount(item) - 1)`; else existing lift across inventory/stash tabs. Mirror same change.
  - `Game.ts` `carry`: after the essence `intoCount` branch and before `const cell = roomFor(...)`, for `isStackable(item)` run `const before = stackCount(item); const left = fillStacks(carried, item); if (left < before) { writeSave(this.save); if (left === 0) return true; }` then continue placing remainder; import `fillStacks`, `stackCount`, `isStackable` if missing. Mirror.
- [ ] **Step 4: Run tests**: `cd apps/web && npx vitest run tests/codexStack.test.ts tests/saveActions.test.ts tests/questItems.test.ts`.
- [ ] **Step 5: Typecheck**: `cd apps/web && npx tsc`; mirror typecheck `bun --cwd=packages/replay run typecheck`.

### Task 3: Online codex stack rules

**Files:**
- Modify: `apps/web/src/game/online/itemCheck.ts` (mirror `packages/replay/src/sim/online/itemCheck.ts`)
- Modify: `apps/web/src/game/online/serverRules.ts` (mirror `packages/replay/src/sim/online/serverRules.ts`)
- Test: `apps/web/tests/codexStack.test.ts`, `apps/web/online/test/saves.test.ts`, `apps/web/tests/onlineItemCheck.test.ts`

**Interfaces:**
- Consumes Task 1–2.
- Produces: `countFault` allows Codex `count` 2..99; `runWriteFault`/`runReadCodexes` compute Codex reads from per-id stack count decreases.

- [ ] **Step 1: Write failing tests**:
  - In `tests/codexStack.test.ts` import `countFault`, `onlineItemFault` from `../src/game/online/itemCheck.ts`: Codex with `count: 2`/`99` → `null`; `count: 1`/`0`/`100`/`2.5` → `'count'`; a magic ring with `count: 2` still → `'count'`; essence behavior unchanged.
  - In `apps/web/online/test/saves.test.ts` (follow existing `withSave`/`act`/`refused` helpers) add: save with Codex stack of 3 in inventory → `act([{kind:'readCodex', cls, item}])` gives points 1, item remains with `count: 2`; at 10 points refused `rule` and stack kept.
  - Add a `serverRules.runWriteFault`/`runReadCodexes` test near existing codex checks (search `onlinePostRunWrites`/`runWrites` tests; put in `apps/web/tests/onlinePostRunWrites.test.ts` if it drives serverRules directly): `before` stack 3, `after` stack 2 + point raised 1 → allowed; `after` stack 3 unchanged + point raised 1 → refused message contains `Codex read`; `after` stack removed + point raised 1 → allowed; run with `found: 1` and stack 1 removed + new Codex picked up+read → allowed up to found; two points with one stack and no found → refused.
- [ ] **Step 2: Run tests to verify failure**.
- [ ] **Step 3: Implement**:
  - `online/itemCheck.ts`: import `isCodex` from `../questItems.ts`; `countFault`: `return (isEssence(item) || isCodex(item)) && Number.isInteger(count) && (count as number) >= 2 && (count as number) <= STACK_MOST ? null : 'count';`. Update comments. Mirror.
  - `online/serverRules.ts`: import `stackCount` from `../items.ts`; replace `codexesOf` set helper with `codexCountsOf(save: Save | null): Map<string, number>` summing `stackCount(item)` for every `isCodex` item from `itemsOf(save)`. `runWriteFault`: compute `read` as `Σ_{id in before} max(0, beforeCount - (afterCount ?? 0))` (keep message format ``skillMods.${cls}.points (${raised} more, ${read} Codex read)``); `runReadCodexes(after, cls, run)`: if `!run?.start || run.found < 1` false; `started = codexCountsOf(run.start)`, `held = codexCountsOf(after)`; `consumedFromStart = Σ max(0, started[id] - (held[id] ?? 0))`; `newHeld = Σ held[id] for id not in started`; `read = consumedFromStart + Math.max(0, run.found - newHeld)`; return `modPoints(after, cls) - modPoints(run.start, cls) <= read`. Update doc comments (HOR-7684 wording kept). Mirror.
- [ ] **Step 4: Run tests**: `cd apps/web && npx vitest run tests/codexStack.test.ts tests/onlineItemCheck.test.ts online/test/saves.test.ts tests/onlinePostRunWrites.test.ts` (adjust path/runner if online tests live under apps/web/online; run `npx vitest run online/test/saves.test.ts` from `apps/web`).
- [ ] **Step 5: Typecheck** web + replay.

### Task 4: Gems tab model, save schema, rollback

**Files:**
- Modify: `apps/web/src/game/itemGrid.ts` (mirror byte-identical)
- Modify: `apps/web/src/game/meta.ts` (mirror `packages/replay/src/sim/meta.ts`)
- Modify: `apps/web/src/game/online/craftTakeBack.ts` (mirror byte-identical)
- Test: `apps/web/tests/gemsTab.test.ts` (new); update existing version/tab tests.

**Interfaces:**
- Produces: `itemGrid.ts` `GEMS_TAB = 'gems'`; `StashTab = 'personal' | SharedTab | 'gems'`; `STASH_TABS = ['personal', ...SHARED_TABS, 'gems']`; `STASH_PAGES = [...STASH_TABS, 'uniques']`; `stashTabAccepts(tab: StashTab, item: Pick<Item, 'type'>): boolean` (false only when `tab === 'gems' && item.type !== 'jewel'`). `meta.ts`: `StashTabId` includes `'gems'`, `STASH_TAB_IDS = [...SHARED_TABS, 'gems', ...CLASSES]`, `SAVE_VERSION = 27`, `DROPPED_BELOW` v27 rule for `stashTabs.gems`.

- [ ] **Step 1: Write failing tests** in `apps/web/tests/gemsTab.test.ts`:
  - `STASH_TABS` includes `'gems'` after `shared6`; `STASH_PAGES` = `['personal', ...SHARED_TABS, 'gems', 'uniques']`; `GEMS_TAB === 'gems'`; `stashTabAccepts('gems', jewel)` true, ring false, charm false; other tabs accept both.
  - Save round-trip: save with jewels in `stashTabs.gems` writes version 27 and loads back same cells; `saveCode`/`readSaveCode` round-trips; strict import of code/save with a ring in `stashTabs.gems` fails (`NOT_A_SAVE` error text from existing tests); stored save load moves that ring out to first shared tab with room and keeps it (jewels stay in gems), `changed` triggers write.
  - Rollback: write a v27 save with jewels in gems tab, simulate old build by deleting `stashTabs.gems` and setting `version: 26` while keeping the newer aside (use `setAside`/`keepNewer` flow modeled on `sixStashTabs.test.ts` lines ~96-114), reload with this build → jewels restored to `stashTabs.gems`; repeat with codex stack count 4 (aside recovery restores `count` for surviving item).
  - `putBackTo`/`putBackLine`: non-jewel never lands on gems tab when other tabs full; jewel may; `putBackLine('X','gems')` = `'X went to the Gems tab'`.
  - `buybackRoom`/`keepGear`/`craftClaim` skip gems tab for non-jewels (fill all other grids, gems tab empty → returns no room / personal loose rather than gems); `stashTabOf` finds an item in gems.
- [ ] **Step 2: Run failing**: `cd apps/web && npx vitest run tests/gemsTab.test.ts`.
- [ ] **Step 3: Implement itemGrid/meta**:
  - `itemGrid.ts`: add `GEMS_TAB`, types, arrays; add `stashTabAccepts(tab, item)` (type import `Item` already present).
  - `meta.ts`: extend `StashTabId`/`StashTabs` type with `gems` (find definitions near line 2550/3050; mirror), `STASH_TAB_IDS`, `SAVE_VERSION = 27` (+ version doc comment near line 2559); `DROPPED_BELOW` add `{ version: 27, dropped: (_, path) => path[0] === 'stashTabs' && path[1] === 'gems' }`; `readStashTabs`: track non-jewel items on `gems` — strict: return `{ error: NOT_A_SAVE, changed: true }`; non-strict: remove them and append to `stashShared`-equivalent (first shared tab with room using `roomFor`/`put`, else push loose to shared1) after settling gems jewels; mark `changed = true`. `putBackTo` loop over `STASH_TABS` skip `!stashTabAccepts(grid, item)`; `putBackLine` handle `aside === 'gems'` → `${name} went to the Gems tab`; `buybackRoom` filter grids with `!stashTabAccepts(grid, sold.item)` skip; `keepGear` skip non-accepting grids; ensure `STASH_TABS` loops there exclude gems for non-jewels (for jewel items keepGear/backpack may use gems or personal — fine via accepts).
  - `saveActions.ts` `craftClaim` and `online/craftTakeBack.ts` `stowFor`: filter `STASH_TABS` with `stashTabAccepts(t, item)`.
  - Mirror all edits (`itemGrid.ts`, `meta.ts`, `saveActions.ts` byte-identical, `craftTakeBack.ts` byte-identical).
- [ ] **Step 4: Bump version in existing tests**: run `cd apps/web && npx vitest run` on affected suites; update assertions hardcoding version 26 to `SAVE_VERSION` (or 27 where literal is needed): at minimum `tests/tierBoxes.test.ts` (`SAVE_VERSION` expected 26→27), `tests/weaponSwap.test.ts`, `tests/terror.test.ts`, `tests/runewordBases.test.ts`, `tests/meta.test.ts`, `tests/sixStashTabs.test.ts` (version expectations and `STASH_TABS`/`STASH_PAGES` expectations now include `'gems'`), `tests/stashTabs.test.ts` (`current()` version), `tests/oneHeroMigration.test.ts`, `tests/snapshotStart.test.ts`; run `cd apps/web && npx vitest run tests/sixStashTabs.test.ts tests/stashTabs.test.ts tests/tierBoxes.test.ts tests/meta.test.ts tests/weaponSwap.test.ts tests/terror.test.ts tests/runewordBases.test.ts tests/oneHeroMigration.test.ts tests/snapshotStart.test.ts tests/gemsTab.test.ts`.
- [ ] **Step 5: Online layout rule**: in `online/serverRules.ts` (mirror) add a `stashTabs.gems` check to the layout list: `check('stashTabs.gems', (s) => s.stashTabs?.gems, (s) => { const items = s.stashTabs?.gems; return items && (items.some((it) => it.type !== 'jewel') || !laysOut(items, STASH)) ? 'cells' : null; })` (or clear fault words); add test in `gemsTab.test.ts` calling `serverRules`/`ruleFault` or existing shape test: valid gems passes, ring in gems fails, overlapping cells fails.
- [ ] **Step 6: Typecheck** web + replay; run `bun --cwd=packages/replay run test tests/...` if replay tests reference tabs.

### Task 5: Gems tab save actions and AI routing

**Files:**
- Create: `apps/web/src/game/gemsTab.ts` (mirror `packages/replay/src/sim/gemsTab.ts`, byte-identical)
- Modify: `apps/web/src/game/saveActions.ts` (byte-identical mirror)
- Modify: `apps/web/src/game/online/actionCheck.ts` (byte-identical mirror)
- Modify: `apps/web/src/game/commands.ts` (byte-identical mirror)
- Test: extend `apps/web/tests/gemsTab.test.ts`; update `apps/web/tests/saveActionPicks.ts`, `apps/web/tests/stashNeverLoses.test.ts`

**Interfaces:**
- Produces `gemsTab.ts`: `inventoryJewels(save, cls): Item[]`; `collectJewels(save, cls): Item[]` (moves jewels from inventory into `stashTabs.gems` in inventory order until no room; returns moved items; creates tab list lazily on first move); constants/functions `COLLECT_GEMS_BUTTON = 'Put every jewel from your inventory in the Gems tab'`, `GEMS_TAB_NOTE = 'Only jewels go here'`, `GEMS_TAB_FULL = 'No room in the Gems tab'`, `GEMS_NONE = 'No jewels to collect'`, `collectGemsLine(count)` (`0` → `GEMS_NONE`, `1` → `'1 jewel to collect'`, else `` `${count} jewels to collect` ``), `collectGemsTapAgain(count)` (`count > 0 ? 'Tap again to collect them' : undefined`), `collectedGemsLine(count)` (`1` → `'1 jewel put in the Gems tab'`, else `` `${count} jewels put in the Gems tab` ``). `saveActions.ts`: Refusal adds `'jewels'`; ActionBody adds `{ kind: 'collectGems'; cls: ClassName }`; STEPS adds `collectGems`; `toStash`/`moveHeld` D2R routing; `putDown` refuses non-jewel on `gems`. `actionCheck.ts` READERS adds `collectGems`.

- [ ] **Step 1: Write failing tests** in `gemsTab.test.ts` (drive `STEPS`/`apply` directly as existing save-action tests do):
  - `toStash` jewel from inventory with `page: 'shared2'` → jewel lands on `stashTabs.gems`, inventory loses it; with `page: 'uniques'` same; when gems tab full (120 items) → lands on open page (`shared2`); when gems full and open page full → refuses `tabRoom`, save unchanged; non-jewel with `page: 'gems'` → lands on first numbered shared tab with room; all numbered shared tabs full → refuses `tabRoom`.
  - `putDown` non-jewel on `grid: 'gems'` → refuses `jewels`, save unchanged; jewel on `gems` allowed; essence on gems goes back into count (existing behavior) not `jewels`.
  - `moveHeld` from inventory cursor: jewel → gems; non-jewel with `page: 'gems'` → first numbered shared tab; `page: 'uniques'` + unique → keepHeld; jewel + `page: 'uniques'` → gems; gems full + jewel + page uniques → `tabRoom`.
  - `collectGems` action: inventory with 3 jewels + 2 rings → moves 3 jewels to gems, rings stay, returns `{ item, count: 3 }`, hint helper `collectedGemsLine(3)`; gems tab with 118 free cells and 4 jewels → moves 2, leaves 2 in inventory, count 2; no jewels → `nothing`; tab full → `tabRoom`, nothing moved; action reader `readAction({kind:'collectGems', cls})` accepts, missing cls rejects; `SCREEN_CALLS.gear` includes `'collectGems'`.
  - Mirror consistency is covered by `bun run check:sync` later.
- [ ] **Step 2: Run failing**: `cd apps/web && npx vitest run tests/gemsTab.test.ts`.
- [ ] **Step 3: Implement**:
  - Create `gemsTab.ts` in web and identical mirror; imports `{ INVENTORY? }` not needed; import `isJewel, type Item` from `./items.ts`, `STASH, lift, put, roomFor` from `./itemGrid.ts`, type `Save`/`ClassName` from `./meta.ts`/`./classes/kit.ts` if needed (avoid importing meta runtime; import type only).
  - `saveActions.ts`: import `collectJewels, inventoryJewels` from `./gemsTab.ts`, `isJewel`/`isStackable` already from items (check imports), `stashTabAccepts` from `./itemGrid.ts`. Add `'jewels'` to `Refusal`; add `collectGems` body/reader; implement routing helper inside saveActions:
    ```
    function stashRoute(save, cls, item, page): StashTab | 'tabRoom' {
      // Read-only room checks (no `stashTab()` allocation) so a refused action leaves `save` byte-for-byte unchanged.
      if (page === 'uniques') return isJewel(item) ? (roomFor(save.stashTabs.gems ?? [], item, STASH) ? 'gems' : 'tabRoom') : 'uniques';
      if (page === 'gems') {
        if (stashTabAccepts('gems', item)) return 'gems';
        for (const tab of SHARED_TABS) if (roomFor(save.stashTabs[tab] ?? [], item, STASH)) return tab;
        return 'tabRoom';
      }
      if (isJewel(item) && roomFor(save.stashTabs.gems ?? [], item, STASH)) return 'gems';
      return page;
    }
    ```
    Apply in `toStash` after item lookup/validations while keeping existing Uniques/unique/twin logic for non-jewel/uniques path, existing bound check, `stacksTake`/`fillStacks` flow with target tab; in `moveHeld` for non-stash held item (keep `intoCount` essence path first; keep `heldFromStash` inventory path; then route; if target 'uniques' call `STEPS.keepHeld`; else place).
  - `putDown`: after essence branch add `if (name === 'gems' && !isJewel(held.item)) return no('jewels');`.
  - `collectGems` step: if `inventoryJewels(save, cls).length === 0` return `no('nothing')`; `const moved = collectJewels(save, cls); if (!moved.length) return no('tabRoom'); return done({ item: moved[0], count: moved.length });` (import `collectJewels`, `inventoryJewels`; check `Done` type allows `count`).
  - `online/actionCheck.ts`: add `collectGems` reader.
  - `commands.ts`: add `'collectGems'` to `SCREEN_CALLS.gear`.
  - Mirror `saveActions.ts`, `actionCheck.ts`, `commands.ts`, `gemsTab.ts` byte-identically.
  - Update fuzz generators: in `tests/saveActionPicks.ts` avoid choosing `gems` page for non-jewels (or ensure generated pick only offers `gems` for jewels) and in `tests/stashNeverLoses.test.ts` constrain random stash page/tile placement to `stashTabAccepts(page, item)`; add jewel instances to generated inventories so gems paths are exercised.
- [ ] **Step 4: Run tests**: `cd apps/web && npx vitest run tests/gemsTab.test.ts tests/saveActions.test.ts tests/qolActionBounds.test.ts tests/siegeStash.test.ts tests/stashNeverLoses.test.ts online/test/saves.test.ts`.
- [ ] **Step 5: Typecheck** web + replay.

### Task 6: Stash UI, Game wiring, strings and translations

**Files:**
- Modify: `apps/web/src/game/character.ts` (mirror)
- Modify: `apps/web/src/game/d2hud.ts` (mirror)
- Modify: `apps/web/src/game/hud.ts` (mirror)
- Modify: `apps/web/src/game/Game.ts` (mirror)
- Modify: `apps/web/src/game/lang/ko.json`, `zh.json`, `zh-TW.json`
- Test: extend `apps/web/tests/gemsTab.test.ts` or new `tests/gemsTabUi.test.ts`; update `tests/stashQol.test.ts`/`stashTabs.test.ts` if needed.

**Interfaces:**
- Consumes `gemsTab.ts` strings/helpers, `stashTabAccepts`, `collectGems` action.
- Produces: `STASH_TAB_LABELS.gems = 'Gems'`; `STASH_TAB_NOTES` includes `gems: GEMS_TAB_NOTE`; `StashView.gems?: number`; `CharacterActions.collectGems?: () => void`; `stashTabs$`/`plainStashTabs`/`d2hud.stashTabs` accept extra collectGems callback as final optional parameter; Game `collectGems` action handler shows `GEMS_NONE` / `GEMS_TAB_FULL` / `collectedGemsLine`.

- [ ] **Step 1: Write failing tests**:
  - `stashTabs.test.ts`/new `gemsTabUi.test.ts`: `STASH_TAB_LABELS.gems === 'Gems'`; `STASH_TAB_NOTES` has gems note `GEMS_TAB_NOTE`; `STASH_PAGES` order; `mountD2` or character view plain buttons test (see `tests/sixStashTabs.test.ts`/`stashQol.test.ts` DOM patterns): with a fake stash view `{open:'gems', gems:2,...}` the tab buttons include `Gems`, the collect button reads `Collect gems`, is not greyed, clicking calls collectGems; with `gems:0` it is greyed; on non-gems tab button reads `Collect` and calls collectAll; Sort button has `data-sort-grid="gems"` on gems tab.
  - Game `gearActions('amazon', ...).collectGems`: using bare Game like `tests/essencePlainMove.test.ts`, inventory with 2 jewels + ring → save gems tab has 2 jewels, ring stays, `hud` lines include `collectedGemsLine(2)`; no jewels → refuse line `GEMS_NONE`; gems full → `GEMS_TAB_FULL`; `toStash`/`putDown` refusal `'jewels'` shows `GEMS_TAB_NOTE` line (add handler in Game `putDown`).
  - `Game.stashView` includes `gems: 2` count.
- [ ] **Step 2: Run failing**: `cd apps/web && npx vitest run tests/gemsTabUi.test.ts`.
- [ ] **Step 3: Implement UI**:
  - `character.ts`: import strings/helpers from `./gemsTab.ts`; add `gems: 'Gems'` label; type `STASH_TAB_NOTES: Record<'personal' | 'shared' | 'gems', string>` with `gems: GEMS_TAB_NOTE` (update usages indexing `STASH_TAB_NOTES[stash.open === 'personal' ? 'personal' : 'shared']` in d2hud to map gems); `StashView` add `gems?: number`; `CharacterActions` add `collectGems?: () => void`; `stashTabs$` type add final `collectGems?: () => void`; render call passes `actions.collectGems`; `plainStashTabs` accepts collectGems and on gems tab builds Collect gems button with title `${COLLECT_GEMS_BUTTON}: ${collectGemsLine(stash.gems ?? 0)}`, greyed when 0, click/two-tap `collectGemsTapAgain`, calls gems callback; note next to tabs? plain has no note—leave.
  - `d2hud.ts`: `STASH_TAB_WIDE.gems = 46`; update `stashTabs`/`drawStashTabs` signatures with `collectGems?`; note selection: uniques count / gems note `GEMS_TAB_NOTE` / personal/shared existing; button: when `stash.open === 'gems'` use `collectGems` callback, label `'Collect gems'`, lines `[COLLECT_GEMS_BUTTON white, collectGemsLine(stash.gems ?? 0) grey]`, `collectGemsTapAgain(count)`, greyed `count === 0`; else existing Collect behavior; keep Sort for gems.
  - `hud.ts`: thread extra callback param through `stashTabs$` binding type/impl.
  - `Game.ts`: import `collectedGemsLine, GEMS_NONE, GEMS_TAB_FULL, GEMS_TAB_NOTE, inventoryJewels` from `./gemsTab.ts`; `stashView` add `gems: inventoryJewels(this.save, cls).length`; `gearActions` add `collectGems` handler: `const r = this.act({ kind: 'collectGems', cls }); if (!r.ok) return this.hud.refuse(r.error === 'tabRoom' ? GEMS_TAB_FULL : GEMS_NONE); this.landed(r.done.item!); this.hud.charLine(collectedGemsLine(r.done.count!)); refresh();`; `putDown` error handler add `if (r.error === 'jewels') return this.hud.refuse(GEMS_TAB_NOTE);` (also handle `'jewels'` in `toStash`/`moveHeld` error branches the same way for safety); pass `collectGems` through character actions (already part of gearActions object passed to render). Mirror.
  - Translations: add keys to `ko.json`, `zh.json`, `zh-TW.json` (exact English keys; use `#` template keys for multi-count strings as noted in spec):
    - `"Gems"`: ko `"주얼"`, zh `"珠宝"`, zh-TW `"珠寶"`
    - `"Only jewels go here"`: ko `"주얼만 넣을 수 있습니다"`, zh `"只能放入珠宝"`, zh-TW `"只能放入珠寶"`
    - `"Collect gems"`: ko `"주얼 모으기"`, zh `"收集珠宝"`, zh-TW `"收集珠寶"`
    - `"Put every jewel from your inventory in the Gems tab"`: ko `"인벤토리의 주얼을 모두 주얼 탭에 넣기"`, zh `"将物品栏中的所有珠宝放入珠宝标签页"`, zh-TW `"將物品欄中的所有珠寶放入珠寶分頁"`
    - `"No jewels to collect"`: ko `"모을 주얼이 없습니다"`, zh `"没有可收集的珠宝"`, zh-TW `"沒有可收集的珠寶"`
    - `"# jewel to collect"` and `"# jewels to collect"` (same value): ko `"모을 주얼 {0}개"`, zh `"可收集 {0} 件珠宝"`, zh-TW `"可收集 {0} 件珠寶"`
    - `"Tap again to collect them"`: ko `"다시 탭하면 모읍니다"`, zh `"再次点击即可收集"`, zh-TW `"再次點擊即可收集"`
    - `"# jewel put in the Gems tab"` and `"# jewels put in the Gems tab"` (same value): ko `"주얼 {0}개를 주얼 탭에 넣었습니다"`, zh `"已将 {0} 件珠宝放入珠宝标签页"`, zh-TW `"已將 {0} 件珠寶放入珠寶分頁"`
    - `"No room in the Gems tab"`: ko `"주얼 탭에 공간이 없습니다"`, zh `"珠宝标签页没有空间"`, zh-TW `"珠寶分頁沒有空間"`
    - `"* went to the Gems tab"`: ko `"{0}: 주얼 탭으로 옮겼습니다"`, zh `"{0}：已移至珠宝标签页"`, zh-TW `"{0}：已移至珠寶分頁"`
- [ ] **Step 4: Run tests**: `cd apps/web && npx vitest run tests/gemsTabUi.test.ts tests/koreanCoverage.test.ts tests/chineseCoverage.test.ts tests/traditionalCoverage.test.ts tests/stashTabs.test.ts tests/stashQol.test.ts tests/stashWheel.test.ts`.
- [ ] **Step 5: Typecheck** web + replay.

### Task 7: Docs, mirror sync, changelog/lock, full verification

**Files:**
- Modify: `apps/web/docs/reference/items.md`, `apps/web/docs/reference/code-map.md`, `apps/web/docs/reference/saves.md`
- Modify: `apps/web/public/changelog.json` + `apps/web/src/game/lang/{ko,zh,zh-TW}.json` (changelog translations)
- Build artifacts: `packages/replay/dist/**`, `apps/web/replay.lock.json`, `apps/server/replay.lock.json`

**Interfaces:**
- Consumes all prior tasks.

- [ ] **Step 1: Docs**
  - `docs/reference/code-map.md`: add `src/game/gemsTab.ts` one-line entry (description of collect helpers/strings), update entries for `itemGrid.ts`, `meta.ts`, `saveActions.ts`, `questItems.ts`, `items.ts`, `command/commands.ts`, `online/itemCheck.ts`, `online/serverRules.ts`, `character.ts`, `d2hud.ts` where their summaries list tabs/stacks (only edit if stale; run `node tools/docs.ts check`).
  - `docs/reference/items.md`: in Codex section add stacking rules (99, read one, sell/drop stack, online count rules); in Stash section add Gems tab (account-wide, 10×12 jewels-only, placed between numbered shared tabs and Uniques, auto-routing via Ctrl-click/phone Move, manual drop rules, Collect gems behavior, save version 27).
  - `docs/reference/saves.md`: version 27 entry modeled on version 18/26 bullets: new `stashTabs.gems` + Codex `count`; older saves read as-is; older builds keep newer aside (`DROPPED_BELOW` v27 returns gems items); code carries version 27.
- [ ] **Step 2: Mirror check** — run `bun run check:sync`; if parity drift, copy/edit missing mirror files until clean (do not touch lock yet beyond parity).
- [ ] **Step 3: Build replay & sync lock**
  - Run `bun run build:replay`; if `browser-worker.js` SHA changes expected (sim code changed), diagnose build matches sources then run `D2S_BUILD=20270102.1 bun run sync:lock`.
  - Update `apps/web/public/changelog.json` top entry: build `20270102.1`, date `2027-01-02`, at `2027-01-02T12:00:00.000Z`, lines:
    - `{ "kind": "new", "text": "Horadric Codexes now stack up to 99, and reading one takes a single book off the stack" }`
    - `{ "kind": "new", "text": "The stash has a dedicated Gems tab for jewels, and its Collect gems button moves every jewel from your inventory into it" }`
  - Add translations for those two English keys in `ko.json`, `zh.json`, `zh-TW.json`:
    - line 1: ko `"호라드림의 고서가 이제 99개까지 쌓이며, 읽으면 쌓인 것에서 한 권만 소모됩니다"`, zh `"霍拉迪克法典现在最多可堆叠 99 本，阅读时只消耗一本"`, zh-TW `"霍拉迪克法典現在最多可堆疊 99 本，閱讀時只消耗一本"`
    - line 2: ko `"보관함에 주얼만 넣는 전용 주얼 탭이 생겼고, 이 탭의 주얼 모으기 버튼으로 인벤토리의 주얼을 모두 옮길 수 있습니다"`, zh `"仓库新增专门存放珠宝的珠宝标签页，点击“收集珠宝”可将物品栏中的所有珠宝移入其中"`, zh-TW `"倉庫新增專門存放珠寶的珠寶分頁，點擊「收集珠寶」可將物品欄中的所有珠寶移入其中"`
  - Re-run `bun run check:sync` (changelog build matches lock build).
- [ ] **Step 4: Verification**
  - Focused suites: `cd apps/web && npx vitest run tests/codexStack.test.ts tests/gemsTab.test.ts tests/gemsTabUi.test.ts tests/onlineItemCheck.test.ts tests/stashTabs.test.ts tests/sixStashTabs.test.ts tests/tierBoxes.test.ts tests/stashNeverLoses.test.ts tests/koreanCoverage.test.ts tests/chineseCoverage.test.ts tests/traditionalCoverage.test.ts tests/docs.test.ts online/test/saves.test.ts`.
  - Replay tests: `bun --cwd=packages/replay run test`.
  - Server tests: `bun --cwd=apps/server test`.
  - Fast gate: `bun run test` (runs replay typecheck/test, server typecheck/test, web fast checks: tsc + docs + changelog + safety tests). Fix any remaining version-26 assertions/test generators surfaced.
  - Optionally `bun run test:web:full` if time/CI parity (slow); at minimum ensure every suite touching `STASH_TABS`, save versions, save actions, online rules, translations passes.
- [ ] **Step 5: Report** — summarize changed files, new strings/translations, build id, test results; no commits/push/deploy unless the operator asks.

# Loot Filter UX Clarity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the LOOT FILTER screen legible at a glance: show the active profile and priority order up front, group rows by purpose, add a `HOW IT DECIDES` page, and merge both preset systems into one profile picker.

**Architecture:** Two web-only changes. `lootProfiles.ts` gains a combined ready-profile list and active-profile matcher (no edits to the byte-mirrored `lootFilter.ts`). `lootFilterScreen.ts` renders a summary block, grouped rows with non-selectable headings, a read-only priority page, and a unified `PROFILES & SHARE` picker; new strings go into `ko.json`, `zh.json`, `zh-TW.json`, with panel tests and living docs updated.

**Tech Stack:** TypeScript, Vitest, canvas/D2 bitmap-font frontend, JSON translation tables.

**Spec:** [2026-12-31-loot-filter-ux-design.md](../specs/2026-12-31-loot-filter-ux-design.md)

## Global Constraints

- Do not edit `src/game/lootFilter.ts`: it is byte-mirrored to `d2-replay/src/sim/lootFilter.ts` and checked by `check-repo-sync`.
- No new filter rules, actions, defaults, save fields, or D2SF1 changes.
- Keep the D2 1.14 panel look (`font16` rows, existing colors, canvas drawing, keyboard/controller/touch navigation).
- New player-facing English literals must be translated in `src/game/lang/ko.json`, `zh.json`, `zh-TW.json`; all three coverage suites must pass.
- Update living docs in the same commit (`menus-and-controls.md`, `code-map.md`, `items.md` where `npm run docs:affected` says).
- Verify before the final commit: `npx tsc`, `npx tsc -p desktop`, `npx tsc -p online`, `npx tsc -p online/test`, targeted loot-filter + coverage + docs suites, then `npx vitest run --maxWorkers 2`.

## Review Focus

- **Narrow upright phone (390 px wide) with a long profile hint or translated headings**: summary, headings, rows, and footer hint must stay inside the view without clipping or overlapping. Pin with a narrow-view layout assertion.
- **Pointer/tap on a heading or summary line**: headings and summary are display-only; clicking them must not choose a row, change the filter, or fire a profile load.
- **Keyboard/controller traversal across headings and subpages**: up/down must skip headings; Esc/PREVIOUS MENU returns to the main-page opener row; left/right must not load profiles or trigger copy/import.
- **CUSTOM profile guard in the unified picker**: selecting a ready profile from CUSTOM asks on first press and loads only on the second press of the same row; moving to another row clears the ask.
- **Active profile detection with Uniques-tab KEEP/SELL marks and non-preset settings**: active name/hint must ignore `keepAll`/`sellAll`, treat `ethOnly`/`chaseJewels`/`affixRules`/`rollMin`/`ethUpgrade` differences as CUSTOM, and never throw on partial filters.

---

### Task 1: Ready profiles and active-profile matching

**Files:**
- Modify: `src/game/lootProfiles.ts`
- Test: `tests/lootFilterV2.test.ts`
- Modify docs: `docs/reference/code-map.md`

**Interfaces:**
- Consumes from `src/game/lootFilter.ts`: `LOOT_PRESETS`, `LOOT_RULES`, `ETH_RULES`, `ruleAction`, `ethOnly`, `chasesJewels`, `LootFilter`.
- Produces:
  - `READY_LOOT_PROFILES: readonly BuiltinLootProfile[]` — `LOOT_PRESETS` in order, then `BUILTIN_LOOT_PROFILES` in order.
  - `activeLootProfile(filter: LootFilter): BuiltinLootProfile | null` — first ready profile whose rules match `filter`, ignoring `keepAll`/`sellAll` and comparing lines, eth-only, chased jewels, affix rules, roll minimum, and ethereal upgrade exactly like `lootFilter.ts`'s private `sameFilter`.

- [ ] **Step 1: Write the failing tests in `tests/lootFilterV2.test.ts`**

Add `READY_LOOT_PROFILES, activeLootProfile` to the existing `lootProfiles.ts` import in that test file and add this describe block:

```ts
describe('ready loot profiles and active matching', () => {
  test('READY_LOOT_PROFILES is the six presets then the three built-ins, and each matches itself', () => {
    expect(READY_LOOT_PROFILES.map((profile) => profile.name)).toEqual([
      ...LOOT_PRESETS.map((profile) => profile.name),
      ...BUILTIN_LOOT_PROFILES.map((profile) => profile.name),
    ]);
    for (const profile of READY_LOOT_PROFILES) {
      expect(profile.hint.length, profile.name).toBeGreaterThan(0);
      expect(activeLootProfile(profile.filter)?.name, profile.name).toBe(profile.name);
    }
  });

  test('activeLootProfile ignores Uniques-tab KEEP/SELL marks and treats extra settings as CUSTOM', () => {
    const leveling = BUILTIN_LOOT_PROFILES.find((profile) => profile.name === 'Leveling')!;
    expect(activeLootProfile({ ...leveling.filter, keepAll: ['Shako'], sellAll: ['Gnasher'] })?.name).toBe('Leveling');
    expect(activeLootProfile({ magic: 'sell', gloves: 'keep' })).toBeNull();
    expect(activeLootProfile({ ...leveling.filter, affixRules: ['skills2'] })).toBeNull();
    const { ethUpgrade: _ethUpgrade, ...withoutEthUpgrade } = leveling.filter;
    expect(activeLootProfile(withoutEthUpgrade)).toBeNull();
    expect(activeLootProfile({ ...leveling.filter, chaseJewels: false })).toBeNull();
    expect(activeLootProfile({ ...leveling.filter, rollMin: 90 })).toBeNull();
    expect(activeLootProfile({ ...leveling.filter, ethOnly: { collected: true } })).toBeNull();
  });
});
```

- [ ] **Step 2: Run the focused test to see it fail**

Run: `npx vitest run tests/lootFilterV2.test.ts`
Expected: FAIL because `READY_LOOT_PROFILES`/`activeLootProfile` are not exported.

- [ ] **Step 3: Implement in `src/game/lootProfiles.ts`**

Extend the `lootFilter.ts` import to bring in `LOOT_PRESETS`, `LOOT_RULES`, `ETH_RULES`, `ruleAction`, `ethOnly`, `chasesJewels`, and export:

```ts
export const READY_LOOT_PROFILES: readonly BuiltinLootProfile[] = [...LOOT_PRESETS, ...BUILTIN_LOOT_PROFILES];

/** Rules-only equality: keepAll/sellAll ride along with a profile load and never decide it. */
function sameRules(a: LootFilter, b: LootFilter): boolean {
  const affixA = new Set(a.affixRules ?? []);
  const affixB = new Set(b.affixRules ?? []);
  return (
    LOOT_RULES.every((rule) => ruleAction(a, rule) === ruleAction(b, rule)) &&
    ETH_RULES.every((rule) => ethOnly(a, rule) === ethOnly(b, rule)) &&
    chasesJewels(a) === chasesJewels(b) &&
    affixA.size === affixB.size &&
    [...affixA].every((id) => affixB.has(id)) &&
    (a.rollMin ?? null) === (b.rollMin ?? null) &&
    (a.ethUpgrade === true) === (b.ethUpgrade === true)
  );
}

export function activeLootProfile(filter: LootFilter): BuiltinLootProfile | null {
  return READY_LOOT_PROFILES.find((profile) => sameRules(profile.filter, filter)) ?? null;
}
```

Add a comment above `sameRules` noting the duplication is deliberate while `lootFilter.ts` stays byte-identical to the replay copy.

- [ ] **Step 4: Run the focused test to verify it passes**

Run: `npx vitest run tests/lootFilterV2.test.ts`
Expected: PASS.

- [ ] **Step 5: Update `docs/reference/code-map.md` `lootProfiles.ts` row**

Append to that row: `READY_LOOT_PROFILES` (the presets then built-ins the picker lists) and `activeLootProfile` (rules-only match, ignoring KEEP/SELL marks).

- [ ] **Step 6: Commit Task 1**

```bash
git add src/game/lootProfiles.ts tests/lootFilterV2.test.ts docs/reference/code-map.md
git commit -m "feat(loot filter): add ready profile matching helpers"
```

---

### Task 2: Main-page summary, grouped rows, HOW IT DECIDES, unified profile picker

**Files:**
- Modify: `src/game/frontend/lootFilterScreen.ts`
- Modify: `src/game/lang/ko.json`, `src/game/lang/zh.json`, `src/game/lang/zh-TW.json`
- Modify tests: `tests/lootFilterLayout.test.ts`, `tests/lootFilter.test.ts`, `tests/lootFilterV2.test.ts`
- Modify docs: `docs/reference/menus-and-controls.md`, `docs/reference/code-map.md`, `docs/reference/items.md` (as named by `npm run docs:affected`)

**Interfaces:**
- Consumes `READY_LOOT_PROFILES` and `activeLootProfile` from Task 1; existing `loadProfileFilter`, `slotProfile`, `saveLootProfile`.
- Produces these exports in `lootFilterScreen.ts` (tests and translation coverage read them):
  - `HOW_NAME = 'HOW IT DECIDES'`
  - `ACTIVE_NAME = 'ACTIVE'`
  - `DROPS_HEADING = 'WHAT HAPPENS TO DROPS'`
  - `UNIQUES_HEADING = 'UNIQUES & RUNEWORDS'`
  - `OVERRIDES_HEADING = 'RULES THAT OVERRIDE'`
  - `READY_HEADING = 'READY-MADE PROFILES'`
  - `SAVED_HEADING = 'YOUR PROFILES'`
  - `SHARE_HEADING = 'SHARE'`
  - `DECIDES_HINT = 'Which rule wins and why'`
  - `PRIORITY_LINE = 'KEEP wins over every other line. Otherwise the strictest wins: HIDDEN > HIDE AND SELL > SELL > PICK UP'`
  - `PRIORITY_ROWS: readonly { label: string; text: string }[]`:
    1. `1 ALWAYS PICKED UP` / `New uniques and sets, Annihilus, Hellfire Torch, Gheed's Fortune, quest items, essences, and your own drops are always picked up`
    2. `2 FORCE PICKUP` / `Affix rules, chased jewels, ethereal-only twins, and Uniques-tab cards set to KEEP force a pickup`
    3. `3 FORCE SALE` / `Uniques-tab cards set to SELL force a sale`
    4. `4 UNIQUES & RUNEWORDS` / `IN MY COLLECTION decides uniques and sets alone; RUNEWORDS decides runewords alone`
    5. `5 EVERYTHING ELSE` / uses `PRIORITY_LINE` as its text
- Main page selectable rows, exact order: `PROFILES & SHARE`, `HOW IT DECIDES`, then headings/rows `WHAT HAPPENS TO DROPS` → `MAGIC ITEMS`, `RARE ITEMS`, `NOT FOR MY CLASS`, `CHARMS`, `JEWELS`, `BY KIND`, `HORADRIC CODEX`; `UNIQUES & RUNEWORDS` → `IN MY COLLECTION`, `ETHEREAL UNIQUES`, `RUNEWORDS`, `ETHEREAL RUNEWORDS`, `PER ITEM`; `RULES THAT OVERRIDE` → `CHASED JEWELS`, `AFFIX & ROLL RULES`; `PREVIOUS MENU`.
- `Page` gains `'decides'`; `Row` kinds: `'profiles' | 'decides' | 'heading' | 'ready' | 'priority'` plus existing `rule/eth/chase/items/kinds/affixes/affix/roll/ethUpgrade/slot/copy/import/back`; remove `'preset'` and `'builtin'`.

- [ ] **Step 1: Update the panel tests first so they express the new UI**

In `tests/lootFilterLayout.test.ts`:

- Import the new constants (`HOW_NAME`, `ACTIVE_NAME`, `DROPS_HEADING`, `UNIQUES_HEADING`, `OVERRIDES_HEADING`, `READY_HEADING`, `SAVED_HEADING`, `SHARE_HEADING`, `DECIDES_HINT`, `PRIORITY_LINE`, `PRIORITY_ROWS`) and update expected main target labels to:
  `['PROFILES & SHARE', HOW_NAME, 'MAGIC ITEMS', 'RARE ITEMS', 'NOT FOR MY CLASS', 'CHARMS', 'JEWELS', BY_KIND_NAME, 'HORADRIC CODEX', 'IN MY COLLECTION', ETH_ONLY_NAMES.collected, 'RUNEWORDS', ETH_ONLY_NAMES.runeword, PER_ITEM_NAME, 'CHASED JEWELS', 'AFFIX & ROLL RULES', 'PREVIOUS MENU']`.
  Assert `p.drawn` contains `DROPS_HEADING`, `UNIQUES_HEADING`, `OVERRIDES_HEADING`, `PRIORITY_LINE`, and `"CUSTOM: You set each line below"`. Assert no target labels equal any heading or summary text.
- Update the keyboard test: from the main page, ArrowDown moves `PROFILES & SHARE` → `HOW IT DECIDES` → `MAGIC ITEMS` (headings skipped); ArrowRight on `MAGIC ITEMS` steps its actions; Enter on `PROFILES & SHARE` opens the profile page; Enter on `HOW IT DECIDES` opens the priority page; Esc returns to the main page with the opener row chosen; a second Esc leaves.
- Replace the old `PRESET from CUSTOM` test with a picker test: from `{ magic: 'sell', gloves: 'keep' }`, click `PROFILES & SHARE` (opens with first ready row `OFF` chosen, main value `CUSTOM`), click `HIDE MAGIC` once → filter unchanged and drawn text is `PRESET_ASK.click`; click `HIDE MAGIC` again → filter becomes `{ magic: 'hide' }`; assert the `HIDE MAGIC` row shows `ACTIVE_NAME`, the main page `PROFILES & SHARE` row shows `HIDE MAGIC`, and moving to another row clears an active ask. Click `Leveling` from a known profile → loads in one press.
- Update the narrow-view test (`width = 390`): target `IN MY COLLECTION`, assert its six action words still wrap, every target satisfies `0 <= y` and `y + height <= 548` (the over-run bottom), and the summary/headings remain drawn.
- Update the "live sentence ... never-touched footnote" test: priority line is now always drawn on the main page; assert `PRIORITY_LINE`, the selected line's sentence, and `Never hides or sells...` are drawn, and remove the obsolete `startsWith('KEEP wins over')` false assertion.
- Extend the English-translation list with `HOW_NAME`, `ACTIVE_NAME`, all six heading constants, `DECIDES_HINT`, `PRIORITY_LINE`, and `PRIORITY_ROWS.flatMap((row) => [row.label, row.text])`; remove any removed-constant references.

In `tests/lootFilter.test.ts`:

- Update the main-page row-order assertions to the exact new order above.
- Rewrite the "keys and pad" test: Enter on the first row opens `PROFILES & SHARE` rather than stepping a preset; ArrowDown from there works, and test `MAGIC ITEMS` stepping via ArrowDown twice from the top after returning.
- Update the click test row order and keep its BY KIND / PREVIOUS MENU expectations.
- Update the Korean translation list with the new English literals (or rely on the new coverage assertions; keep the explicit list in sync).

In `tests/lootFilterV2.test.ts` (panel section):

- Update profile-page tests to the new row order (9 ready rows before slots, 4 slots, copy, import, back; headings skipped by keys). Replace fragile fixed `ArrowDown` counts with clicking the named row where the test is not specifically about arrows; for arrow tests, count to the target selectable row using the 9-ready/4-slot order.
- Add tests:
  - unified picker lists all nine ready profiles; current filter matching `Terror Farm` shows `ACTIVE` on `Terror Farm` and `LOAD` on others; main `PROFILES & SHARE` value is `Terror Farm`; `keepAll`/`sellAll` marks survive loading a ready profile.
  - `HOW IT DECIDES` opens the priority page, shows the five priority labels (not headings), clicking each shows its `PRIORITY_ROWS` text in the drawn sentence, `PREVIOUS MENU` / Esc returns to main with `HOW IT DECIDES` chosen.
  - pointer tap/click on heading/summary coordinates does not change the filter or open a page (find coordinates between target boxes and assert no target exists for heading labels).
- Run: `npx vitest run tests/lootFilterLayout.test.ts tests/lootFilter.test.ts tests/lootFilterV2.test.ts`
  Expected: FAIL on new labels/imports before implementation.

- [ ] **Step 2: Rewrite `src/game/frontend/lootFilterScreen.ts`**

Update the file header comment to describe the new main page, `HOW IT DECIDES`, and unified picker.

Row lists:

```ts
const MAIN_ROWS: readonly Row[] = [
  { kind: 'profiles' },
  { kind: 'decides' },
  { kind: 'heading', text: DROPS_HEADING },
  { kind: 'rule', rule: 'magic' },
  { kind: 'rule', rule: 'rare' },
  { kind: 'rule', rule: 'other' },
  { kind: 'rule', rule: 'charm' },
  { kind: 'rule', rule: 'jewel' },
  { kind: 'kinds' },
  { kind: 'rule', rule: 'codex' },
  { kind: 'heading', text: UNIQUES_HEADING },
  { kind: 'rule', rule: 'collected' },
  { kind: 'eth', rule: 'collected' },
  { kind: 'rule', rule: 'runeword' },
  { kind: 'eth', rule: 'runeword' },
  { kind: 'items' },
  { kind: 'heading', text: OVERRIDES_HEADING },
  { kind: 'chase' },
  { kind: 'affixes' },
  { kind: 'back' },
];

const PROFILE_ROWS: readonly Row[] = [
  { kind: 'heading', text: READY_HEADING },
  ...READY_LOOT_PROFILES.map((_, index) => ({ kind: 'ready', index }) as const),
  { kind: 'heading', text: SAVED_HEADING },
  ...Array.from({ length: PROFILE_SLOTS }, (_, slot) => ({ kind: 'slot', slot }) as const),
  { kind: 'heading', text: SHARE_HEADING },
  { kind: 'copy' },
  { kind: 'import' },
  { kind: 'back' },
];

const DECIDES_ROWS: readonly Row[] = [
  ...PRIORITY_ROWS.map((_, i) => ({ kind: 'priority', step: (i + 1) as Priority }) as const),
  { kind: 'back' },
];
```

Behavior:

- `rowsFor`/`turn` add `'decides'`; `turn(to, from)` sets `chosen` to the active ready row if `to === 'profiles'` and one matches (via `activeLootProfile(filter())`), else to the first selectable row; returning to main from a subpage chooses the opener row as before.
- `label`/`value`/`choices`/`switched`/`step`/`said` handle every new `Row` kind; remove `preset`/`builtin` code and unused imports (`LOOT_PRESETS`, `presetHint`, `presetName`, `stepPreset`, `BUILTIN_LOOT_PROFILES`, `PROFILES_HINT`).
  - `value('profiles')` = `activeLootProfile(now)?.name ?? 'CUSTOM'`.
  - `value('ready')` = `ACTIVE_NAME` if `activeLootProfile(now)?.name === READY_LOOT_PROFILES[row.index].name`, else `LOAD_NAME`.
  - `said('profiles')` = active profile's hint or `CUSTOM_HINT`.
  - `said('decides')` = `DECIDES_HINT`.
  - `said('ready')` = `asking === row.index` ? `TOUCH ? PRESET_ASK.tap : PRESET_ASK.click` : `READY_LOOT_PROFILES[row.index].hint`.
  - `said('priority')` = `PRIORITY_ROWS[row.step - 1].text`; `said('heading')` = `''`.
  - `step('decides')` = `turn('decides')`; `step('priority')` = no-op; `step('ready')`: from CUSTOM (`activeLootProfile(filter()) === null`) first press sets `asking = row.index` and returns, second press (same row) clears `asking` and calls `set(loadProfileFilter(READY_LOOT_PROFILES[row.index].filter, filter()))`; from a known profile it loads immediately. `asking` stores the ready row's index; `choose` clears it when moving rows.
- Navigation: headings are not selectable. Add `isSelectable = (row) => row.kind !== 'heading'`; `move(dir)` loops to the next selectable row; `key` up/down uses it; `rowAt` ignores null placements; `placed` is `({...} | null)[]` (null for headings). `cycles` in `key` excludes profile rows and back/copy/import.
- Layout:
  - Main page summary block, drawn between title and first row: `wrapped(surface, v, \`${activeName}: ${activeHint}\`, { font: 'font16', color: tan })` and below it `wrapped(surface, v, PRIORITY_LINE, { font: 'font8', color: grey })`; include `summary.height + 4 + priority.height + 8` in the page height/room and `first` centering.
  - Headings draw in `surface.printFit(g, row.text, WIDTH / 2, y, { font: 'font8', color: tan }, v.width - 16)` with height `HEADING_SPAN * lineStep` (`HEADING_SPAN = 0.6`) and no `surface.target`; add `row.kind === 'heading' ? HEADING_SPAN : 1` to `spans`.
  - `allRows` for width math, `tallest`, `extra`/action-word layout, and `rowWidth` excludes headings; `values` uses `READY_LOOT_PROFILES.map(...)`, `ACTIVE_NAME`, existing values.
  - Keep `sentence`/`never` hint area and all existing action-word/target behavior; no headings/summary targets.
- Do not touch `src/game/lootFilter.ts`.

- [ ] **Step 3: Add translations in all three language files**

Add every new English literal from `lootFilterScreen.ts` (`HOW IT DECIDES`, `ACTIVE`, the six headings, `DECIDES_HINT`, `PRIORITY_LINE`, all `PRIORITY_ROWS` labels and texts, and any updated copy) to `src/game/lang/ko.json`, `zh.json`, `zh-TW.json` with matching script and no placeholders where none exist. Copy the existing tone/terms for KEEP/HIDDEN/HIDE AND SELL/SELL/PICK UP from those files. Run `npx vitest run tests/koreanCoverage.test.ts tests/chineseCoverage.test.ts tests/traditionalCoverage.test.ts`.

- [ ] **Step 4: Run targeted tests and fix**

Run: `npx vitest run tests/lootFilterLayout.test.ts tests/lootFilter.test.ts tests/lootFilterV2.test.ts tests/koreanCoverage.test.ts tests/chineseCoverage.test.ts tests/traditionalCoverage.test.ts tests/gameTextStyle.test.ts tests/docs.test.ts`
Expected: PASS. Also run `git diff -- src/game/lootFilter.ts` and confirm empty.

- [ ] **Step 5: Update living docs**

- `docs/reference/menus-and-controls.md`: update the `## The loot filter` bullets: new main-page order with summary/priority line and section headings, `HOW IT DECIDES` page, unified `PROFILES & SHARE` page (ready-made presets + built-ins, slots, share), removal of the main-page `PRESET` stepper and the CUSTOM two-press guard now applying in the picker, and headings/summary not being selectable.
- `docs/reference/items.md`: update the loot-filter profiles/panel paragraph to match the unified picker and priority page if `docs:affected` names it; do not change rule semantics.
- `docs/reference/code-map.md`: update `lootFilterScreen.ts` row for the new layout/export constants/`decides` page/unified picker; keep `lootProfiles.ts` row current.
- Run `npm run docs:affected`; bring any other listed living doc in line or note in the commit message that it still holds (`docs/reference/languages.md` likely holds because only new keys were added).

- [ ] **Step 6: Full verification**

Run:
`npx tsc && npx tsc -p desktop && npx tsc -p online && npx tsc -p online/test && node tools/docs.ts check`
Then:
`npx vitest run --maxWorkers 2`
Expected: all clean/passing (full suite is ~7 minutes locally).

- [ ] **Step 7: Commit Task 2**

```bash
git add src/game/frontend/lootFilterScreen.ts src/game/lang/ko.json src/game/lang/zh.json src/game/lang/zh-TW.json tests/lootFilterLayout.test.ts tests/lootFilter.test.ts tests/lootFilterV2.test.ts docs/reference/menus-and-controls.md docs/reference/code-map.md docs/reference/items.md
git commit -m "feat(loot filter): clarify the panel and unify profile selection"
```

Include a `Docs:` line in the message if `languages.md` or another affected doc still holds.

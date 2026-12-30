# Anti-cheat Honest-Run Guard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add tests and sync checks that fail when a new web feature adds an action kind, loot-filter value/field, or screen without honest-run anti-cheat coverage, or changes shared validators without mirroring them to `d2-replay`.

**Architecture:** One vitest suite in `d2-survivors-web/tests/anticheatHonestRuns.test.ts` holds an honest fixture per `ActionKind`, enumerates loot-filter constants and declared filter fields, and parses the `ScreenName` union for guard coverage. `d2-private-server/bin/check-repo-sync.ts` gains byte-parity checks for `actionCheck.ts`, `lootFilter.ts`, and `saveActions.ts` between the web repo and `d2-replay`.

**Tech Stack:** TypeScript, vitest (web), Bun + `node:crypto`/`node:fs` (server sync check).

**Spec:** `docs/superpowers/specs/2026-12-31-anticheat-honest-runs-design.md`

## Global Constraints

- No new dependencies.
- Web test command: `npx vitest run tests/anticheatHonestRuns.test.ts`.
- Server sync command: `bun run bin/check-repo-sync.ts`, expected `check-repo-sync: 36/36 checks clean` (30 existing + 6 new: exists + parity for each of 3 shared files).
- Tests must not require a D2 data directory, Chromium, or network.

## Review Focus

- `readAction` drops extra fields silently: an honest action carrying a valid optional field (`socket`, `count`, `button`, `choice`) must still be accepted and must not produce `oddValues`.
- Loot-filter fields that equal their default (`pick`, `charm`/`jewel` `keep`) make `readLootFilter` return `undefined` because the filter is not set away; tests must not treat that as a rejection.
- A new `ActionKind` added only to `saveActions.ts` (not `actionCheck.ts`) fails the `STEPS` key equality; one added only to `actionCheck.ts` fails the `ACTION_KINDS` equality.
- A new field on the `LootFilter` type that is not added to the maximal fixture fails the source-scan drift test.
- Byte-parity checks must tolerate one side missing (report a drift, do not throw) and use the existing `check()` helper.

---

### Task 1: Honest action coverage and drift test

**Files:**
- Create: `d2-survivors-web/tests/anticheatHonestRuns.test.ts`

**Interfaces:**
- Consumes: `ACTION_KINDS`, `readAction`, `oddValues` from `../src/game/online/actionCheck.ts`; `STEPS` from `../src/game/saveActions.ts`; constants `POWER_UP_IDS`, `MAX_BULK_RANKS`, `AKARA_POTIONS`, `MERC_TYPES`, `ATTRIBUTES`, `DIFFICULTIES`, `FORGE_ACTS`, `WISHES`, `SKILL_PAGES`, `HERO`, `STASH_TABS`, `STASH_PAGES`, `CARD_COUNT`.
- Produces: `HONEST_ACTIONS: Record<ActionKind, Record<string, unknown>>` (module-local).

- [ ] **Step 1: Write the failing test**

Create `tests/anticheatHonestRuns.test.ts` with imports and these tests (fixture map initially `{}` cast as `Record<ActionKind, Record<string, unknown>>` so the coverage test fails on keys):

```ts
// Anti-cheat honest-run guard: every web action kind, loot-filter value/field and guard screen is covered so a new
// feature cannot make an honest run get refused (readAction null) or marked modified (oddValues non-empty).
import { describe, expect, test } from 'vitest';
import { ACTION_KINDS, oddValues, readAction } from '../src/game/online/actionCheck.ts';
import { STEPS } from '../src/game/saveActions.ts';
import { AKARA_POTIONS } from '../src/game/akaraWares.ts';
import { SKILL_PAGES } from '../src/game/classes/trees.ts';
import { CARD_COUNT } from '../src/game/craft.ts';
import { DIFFICULTIES } from '../src/game/difficulty.ts';
import { FORGE_ACTS } from '../src/leaderboard/forge.ts';
import { MERC_TYPES } from '../src/game/hire.ts';
import { STASH_TABS } from '../src/game/itemGrid.ts';
import { MAX_BULK_RANKS, POWER_UP_IDS } from '../src/game/meta.ts';
import { HERO } from '../src/game/paperDoll.ts';
import { WISHES } from '../src/game/quests.ts';
import { ATTRIBUTES } from '../src/game/upgrades.ts';

const CLS = 'sorceress';
const HONEST_ACTIONS = { /* fixtures added in Step 3 */ } as Record<string, Record<string, unknown>>;

describe('honest actions pass the anti-cheat reader and oddValues', () => {
  test('the fixture manifest covers every ActionKind and every STEPS key', () => {
    expect(Object.keys(HONEST_ACTIONS).sort()).toEqual([...ACTION_KINDS].sort());
    expect(Object.keys(HONEST_ACTIONS).sort()).toEqual(Object.keys(STEPS).sort());
  });

  test('every honest fixture is read and raises no oddValues', () => {
    for (const [kind, raw] of Object.entries(HONEST_ACTIONS)) {
      const read = readAction(raw);
      expect(read, `${kind} readAction`).not.toBeNull();
      expect(oddValues(raw), `${kind} oddValues`).toEqual([]);
      expect(oddValues(read), `${kind} oddValues(read)`).toEqual([]);
    }
  });

  test('optional fields the game sends stay accepted and quiet', () => {
    const variants: Array<Record<string, unknown>> = [
      { kind: 'buyRank', id: POWER_UP_IDS[0], count: 1 },
      { kind: 'buyRank', id: POWER_UP_IDS[0], count: MAX_BULK_RANKS },
      { kind: 'swapWeapons', cls: CLS, from: 'world' },
      { kind: 'swapWeapons', cls: CLS, from: 'character', button: true },
      { kind: 'swapWeapons', cls: CLS, from: 'stash', button: true },
      { kind: 'useQuest', cls: CLS, item: 'item-1' },
      { kind: 'useQuest', cls: CLS, item: 'item-1', choice: 1 },
      { kind: 'useQuest', cls: CLS, item: 'item-1', choice: ATTRIBUTES[0] },
      { kind: 'setSkillMod', cls: CLS, skill: 'fireball', option: null },
      { kind: 'setSkillMod', cls: CLS, skill: 'fireball', option: 'mod-a' },
      { kind: 'christmasLetter', cls: CLS, wish: WISHES[0] },
      { kind: 'christmasLetter', cls: CLS, wish: 'skiller', page: SKILL_PAGES[0] },
      { kind: 'christmasLetter', cls: CLS, wish: 'temper', item: 'item-1', line: 's12' },
      { kind: 'craftStep', cls: CLS, step: { kind: 'pick', card: 0 } },
      { kind: 'craftStep', cls: CLS, step: { kind: 'raise', card: CARD_COUNT - 1 } },
      { kind: 'craftStep', cls: CLS, step: { kind: 'reroll' } },
      { kind: 'craftStep', cls: CLS, step: { kind: 'leave' } },
      { kind: 'putDown', cls: CLS, grid: 'inventory', cell: { x: 0, y: 0 }, socket: 0 },
      { kind: 'wear', cls: CLS, owner: HERO, slot: 'head', socket: 6 },
      { kind: 'equip', cls: CLS, owner: HERO, item: 'item-1', stash: false, slot: 'head' },
      { kind: 'redraftOpen', cls: CLS, onRun: true, bound: DIFFICULTIES[0] },
      { kind: 'redraftOpen', cls: CLS, onRun: false, bound: null },
      { kind: 'buyBack', buyer: null, item: 'item-1' },
      { kind: 'buyBack', buyer: CLS, item: 'item-1' },
    ];
    for (const raw of variants) {
      const read = readAction(raw);
      expect(read, JSON.stringify(raw)).not.toBeNull();
      expect(oddValues(raw), JSON.stringify(raw)).toEqual([]);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/anticheatHonestRuns.test.ts`
Expected: FAIL — `the fixture manifest covers every ActionKind and every STEPS key` because `HONEST_ACTIONS` is empty.

- [ ] **Step 3: Fill `HONEST_ACTIONS` with one valid raw action per `ActionKind`**

Use `CLASS_LIST` value `CLS = 'sorceress'`, item ids matching `/^[A-Za-z0-9._:-]{1,40}$/` (e.g. `'item-1'`), cells within `0..16`, `MERC_TYPES[0]`, `AKARA_POTIONS[0]`, `POWER_UP_IDS[0]`, `ATTRIBUTES[0]`, `DIFFICULTIES[0]`, `FORGE_ACTS[0]`, `WISHES[0]`, `SKILL_PAGES[0]`, `CARD_COUNT - 1`, `HERO`, and `STASH_TABS[0]` / `STASH_TABS[STASH_TABS.length - 1]` for grid/stash variants. Include one entry per kind returned by `ACTION_KINDS` (for example `pickUp` with `from: { grid: 'inventory', x: 0, y: 0 }`, `wear` with `owner: HERO`, `shopShown` with all four booleans, `christmasLetter` with `wish: 'soj'`, `craftStep` with `{ kind: 'pick', card: 0 }`, `redraftOpen` with `onRun: false, bound: null`, `lootFilter` with `filter: { magic: 'sell' }`). Change the declaration to `const HONEST_ACTIONS: Record<ActionKind, Record<string, unknown>> = { ... }` (import `type ActionKind` from `../src/game/saveActions.ts`).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/anticheatHonestRuns.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add tests/anticheatHonestRuns.test.ts
git commit -m "test(anticheat): cover every honest action kind against readAction and oddValues"
```

---

### Task 2: Loot-filter and guard drift coverage

**Files:**
- Modify: `d2-survivors-web/tests/anticheatHonestRuns.test.ts`

**Interfaces:**
- Consumes: `AFFIX_RULES`, `ETH_RULES`, `LOOT_ACTIONS`, `LOOT_RULES`, `ROLL_MIN_OPTIONS`, `lineActions`, `oddLootValues`, `readLootFilter` from `../src/game/lootFilter.ts`; `decodeFilter`, `encodeFilter` from `../src/game/lootProfiles.ts`; `clampMoveVector`, `createScreenGuard`, `isIllegalMoveVector`, `stripDebugHandles` from `../src/game/anticheatGuards.ts`.
- Produces: `maximalFilter()` helper and source-scan helpers local to the test file.

- [ ] **Step 1: Write the failing tests**

Append to `tests/anticheatHonestRuns.test.ts`:

```ts
import { readFileSync } from 'node:fs';
import {
  AFFIX_RULES, ETH_RULES, LOOT_ACTIONS, LOOT_RULES, ROLL_MIN_OPTIONS, lineActions, oddLootValues, readLootFilter,
} from '../src/game/lootFilter.ts';
import { decodeFilter, encodeFilter } from '../src/game/lootProfiles.ts';
import { clampMoveVector, createScreenGuard, isIllegalMoveVector, stripDebugHandles } from '../src/game/anticheatGuards.ts';

const maximalFilter = () => ({
  ...Object.fromEntries(LOOT_RULES.map((rule) => [rule, 'sell'])),
  ethOnly: Object.fromEntries(ETH_RULES.map((rule) => [rule, true])),
  keepAll: ['Harlequin Crest'],
  sellAll: ['Gheed\'s Fortune'],
  chaseJewels: false,
  affixRules: [...AFFIX_RULES],
  rollMin: ROLL_MIN_OPTIONS[0],
  ethUpgrade: true,
});

describe('honest loot filters never raise oddValues', () => {
  test('every rule and action the game offers is accepted', () => {
    for (const rule of LOOT_RULES) {
      for (const action of lineActions(rule)) {
        const raw = { [rule]: action };
        expect(oddLootValues(raw), `${rule}=${action}`).toEqual([]);
        expect(oddValues({ kind: 'lootFilter', filter: raw }), `${rule}=${action}`).toEqual([]);
        const read = readLootFilter(raw);
        if (read !== undefined) expect(read[rule], `${rule}=${action}`).toBe(action);
      }
    }
  });

  test('every affix rule, roll threshold, eth switch and action is accepted', () => {
    for (const id of AFFIX_RULES) expect(oddLootValues({ affixRules: [id] }), id).toEqual([]);
    for (const roll of ROLL_MIN_OPTIONS) expect(oddLootValues({ rollMin: roll }), String(roll)).toEqual([]);
    for (const rule of ETH_RULES) expect(oddLootValues({ ethOnly: { [rule]: true } }), rule).toEqual([]);
    for (const action of LOOT_ACTIONS) expect(oddLootValues({ magic: action }), action).toEqual([]);
    expect(oddLootValues({ chaseJewels: false })).toEqual([]);
    expect(oddLootValues({ ethUpgrade: true })).toEqual([]);
  });

  test('a maximal honest filter reads, stays quiet and survives a D2SF1 round-trip', () => {
    const raw = maximalFilter();
    expect(oddValues({ kind: 'lootFilter', filter: raw })).toEqual([]);
    expect(readLootFilter(raw)).toEqual(raw);
    const code = encodeFilter(raw);
    const decoded = decodeFilter(code);
    expect(decoded.ok, JSON.stringify(decoded)).toBe(true);
    if (decoded.ok) expect(oddValues({ kind: 'lootFilter', filter: decoded.filter })).toEqual([]);
  });

  test('every field declared on the LootFilter type is exercised by the maximal fixture', () => {
    const source = readFileSync(new URL('../src/game/lootFilter.ts', import.meta.url), 'utf8');
    const block = /export type LootFilter =[^{]*\{([\s\S]*?)\};/.exec(source)?.[1] ?? '';
    const keys = [...block.matchAll(/^\s{2}(\w+)\?:/gm)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(0);
    const raw = maximalFilter();
    for (const key of keys) expect(Object.hasOwn(raw, key), key).toBe(true);
  });
});

describe('anticheat guards cover every screen and boundary', () => {
  test('every ScreenName opens and consumes through createScreenGuard', () => {
    const source = readFileSync(new URL('../src/game/anticheatGuards.ts', import.meta.url), 'utf8');
    const union = /export type ScreenName = ([^;]+);/.exec(source)?.[1] ?? '';
    const names = [...union.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const guard = createScreenGuard();
      guard.open(name as never, 1);
      expect(guard.consume(name as never, () => 'ok')).toEqual({ ok: true, value: 'ok' });
      expect(guard.consume(name as never)).toEqual({ ok: false, fault: 'stale_screen_cmd' });
      guard.close();
      expect(guard.activeModal).toBeNull();
    }
  });

  test('move vector guards clamp and flag at the boundary', () => {
    expect(clampMoveVector({ x: 3, y: 4 })).toEqual({ x: 0.6, y: 0.8 });
    expect(isIllegalMoveVector({ x: 1.005, y: 0 })).toBe(false);
    expect(isIllegalMoveVector({ x: 1.02, y: 0 })).toBe(true);
    expect(isIllegalMoveVector({ x: NaN, y: 0 })).toBe(true);
  });

  test('stripDebugHandles removes __d2game only in production', () => {
    const dev = { __d2game: {} };
    stripDebugHandles(dev, false);
    expect('__d2game' in dev).toBe(true);
    const prod = { __d2game: {} };
    stripDebugHandles(prod, true);
    expect('__d2game' in prod).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails or passes as expected**

Run: `npx vitest run tests/anticheatHonestRuns.test.ts`
Expected: the source-scan tests pass only if the regex matches the declared type blocks; if a regex is empty the `expect(keys.length).toBeGreaterThan(0)` / `expect(names.length).toBeGreaterThan(0)` assertion fails and the regex must be narrowed to the exact declaration block in `lootFilter.ts` / `anticheatGuards.ts` (do not loosen the assertion).

- [ ] **Step 3: Fix any drift found**

If a maximal filter or source-scan test fails because a declared field is missing from `maximalFilter()` or a valid shape is flagged, add the honest value to the fixture/whitelist in `lootFilter.ts` (and mirror to `d2-replay` in Task 3); do not remove the assertion.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/anticheatHonestRuns.test.ts`
Expected: PASS (all tests).

- [ ] **Step 5: Commit**

```bash
git add tests/anticheatHonestRuns.test.ts src/game/lootFilter.ts
git commit -m "test(anticheat): drift-check honest loot filter fields and guard screens"
```

---

### Task 3: Cross-repo validator parity in `check-repo-sync`

**Files:**
- Modify: `d2-private-server/bin/check-repo-sync.ts`

**Interfaces:**
- Consumes: existing `check(label, ok, detail)`, `CLIENT`, `REPLAY` path constants in `check-repo-sync.ts`.
- Produces: six additional `check()` calls (exists + parity per shared file); total check count rises from 30 to 36 in the clean tree.

- [ ] **Step 1: Add the failing drift check**

In `bin/check-repo-sync.ts`, after the `anticheatGuards.ts` parity block (inside the `if (existsSync(serverLockPath) && existsSync(clientLockPath))` block), add:

```ts
  const sharedValidators = [
    ['actionCheck.ts', join(CLIENT, 'src', 'game', 'online', 'actionCheck.ts'), join(REPLAY, 'src', 'sim', 'online', 'actionCheck.ts')],
    ['lootFilter.ts', join(CLIENT, 'src', 'game', 'lootFilter.ts'), join(REPLAY, 'src', 'sim', 'lootFilter.ts')],
    ['saveActions.ts', join(CLIENT, 'src', 'game', 'saveActions.ts'), join(REPLAY, 'src', 'sim', 'saveActions.ts')],
  ] as const;
  for (const [name, clientPath, replayPath] of sharedValidators) {
    check(`${name} exists in web and d2-replay`, existsSync(clientPath) && existsSync(replayPath));
    if (existsSync(clientPath) && existsSync(replayPath)) {
      check(`${name} byte parity`, readFileSync(clientPath).equals(readFileSync(replayPath)));
    }
  }
```

- [ ] **Step 2: Run the sync check to verify it passes clean**

Run: `bun run bin/check-repo-sync.ts`
Expected: `check-repo-sync: 36/36 checks clean` (30 existing + 6 new).

- [ ] **Step 3: Verify drift is caught (temporary negative test)**

Temporarily append a comment line to `d2-replay/src/sim/lootFilter.ts`, run `bun run bin/check-repo-sync.ts`, confirm it exits non-zero naming `lootFilter.ts byte parity`, then revert the temporary edit with `git checkout -- src/sim/lootFilter.ts` in `d2-replay` and rerun to confirm clean.

- [ ] **Step 4: Commit**

```bash
git add bin/check-repo-sync.ts
git commit -m "chore(sync): enforce web/d2-replay parity for action and loot-filter validators"
```

# Anti-cheat honest-run false-flag guard — design

## Intent

New features in `d2-survivors-web` must not cause honest runs to be refused or marked by the anti-cheat (`modified` via `oddValues`, `readAction` returning null, or the server loading a stale copy of the validators from `d2-replay`). The gate is a coverage manifest plus drift checks: adding a new action kind, loot-filter value/field, or screen without adding an honest fixture and mirroring the shared validator files fails the suite before a run can be flagged.

## Goals

- Every `ActionKind` in the game has an honest fixture that `readAction` accepts and `oddValues` reports empty for.
- Every value and field the game's own loot filter can produce passes `readLootFilter` and `oddLootValues` with zero odd values.
- Every `ScreenName` is exercised through `createScreenGuard`; move-vector and prod debug-handle guards stay covered.
- Adding a new action kind, loot rule/action/affix rule/roll threshold/eth rule/filter field/screen name without coverage fails a test.
- The server-side validator copies (`actionCheck.ts`, `lootFilter.ts`, `saveActions.ts`) stay byte-identical between `d2-survivors-web` and `d2-replay`.

## Non-goals

- Live gameplay simulation parity between client and replay worker (already pinned by `replay.lock.json` worker hash and the playtest harness).
- Tamper-signal allowlists for foreign scripts or desktop `app.asar` checks.
- Catching modified-client values outside the loot filter (existing `oddValues` scope).

## Approaches

1. **Coverage manifest + drift checks (chosen).** A vitest suite in the web repo holds honest fixtures keyed by `ActionKind` and asserts its keys equal the runtime lists (`ACTION_KINDS`, `STEPS`, loot-filter constants, source-declared `LootFilter` extra keys, `ScreenName` union). `bin/check-repo-sync.ts` gains byte-parity checks for the three shared validator files. Cheap, runs in existing suites, fails loudly at the exact new symbol.
2. **Live playtest scenarios per feature.** Exercises real runs end to end but is slow, requires D2 data and Chromium, and cannot run per-commit.
3. **Unit tests only, no manifest.** Covers today's shapes but silently misses the next new action kind or filter field.

Approach 1 trades nothing away for the drift requirement and keeps the fast unit suite as the gate.

## Design

### Web: `tests/anticheatHonestRuns.test.ts`

- `HONEST_ACTIONS: Record<ActionKind, Record<string, unknown>>` with one raw action per kind, built from the game's own constants (`POWER_UP_IDS[0]`, `AKARA_POTIONS[0]`, `MERC_TYPES[0]`, `ATTRIBUTES[0]`, `DIFFICULTIES[0]`, `FORGE_ACTS[0]`, `WISHES[0]`, `SKILL_PAGES[0]`, `HERO`, `'sorceress'`, etc.).
- Drift test: `Object.keys(HONEST_ACTIONS).sort()` equals `[...ACTION_KINDS].sort()` and `Object.keys(STEPS).sort()`.
- For each fixture: `readAction(raw)` is non-null, `oddValues(raw)` is `[]`, `oddValues(readAction(raw)!)` is `[]`.
- Optional-field variants: `buyRank` counts `1` and `MAX_BULK_RANKS`, `sortGrid` over every `GRIDS × SORT_MODES`, `swapWeapons` over `SWAP_FROM` with and without `button`, `useQuest` choices, `christmasLetter` wishes (skiller page, temper item+line), `craftStep` pick/raise/reroll/leave, `setSkillMod` option null/string, `equip`/`wear`/`putDown` with and without `socket`.
- Loot filter drift: every `LOOT_RULES × lineActions(rule)`, every `AFFIX_RULES`, `ROLL_MIN_OPTIONS`, `ETH_RULES`, `keepAll`/`sellAll`/`chaseJewels`/`ethUpgrade`, a maximal filter, and `encodeFilter` → `decodeFilter` round-trip all pass `readLootFilter` and `oddValues({ kind: 'lootFilter', filter })` empty. A source-scan test reads `src/game/lootFilter.ts` and extracts the extra keys declared in `export type LootFilter = ... & { ... }`, asserting each is present in the maximal fixture so a new field is tested.
- Guards drift: parse `ScreenName` union from `src/game/anticheatGuards.ts` and exercise each through `createScreenGuard` open/consume/close; cover `clampMoveVector` and `isIllegalMoveVector` boundaries and `stripDebugHandles` prod/dev.

### Server: `bin/check-repo-sync.ts`

Add byte-parity checks between `d2-survivors-web` and `d2-replay` for:

- `src/game/online/actionCheck.ts` ↔ `src/sim/online/actionCheck.ts`
- `src/game/lootFilter.ts` ↔ `src/sim/lootFilter.ts`
- `src/game/saveActions.ts` ↔ `src/sim/saveActions.ts`

They are byte-identical today; a web change that alters action reading, odd-value detection, or save action shapes without mirroring to the replay kit fails sync.

## Constraints

- Web tests run with `npx vitest run tests/anticheatHonestRuns.test.ts` (vitest).
- Server sync check runs with `bun run bin/check-repo-sync.ts` and must report all checks clean.
- No new dependencies.
- Tests import game modules directly; no D2 data directory or browser needed.

## Left to the builder

Fixture literal values for each action kind must satisfy `actionCheck.ts` readers (e.g. `ITEM_ID` regex, cell bounds `0..16`, `SOCKET_MOST`, `MOD_KEY`, `LINE_KEY`). Any new drift source-scan regex should stay narrow to the declared type blocks so comments and other declarations don't match.

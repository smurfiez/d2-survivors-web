# D2 Survivors — 13-Feature QoL Suite (Swarm Implementation Plan)

- **Date:** 2026-12-30
- **Target Model / Harness:** `deepseek-flash-1214` via OpenCode Swarm
- **Target Repos:**
  - Client: `/Users/smurf/games/d2-survivors-web`
  - Shared Replay Sim: `/Users/smurf/games/d2-replay`
  - Private Server (lock/parity checks): `/Users/smurf/games/d2-private-server`
- **Target Local Build ID:** `20261230.2` *(local sync only — **NEVER** deploy live or push remotes)*
- **Reference Docs:** [Save actions](../reference/save-actions.md) · [Items & Forge](../reference/items.md) · [Camp](../reference/camp.md) · [Menus & controls](../reference/menus-and-controls.md) · [Ideas](../history/ideas.md)

---

## 0. Hard Invariants (Every Worker Must Obey)

1. **Disjoint File Ownership:** Within any parallel wave, workers may **only** edit files explicitly listed in their `Files Owned` block. Shared hub files (`src/game/Game.ts`, `src/game/d2hud.ts`, `src/game/hud.ts`, `src/style.css`, `src/game/saveActions.ts`, `src/game/online/actionCheck.ts`, `src/game/lang/*.json`, `docs/reference/*`) are **never** touched by two parallel workers — only by that wave's single **Integrator** worker.
2. **Replay Determinism & Online Safety:**
   - Never mutate simulation state (`World`, `Player`, `Save`) outside camp-only UI, `localStorage` prefs, `Game.logged(...)`, or `SaveAction`s.
   - Every `SaveAction` in `src/game/saveActions.ts` must validate all preconditions **before** mutating `save` (a refused action must leave `save` byte-for-byte unchanged).
   - Never add runtime imports from `src/game/items.ts` or `src/game/itemStats.ts` into `src/game/lootFilter.ts` (`type`-only imports only).
   - Never touch `Save` schema for client-only preferences (Camp FRW, Training Presets, Waypoint Pins, Akara Belt Mix/Auto-Refill, Skill Wishlist, Loot Profiles). Store those in `localStorage` (`d2s:*` keys) with safe `try/catch` guards.
3. **i18n Coverage (`tests/{korean,chinese,traditional}Coverage.test.ts`):**
   - Every new player-facing string in `src/game/**/*.ts` must be added to `src/game/lang/ko.json`, `src/game/lang/zh.json`, and `src/game/lang/zh-TW.json` with identical `{0}`, `{1}` placeholder numbering across all three files.
   - Non-player-facing string literals that trip `tests/gameText.ts` go in `src/game/lang/english-only.json`.
   - Use `tr(...)` on template/label strings; translate dynamic fragments individually before joining.
4. **Docs & Code Map (`tests/docs.test.ts`):**
   - Every new file under `src/` must get a one-line entry in `docs/reference/code-map.md`.
   - Update living reference docs (`items.md`, `camp.md`, `menus-and-controls.md`, `save-actions.md`) when behavior changes.
5. **Strict Diablo II 1.14 Visual Aesthetic (Every New Graphic & UI Element):**
   - **No modern web UI:** Never use rounded pills (`border-radius > 2px`), emoji (`⭐`, `🔥`), neon glows, glassmorphism, Tailwind-style flat buttons, or system sans-serif fonts (`Arial`/`Inter`/`system-ui`) inside D2UI.
   - **Reuse D2's exact primitives:**
     - **Buttons:** Always use `hud.textButton(...)` (D2 stone buttons) or `hud.pageButton(...)` (`buysellbtn.dc6` arrows/blank stone).
     - **Text & Numbers:** Always render labels, counts, badges, and headings via `hud.canvas(text, 'font16' | 'font8' | 'font6', color)` or `hud.print(...)` using D2 bitmap fonts and D2's palette (`white`, `gold`, `blue`, `green`, `orange`, `red`, `grey`).
     - **Panels, Bars & Badges:** Sharp-cornered `0px` radius, `rgba(10, 8, 6, 0.92)` dark stone/parchment fill, `1px`–`2px` aged bronze/gold bevel borders (`#6e5a3a` / `#9c8353`, matching `QUEST_BOX`, item hover boxes, `#npc-menu`, and `#d2-stamina`).
     - **Icons & Glyphs:** Use existing extracted D2 icons (e.g., Paladin aura skill icons) or crisp 1px-outlined pixel glyphs matching `src/game/mapGlyphs.ts` (never Unicode emoji).
     - **Text Inputs (Direct Tier / Filter Import):** Match `leaderboardPanel.ts` `findInput` and `saveTransfer.ts` — dark recessed `#0c0a08`, `1px solid #6e5a3a`, Cinzel/Exocet `#e8dcc4` text, `0px` border-radius.
6. **No Game Files, No Secrets, No Live Deploys:**
   - Never commit `public/d2`, MPQs, or secrets (`tests/noGameFiles.test.ts`, `tests/noSecrets.test.ts`).
   - Never run live deploy scripts, `tools/changelog.ts release`, or `git push`.

---

## 1. Wave & Parallelism Map

```text
Wave 1 (Pure Client: Camp, HUD, Merc, Training)
  ├─ [parallel] w1-hud-merc   (camp.ts, merc.ts, mercView.ts, mercPortrait.ts + test)
  ├─ [parallel] w1-training   (trainingPresets.ts + test)
  └─ [serial]   w1-integrator (Game.ts, hud.ts, d2hud.ts, play/index.html, style.css, lang/*.json)

Wave 2 (Pure Client: Waypoint, Akara, Evo Badges, Wishlist)
  ├─ [parallel] w2-waypoint   (waypointPrefs.ts + test)
  ├─ [parallel] w2-belt       (beltPrefs.ts + test)
  ├─ [parallel] w2-wishlist   (wishlist.ts + test)
  ├─ [parallel] w2-evo        (upgrades.ts + test)
  └─ [serial]   w2-integrator (waypointPanel.ts, d2screens.ts, d2hud.ts, hud.ts, Game.ts, style.css, lang/*.json)

Wave 3 (SaveActions + Animated Auto-Temper)
  ├─ [parallel] w3-gridsort    (gridSort.ts + test)
  ├─ [parallel] w3-autotemper  (autoTemper.ts + test)
  ├─ [parallel] w3-bulk-charsi (meta.ts + test)
  └─ [serial]   w3-integrator  (saveActions.ts, actionCheck.ts, commands.ts, character.ts, d2hud.ts, d2screens.ts, Game.ts, style.css, lang/*.json)

Wave 4 (Loot Filter v2 + Cross-Repo d2-replay / d2-private-server Sync)
  ├─ [parallel] w4-filter-core  (lootFilter.ts, lootProfiles.ts + test)
  ├─ [parallel] w4-roll-quality (uniquesTab.ts + test)
  ├─ [serial]   w4-integrator   (lootFilterScreen.ts, Game.ts, lang/*.json, docs/reference/*, public/changelog.json)
  └─ [serial]   w4-replay-sync  (../d2-replay mirror + build:runtimes + commit, ../d2-private-server sync-replay-lock + check-repo-sync)

Wave 5 (Dedicated Final Review & Audit)
  ├─ [parallel] rev-correctness     (logic, edge cases, online/replay races, SaveAction atomicity)
  ├─ [parallel] rev-ux-i18n         (card heights, HUD layout/portrait, keyboard traps, ko/zh/zh-TW, docs)
  ├─ [parallel] rev-parity-security (actionCheck bounds, oddLootValues, d2-replay parity, repo-sync)
  └─ [serial]   coordinator-fix     (apply valid findings, re-sync d2-replay if needed, final full green gate)
```

---

## 2. Detailed Wave Specifications

---

### WAVE 1 — Camp FRW, Hardcore Run Badge, Terror Pace Markers, Merc Auras/Countdown, Training Presets

#### Worker `w1-hud-merc` (Parallel)
- **Features:** #1 Camp FRW constants, #4 Mercenary Panel Aura Levels (`HOR-8232`) + HUD Revive Countdown data.
- **Files Owned:**
  - `src/game/camp.ts`
  - `src/game/merc.ts`
  - `src/game/mercView.ts`
  - `src/game/mercPortrait.ts`
  - `tests/mercAurasAndCamp.test.ts` *(new)*
- **Files Read-Only:** `src/game/gearSkills.ts`, `src/game/mercs/desert.ts`, `src/game/skills.ts`, `src/game/config.ts`.
- **Exact Contract & Implementation:**
  1. `src/game/camp.ts`: Export `CAMP_SPEED_MULT = 1.5`, `CAMP_MIN_SPEED = 240`, and pure helper `campMoveSpeed(baseSpeed: number): number => Math.max(CAMP_MIN_SPEED, baseSpeed * CAMP_SPEED_MULT)`.
  2. `src/game/merc.ts`:
     - Export `MercAuraInfo = { id: PassiveId; name: string; level: number; d2Level?: number; source: 'hired' | 'gear' }`.
     - Add helper `mercActiveAuras(type, level, picks, worn, wares): MercAuraInfo[]` combining the Desert Merc's hired aura (`desertAura` / `standingAuras`) with every gear-granted aura from `gearAuraLevels` + `gearAuraD2Levels` (avoiding duplicates: if both hired and gear grant the same aura, list the higher effective source or both with distinct `source`).
     - Extend `MercStatus` (`mercStatus(world)` at `src/game/merc.ts:603-618`) with:
       - `reviveLeft?: number` — when `dead && coming`, `Math.max(1, Math.ceil(MERC_BACK - merc.fallen))` (seconds remaining, `MERC_BACK = 30`).
       - `hpText?: string` — e.g. `Math.ceil(merc.hp) + ' / ' + Math.ceil(merc.maxHp)`.
       - `auraLines?: string[]` — compact lines like `"Lv 17 Meditation (Gear)"` / `"Lv 12 Holy Freeze"` for portrait hover.
  3. `src/game/mercView.ts`:
     - Extend `MercView` (`mercRows(...)` at `src/game/mercView.ts:256-311`) with `auras: MercAuraInfo[]` populated via `mercActiveAuras(...)`.
  4. `src/game/mercPortrait.ts`:
     - Render a centered `.merc-countdown` element inside `#merc` displaying `${view.reviveLeft}s` while `dead && coming` (hidden otherwise).
     - Enrich the `#merc` hover box lines with `hpText` (when alive) or `"Revives in {0}s"` (when dead) plus `auraLines`.
  5. `tests/mercAurasAndCamp.test.ts`: Test `campMoveSpeed` floor & multiplier, `mercActiveAuras` (Desert hired aura + Insight/Infinity gear auras + non-Desert merc with gear aura), and `mercStatus` `reviveLeft` boundary values (`0s`, `15.1s`, `29.9s`).
- **Worker Verify:** `npx tsc && npx vitest run tests/mercAurasAndCamp.test.ts`

#### Worker `w1-training` (Parallel)
- **Features:** #5 Training Ground Presets & 1-Click Immunity Cycling (pure state & storage).
- **Files Owned:**
  - `src/game/trainingPresets.ts` *(new)*
  - `tests/trainingPresets.test.ts` *(new)*
- **Files Read-Only:** `src/game/trainingGround.ts`.
- **Exact Contract & Implementation:**
  1. `src/game/trainingPresets.ts`:
     - Export `TrainingPreset = { name: string; count: DummyCount; kind: DummyKind; tier: number; undying: boolean; builtin?: boolean }`.
     - Export `TRAINING_PRESET_SLOTS = 3`, `STORAGE_KEY = 'd2s:trainingPresets'`.
     - Export `builtinTrainingPresets(openTier: number): TrainingPreset[]` returning 3 ready presets:
       - `Boss (Best Tier)` (`count: 'boss'`, `kind: 'hellbovine'`, `tier: nearestTier(openTier)`, `undying: true`)
       - `50x Cows (T300)` (`count: 50`, `kind: 'hellbovine'`, `tier: Math.min(300, openTier)`, `undying: true`)
       - `10x Fire Immune` (`count: 10`, `kind: 'bloodlord1'`, `tier: nearestTier(openTier)`, `undying: true`)
       *(Clamp `tier` to valid `trainingTiers(openTier)` values.)*
     - Export `loadTrainingPresets(): (TrainingPreset | null)[]` (length 3, safe `localStorage` read/validate against `DUMMY_COUNTS` and `DUMMY_KINDS`), `saveTrainingPreset(slot: number, preset: TrainingPreset): void`, `clearTrainingPreset(slot: number): void`.
     - Export `cycleDummyKind(current: DummyKind): DummyKind` using `nextOf(DUMMY_KINDS, current)` and `dummyImmunityLabel(kind: DummyKind): string` (`'None' | 'Lightning' | 'Cold' | 'Fire' | 'Poison' | 'Physical'`).
  2. `tests/trainingPresets.test.ts`: Test clamping to `openTier`, round-trip save/load/corrupt JSON handling, and full immunity cycle wrap-around.
- **Worker Verify:** `npx tsc && npx vitest run tests/trainingPresets.test.ts`

#### Worker `w1-integrator` (Serial — runs after `w1-hud-merc` & `w1-training`)
- **Files Owned:**
  - `play/index.html`
  - `src/style.css`
  - `src/game/hud.ts`
  - `src/game/d2hud.ts`
  - `src/game/Game.ts`
  - `src/game/lang/ko.json`, `src/game/lang/zh.json`, `src/game/lang/zh-TW.json`, `src/game/lang/english-only.json`
- **Integration Checklist:**
  1. **Camp FRW (`Game.ts` `updateCamp` L2578-2664):** Replace `player.speed` inside `reach` and `slide(...)` with `campMoveSpeed(player.speed)`. Do NOT mutate `player.speed`.
  2. **Hardcore Run Indicator (`HOR-3928`):**
     - `hud.ts`: Add `hardcore?: boolean` to `HudState`. Toggle `document.body.classList.toggle('hardcore-run', !!s.hardcore && !s.camp)`.
     - `Game.ts` (`hud.update` ~L7477): Pass `hardcore: hardcore()`.
     - `play/index.html` + `d2hud.ts` + `hud.ts` + `style.css`: Add `#hc-tag` inside `#run-info` showing red `"HARDCORE"` during Hardcore runs (hidden in Softcore and in camp where `#act` already reads Hardcore), plus subtle crimson rim glow on `body.hardcore-run #life` (keeping `.poisoned` green intact).
  3. **Terror Clock Pace Markers:**
     - `play/index.html`: Add `<div id="clock-pace" class="hidden"><div class="pace-track"><div class="pace-fill"></div><span class="pace-tick" style="left:35%" data-label="+3"></span><span class="pace-tick" style="left:50%" data-label="+2"></span></div></div>` under `#clock`.
     - `hud.ts` & `d2hud.ts`: When `s.limit === TIER_TIME_LIMIT` (600s), show `#clock-pace`, update `.pace-fill` width to `${Math.min(100, (s.time / s.limit) * 100)}%`, and set pace class from `FAST_CLEARS` (`< 210` -> `pace-3` gold, `< 300` -> `pace-2` cyan/silver, `< 540` -> `pace-1` neutral, `>= 540` -> `pace-late` red).
     - `style.css`: Styled like D2's `#d2-stamina` / `#boss` bar — sharp `0px` corners, `1px solid #6e5a3a` bronze frame, dark `#0c0a08` track, muted D2 palette fills (`#c7a44a` gold, `#6989d0` blue, `#9e9585` stone, `#b82418` blood red), `1px` hairline ticks with D2 `font6` `+3` / `+2` labels, compact height (`~16px` total), never colliding with `#boss` in desktop or portrait mode.
  4. **Mercenary Panel Auras (`d2hud.ts` `mercStats` L1926-1974 & `hud.ts` `mercStats`):**
     - Display `view.auras` in D2's `NpcInv` style using `hud.canvas(..., 'font6' | 'font8', 'blue' | 'gold')` (and existing D2 aura skill icons where room allows) with D2 hover box detailing D2 level vs game level and source (`Hired` / `Gear`). Style `.merc-countdown` on `#merc` portrait using `hud.canvas(..., 'font8', 'white')` matching item stack digits.
  5. **Training Ground Presets & 1-Click Immunity Bar (`Game.ts` `showTrainerMenu` L9862-9939 + HUD):**
     - Add a **`Presets`** row in Larzuk's `showTrainerMenu` opening a compact sub-menu: apply 3 built-ins or 3 saved slots, save current setup to Slot 1–3, Back.
     - Add a compact `#training-bar` HUD box (sharp D2 bronze-framed dark box using `hud.textButton` / `hud.canvas`, visible only when `s.training` is true) with two buttons:
       - `Immunity: <Label>` -> calls `setDummies(training, training.count, cycleDummyKind(training.kind), training.undying)` + `resetMeter()` directly in 1 click!
       - `Reset DPS` -> calls `resetMeter()`.
  6. **i18n:** Add all new UI strings to `ko.json`, `zh.json`, `zh-TW.json` (and any non-player tokens to `english-only.json`).
- **Wave 1 Gate:** `npx tsc && npx tsc -p desktop && npx vitest run tests/mercAurasAndCamp.test.ts tests/trainingPresets.test.ts tests/koreanCoverage.test.ts tests/chineseCoverage.test.ts tests/traditionalCoverage.test.ts`

---

### WAVE 2 — Waypoint Tier Input/Pins + 1-Click Training, Akara Belt Refill, Evo/Catalyst Badges, Skill Wishlist + Re-Draft Auto-Pick

#### Worker `w2-waypoint` (Parallel)
- **Features:** #6 Direct Terror Tier Input validation & Pinned Favorite Tiers store.
- **Files Owned:**
  - `src/game/waypointPrefs.ts` *(new)*
  - `tests/waypointPrefs.test.ts` *(new)*
- **Files Read-Only:** `src/game/classes/index.ts` (or `ClassName` type).
- **Exact Contract & Implementation:**
  - Export `MAX_PINNED_TIERS = 4`, `STORAGE_KEY = 'd2s:pinnedTiers'`.
  - Export `loadPinnedTiers(cls: string): number[]` (sorted ascending, deduped, clamped to positive integers, max 4).
  - Export `visiblePinnedTiers(cls: string, maxCleared: number): number[]` (filters `<= maxCleared`).
  - Export `togglePinTier(cls: string, tier: number): { pinned: number[]; added: boolean; full: boolean }` (unpins if present; appends if `< 4`; returns `full: true` if already 4 pinned).
  - Export `parseDirectTier(raw: string, maxCleared: number): number | null` (parses integer strictly in `1..maxCleared`).
- **Worker Verify:** `npx tsc && npx vitest run tests/waypointPrefs.test.ts`

#### Worker `w2-belt` (Parallel)
- **Features:** #7 Akara Remembered Potion Mix, Missing Refill Diff & Auto-Refill Pref.
- **Files Owned:**
  - `src/game/beltPrefs.ts` *(new)*
  - `tests/beltPrefs.test.ts` *(new)*
- **Files Read-Only:** `src/game/akaraWares.ts`, `src/game/belt.ts`.
- **Exact Contract & Implementation:**
  - Export `loadBeltMix(cls: string): AkaraPotion[]`, `saveBeltMix(cls: string, mix: AkaraPotion[]): void` (key `'d2s:beltMix'`, capped at `MOST_BOUGHT = 16`, sanitized against `AKARA_POTIONS`).
  - Export `beltAutoRefill(): boolean`, `setBeltAutoRefill(on: boolean): void` (key `'d2s:beltAutoRefill'`).
  - Export `missingForRefill(current: readonly AkaraPotion[], target: readonly AkaraPotion[], rows: number, cls: ClassName): AkaraPotion[]`:
    - Counts how many of each `AkaraPotion` are in `current` vs `target` (ignoring `'mana'` unless `cls === 'sorceress'`).
    - Iteratively simulates appending missing potions while `beltFits(sim, kind, rows)` is true (respecting 1 potion kind per belt column and current belt `rows`), returning the exact ordered list of `AkaraPotion`s to buy.
  - Export `refillCost(missing: readonly AkaraPotion[]): number` (`missing.length * POTION_PRICE`).
- **Worker Verify:** `npx tsc && npx vitest run tests/beltPrefs.test.ts`

#### Worker `w2-wishlist` (Parallel)
- **Features:** #9 Skill Tree Wishlist store & Re-Draft Auto-Pick selector.
- **Files Owned:**
  - `src/game/wishlist.ts` *(new)*
  - `tests/wishlist.test.ts` *(new)*
- **Files Read-Only:** `src/game/upgrades.ts` (types only).
- **Exact Contract & Implementation:**
  - Export `loadWishlist(cls: string): Set<string>`, `toggleWish(cls: string, id: string): boolean`, `clearWishlist(cls: string): void` (key `'d2s:wishlist'`).
  - Export `redraftAutoPickOn(): boolean`, `setRedraftAutoPick(on: boolean): void` (key `'d2s:redraftAutoPick'`, default `false`).
  - Export `isChoiceWishlisted(view: Pick<ChoiceView, 'choice' | 'evolution'>, wish: ReadonlySet<string>): boolean`:
    - True if `choice.type === 'skill' | 'passive' | 'evolve' | 'respec'` and `wish.has(choice.id)`, OR if `view.evolution` targets a wishlisted evolution id (pass `evolutionInto?: string` or check `choice.id`).
  - Export `bestWishlistChoice(views: readonly ChoiceView[], wish: ReadonlySet<string>): number`:
    - Scans `views`; among wishlisted choices, ranks by priority: (1) `readyToEvolve` / `choice.type === 'evolve'`, (2) skill/respec, (3) passive. Returns best index, or `-1` if none in the hand are wishlisted.
- **Worker Verify:** `npx tsc && npx vitest run tests/wishlist.test.ts`

#### Worker `w2-evo` (Parallel)
- **Features:** #8 Evolution & Catalyst badge metadata on `ChoiceView`.
- **Files Owned:**
  - `src/game/upgrades.ts`
  - `tests/evoBadges.test.ts` *(new)*
- **Files Read-Only:** `src/game/skills.ts`, `src/game/cardLayout.ts`, `tests/cards.test.ts`.
- **Exact Contract & Implementation:**
  1. Extend `ChoiceView` (`src/game/upgrades.ts:395-429`) with:
     - `catalystForHeld?: string[]` — on passive cards, populated strictly from `heldBases(build, choice.id)` (mapping each held unevolved base skill to its display name, ignoring `catalysed()`'s unheld fallback!). Undefined when empty.
     - `readyToEvolve?: boolean` — true when `[evolution, ...(alsoEvolves ?? [])].some((e) => e?.ready)`.
     - `evolutionInto?: string` — evolution target skill ID when `evolution` is present (used by wishlist matching).
  2. Populate all three in `describeChoice` (`L1214-1306`) and `describeRedraft` (`L1993-2007`).
  3. **Do NOT alter `.lines` text** so `cardLayout.ts` and `tests/cards.test.ts` remain untouched.
  4. `tests/evoBadges.test.ts`: Test that (a) an unheld base skill does NOT set `catalystForHeld`, (b) a held base skill DOES set `catalystForHeld`, (c) reaching max level with catalyst held sets `readyToEvolve: true`, and (d) an already-evolved skill sets neither.
- **Worker Verify:** `npx tsc && npx vitest run tests/evoBadges.test.ts tests/cards.test.ts`

#### Worker `w2-integrator` (Serial — runs after all 4 `w2-*` workers)
- **Files Owned:**
  - `src/game/waypointPanel.ts`
  - `src/game/d2screens.ts`
  - `src/game/hud.ts`
  - `src/game/d2hud.ts`
  - `src/game/Game.ts`
  - `src/style.css`
  - `src/game/lang/ko.json`, `src/game/lang/zh.json`, `src/game/lang/zh-TW.json`, `src/game/lang/english-only.json`
- **Integration Checklist:**
  1. **Waypoint Panel (`waypointPanel.ts`, `hud.ts`, `Game.ts`, `style.css`):**
     - Pass `cls` and `hasTraining: boolean` into `WaypointView`.
     - **1-Click Training Ground:** Render a compact **`Training`** stone button in the main Waypoint panel footer whenever `hasTraining` is true (calls `actions.start({ kind: 'training' })`, no saved-run confirmation).
     - **Replay Panel Direct Tier Input:** In `drawReplay` footer (between `OLDER`/`NEWER` arrows and `CLOSE`), render a compact numeric `<input>` (`1..picker.max`) + `Go` button. Stop `keydown` propagation while focused (`Enter` triggers `start({ kind: 'replay', tier })` via `rowClick` confirmation flow; `Escape` blurs input first).
     - **Replay Panel Pinned Tiers:** Add a small clickable star toggle on each replay tier row (`togglePinTier(cls, tier)`) and render up to 4 pinned tier chips (`T100`, `T250`, etc.) in a compact top bar inside `drawReplay` for 1-click launch.
  2. **Akara Belt Refill & Auto-Refill (`d2screens.ts`, `Game.ts` `showAkaraTown` & `layCamp`):**
     - Record `saveBeltMix(cls, boughtOf(this.save, cls))` whenever the player manually buys a potion at Akara.
     - Add **`Refill Belt`** button + **`Auto-Refill: ON/OFF`** toggle to Akara's Potions footer (`D2Store` kind `'akara'`, page `'potions'`).
     - Clicking **Refill Belt** computes `missingForRefill(...)`, stops early if gold runs short, dispatches sequential `this.act({ kind: 'buyPotion', cls, potion })` calls (max 16 <= `ACTIONS_MOST = 64`), and plays `drop.potion` once.
     - In `Game.ts` `layCamp`: when returning from a run (not on initial boot if already full) with `beltAutoRefill()` ON and no pending online roll, run the same refill and show a brief notice (`"Akara refilled your belt ({0} gold)"`).
  3. **Evo/Catalyst & Wishlist Badges on Level-Up Cards (`d2hud.ts`, `hud.ts`, `style.css`):**
     - Render sharp D2-framed corner tags (`0px` radius, `1px solid #9c8353`, `#14100c` fill, D2 `font6` bitmap text — no emoji or rounded pills) on `.d2-choice` and `.choice` **outside `.lines`**:
       - `.badge-evolves` (`EVOLVES`, D2 `gold`) when `view.readyToEvolve`
       - `.badge-catalyst` (`CATALYST`, D2 `blue`, hover naming held bases) when `view.catalystForHeld?.length`
       - `.badge-wish` (crisp pixel gold star glyph + D2 gold inner border) when `isChoiceWishlisted(view, wish)`
  4. **Skill Tree Wishlist & Akara Re-Draft Auto-Pick (`d2hud.ts` `renderTree`, `Game.ts` `redraftKept` & `redraftHand`):**
     - In `renderTree` (when read-only, `!offered && !choice`): add a small crisp pixel-art `.wish-star` corner toggle (gold when starred, dim stone-grey when unstarred — matching D2's gold-corner mod indicator, no emoji) inside each `.tree-slot` with `e.stopPropagation()` (so plain slot clicks still open `modChooser` untouched!), plus `Shift+click` on any slot as a shortcut to toggle its star. Add a D2 `hud.textButton` **`Clear stars`** in the tree header when `wish.size > 0`.
     - In `Game.ts` `redraftKept` (offline, ~L3504) and `redraftHand` (online, ~L3651):
       - Compute `best = bestWishlistChoice(views, loadWishlist(cls))`.
       - Pass `auto: { on: redraftAutoPickOn(), best, toggle: (on) => { setRedraftAutoPick(on); ... }, delayMs: 350 }` into `showLevelUp` (extending `LevelUpActions.auto` in `hud.ts` with optional `delayMs?: number`, defaulting to `AUTO_PICK_MS = 1200`, and guarding `best >= 0` so auto-pick pauses automatically when no card in the hand is starred!).
       - Online guard: in `redraftHand`, never fire auto-pick while `this.online?.sync.rolling` is true; re-arm cleanly when the next server hand arrives.
  5. **i18n:** Add all new strings to `ko.json`, `zh.json`, `zh-TW.json` (and `english-only.json` if needed).
- **Wave 2 Gate:** `npx tsc && npx tsc -p desktop && npx vitest run tests/waypointPrefs.test.ts tests/beltPrefs.test.ts tests/wishlist.test.ts tests/evoBadges.test.ts tests/cards.test.ts tests/redraft.test.ts tests/koreanCoverage.test.ts tests/chineseCoverage.test.ts tests/traditionalCoverage.test.ts`

---

### WAVE 3 — Bulk Charsi Ranks, Auto-Sort / Auto-Pack Grids, Animated Step-by-Step Auto-Temper

#### Worker `w3-gridsort` (Parallel)
- **Features:** #11 Auto-Sort / Auto-Pack pure 2D packing engine.
- **Files Owned:**
  - `src/game/gridSort.ts` *(new)*
  - `tests/gridSort.test.ts` *(new)*
- **Files Read-Only:** `src/game/itemGrid.ts`, `src/game/items.ts`.
- **Exact Contract & Implementation:**
  1. Export `SortMode = 'sort' | 'compact'`.
  2. Export `RARITY_ORDER: Record<ItemRarity, number>` (`crafted: 0, unique: 1, runeword: 2, set: 3, rare: 4, magic: 5, normal: 6`).
  3. Export `sortGridPlan(items: readonly Item[], size: GridSize, mode: SortMode, isCharms?: boolean): Map<string, Cell> | null`:
     - Returns a fresh `Map<item.id, Cell>` of non-overlapping cells inside `size`, or `null` if items cannot all be packed (never mutates input!).
     - **`isCharms` (`8×4`):** Optimal D2 column packer — group into Grand (`1×3`), Large (`1×2`), Small (`1×1`), each sorted by rarity → skiller (`tree:*` mod) → name → `id`. Fill full 4-tall columns with `Grand (y=0) + Small (y=3)` first, then `Large (y=0) + Large (y=2)`, then remaining Grands/Larges/Smalls left-to-right via `firstFree`.
     - **`mode === 'sort'` (non-charms):** Sort by `RARITY_ORDER[rarity]` → item slot/category (`weapon`, `armor`, `helm`, `shield`, `belt`, `gloves`, `boots`, `ring`, `amulet`, `quiver`, `charm`, `jewel`, `other`) → area descending (`w * h`, then `h` descending) → `name` → `id`. Place left-to-right (`x = 0..cols-w`, `y = 0..rows-h`) using `firstFree`. **Fallback:** if any item fails to place in category order, retry with pure area-descending (`w * h`, `h`, `w`, `id`) order so any packable grid still succeeds!
     - **`mode === 'compact'`:** Pure area-descending packing (`w * h`, `h`, `w`, existing `x`, existing `y`, `id`) to eliminate dead 1×1 gaps.
  4. Export `applyGridSort(items: Item[], size: GridSize, mode: SortMode, isCharms?: boolean): boolean`:
     - Runs `sortGridPlan`; returns `false` if `null` or if every item's `{ x, y }` is identical to its current `item.at`. Otherwise writes each `item.at = plan.get(item.id)!` and returns `true`.
  5. `tests/gridSort.test.ts`: Test zero overlaps, zero lost items, `Item.id` preservation, Charms `8×4` optimal `Grand+Small` and `Large+Large` packing (e.g. 6 Grands + 6 Smalls + 4 Larges = 32/32 cells packed!), full `10×4` and `10×12` grids, fallback when category order fragments space, and idempotence (`second call returns false`).
- **Worker Verify:** `npx tsc && npx vitest run tests/gridSort.test.ts`

#### Worker `w3-autotemper` (Parallel)
- **Features:** #12 Animated Step-by-Step Auto-Temper decision engine & exact Markov cost estimator (uses existing `forge` action repeatedly — NO new server action; runs **once** to land `+1` on target, plus **Repeat Last**).
- **Files Owned:**
  - `src/game/autoTemper.ts` *(new)*
  - `tests/autoTemper.test.ts` *(new)*
- **Files Read-Only:** `src/leaderboard/forge.ts`, `src/game/forgeView.ts`, `src/game/forge.ts`.
- **Exact Contract & Implementation:**
  1. Export types:
     - `AutoTemperConfig = { targets: string[]; budget: number; autoUndo: boolean; autoClean: boolean; stopAtCap: boolean }` *(each run aims for **+1** temper landed on `targets` from the starting count `startGood`, i.e. `goalGood = startGood + 1`)*
     - `LastAutoTemper = { itemId: string; cfg: AutoTemperConfig; summary: string }`
     - `AutoTemperProgress = { running: boolean; tries: number; landed: number; misses: number; undos: number; cleans: number; spent: number; doneReason?: 'reached' | 'budget' | 'essences' | 'cap' | 'unreachable' | 'error' }`
     - `AutoTemperNext = { act: 'temper' | 'undo' | 'clean' } | { stop: NonNullable<AutoTemperProgress['doneReason']> }`
  2. Export `canRepeatAutoTemper(last: LastAutoTemper | null, itemId: string | null, lines: readonly TemperLine[], essences: number): boolean` and `repeatAutoTemperLabel(last: LastAutoTemper, lines: readonly TemperLine[]): string`:
     - Auto-Temper runs **once** per trigger (aims for `+1` on `targets`, ending automatically on `reached` / `budget` / `essences` / `cap` / `unreachable`) and stores the executed `LastAutoTemper` config.
     - `canRepeatAutoTemper` returns `true` when `last` exists, its `targets` all exist on the current anvil item's `lines`, the item is below cap (or `autoClean` is on), and `essences >= TEMPER_COST`.
  3. Export `nextAutoTemperStep(state: { lines: readonly TemperLine[]; cap: number; forge: ForgeState | undefined; forgeLast?: string; essences: number; budgetLeft: number; goalGood: number; justLandedOffTarget: boolean }, cfg: AutoTemperConfig): AutoTemperNext`:
     - Counts `good` (sum of tempers across `cfg.targets`) and `held` (total tempers on item).
     - Priority rules:
       1. If `good >= state.goalGood` -> `{ stop: 'reached' }`.
       2. If `state.justLandedOffTarget && cfg.autoUndo && state.forgeLast && !cfg.targets.includes(state.forgeLast)`:
          - If `state.budgetLeft >= UNDO_COST && state.essences >= UNDO_COST` -> `{ act: 'undo' }`.
       3. Remaining slots `slotsLeft = state.cap - held`:
          - If `slotsLeft <= 0`:
            - If `cfg.autoClean && held > 0 && state.budgetLeft >= CLEAN_COST && state.essences >= CLEAN_COST` -> `{ act: 'clean' }`.
            - Else -> `{ stop: 'cap' }`.
       4. If `cfg.stopAtCap && held >= state.cap` -> `{ stop: 'cap' }`.
       5. If `state.budgetLeft < TEMPER_COST` -> `{ stop: 'budget' }`.
       6. If `state.essences < TEMPER_COST` -> `{ stop: 'essences' }`.
       7. Otherwise -> `{ act: 'temper' }`.
  4. Export `estimateAutoTemper(lineCount: number, cap: number, currentHeld: number, targetCount: number, cfg: Pick<AutoTemperConfig, 'budget' | 'autoUndo' | 'autoClean'>): { expectedEssences: number | null; chanceWithinBudget: number }`:
     - Exact finite-state Markov DP over `held` (`0 <= held <= cap`, at most 11 states!) for landing **+1** temper on `targets`, using `temperChance(held)`, `pGood = targetCount / lineCount`, `TEMPER_COST = 1`, `UNDO_COST = 3`, `CLEAN_COST = 1`.
     - Computes exact expected essence cost to land `+1` on target (or `null` if capped with `autoClean: false`), plus DP probability of landing `+1` within `cfg.budget` essences (`<= 500` budget steps; fast `< 0.2ms`).
  5. `tests/autoTemper.test.ts`: Test `nextAutoTemperStep` across all branches (`+1` target reached, Auto-Undo on off-target hit, Auto-Clean when capped, Stop at cap, out of budget/essences), test `canRepeatAutoTemper` / `repeatAutoTemperLabel` (same item after hit/budget/Clean vs different item lacking target keys vs 0 essences), and verify `estimateAutoTemper` matches analytical formulas on trivial cases (`1` target out of `1` line at `held=0` -> `expectedEssences = 1`, `chanceWithinBudget = 1`) and Monte-Carlo sanity check.
- **Worker Verify:** `npx tsc && npx vitest run tests/autoTemper.test.ts`

#### Worker `w3-bulk-charsi` (Parallel)
- **Features:** #10 Bulk Charsi Rank Upgrades pure pricing & purchase helpers.
- **Files Owned:**
  - `src/game/meta.ts`
  - `tests/bulkCharsi.test.ts` *(new)*
- **Files Read-Only:** `src/game/saveActions.ts`.
- **Exact Contract & Implementation:**
  1. In `src/game/meta.ts` (near `buyRank` L541-549):
     - Export `MAX_BULK_RANKS = 999`.
     - Export `ranksCost(save: Save, id: PowerUpId, count: number): { count: number; cost: number }` — simulates buying up to `count` ranks (`1..MAX_BULK_RANKS`) without mutating `save`, stopping at `nextRankCost === null` (maxRank / 999 / HC resurrect).
     - Export `maxAffordableRanks(save: Save, id: PowerUpId): { count: number; cost: number }` — computes how many ranks `save.gold` can buy right now (capped at `MAX_BULK_RANKS`).
     - Export `buyRanks(save: Save, id: PowerUpId, count: number): { bought: number; spent: number }`:
       - Validates `Number.isInteger(count) && count >= 1 && count <= MAX_BULK_RANKS`.
       - Buys up to `count` affordable ranks via `buyRank(save, id)` loop; if `bought === 0`, `save` is completely untouched.
  2. `tests/bulkCharsi.test.ts`: Test normal ranks, crossing from `maxRank` into endless ranks, `MAX_EXTRA_RANKS = 999` cap, exact gold boundary, HC `resurrect` refusal, and `ranksCost` === `buyRanks.spent`.
- **Worker Verify:** `npx tsc && npx vitest run tests/bulkCharsi.test.ts`

#### Worker `w3-integrator` (Serial — runs after `w3-gridsort`, `w3-autotemper`, `w3-bulk-charsi`)
- **Files Owned:**
  - `src/game/saveActions.ts`
  - `src/game/online/actionCheck.ts`
  - `src/game/commands.ts`
  - `src/game/character.ts`
  - `src/game/d2hud.ts`
  - `src/game/d2screens.ts`
  - `src/game/forgeView.ts`
  - `src/game/Game.ts`
  - `src/style.css`
  - `src/game/lang/ko.json`, `src/game/lang/zh.json`, `src/game/lang/zh-TW.json`, `src/game/lang/english-only.json`
- **Integration Checklist:**
  1. **`buyRank` Bulk Count (`saveActions.ts`, `actionCheck.ts`, `d2screens.ts`, `Game.ts`):**
     - `ActionBody`: `{ kind: 'buyRank'; id: PowerUpId; count?: number }`.
     - `READERS.buyRank`: allow optional integer `count` in `1..999` (omit if `undefined` or `1` for backwards compatibility).
     - `STEPS.buyRank`: if `count > 1`, call `buyRanks(save, id, count)`; refuse `'gold'` if `bought === 0`, return `done({ bought, spent })`.
     - `d2screens.ts` (`D2Store.ware` L607-681): On upgrades/ranks page, support:
       - Click: `1`
       - `Ctrl+click` (and macOS `contextmenu` with `e.ctrlKey`, matching `character.ts` `statPlus`): `5`
       - `Shift+click`: `10`
       - `Ctrl+Shift+click`: `maxAffordableRanks(save, id).count`
       - Hover lines show exact costs for `+5`, `+10`, and `Max (N)`.
     - `Game.ts` (`showTown` L10931-10939): pass `count`, run single `this.act({ kind: 'buyRank', id, count })`, and apply single `applyBoughtRank(save, id, before, ...)` delta!
  2. **`sortGrid` SaveAction & UI (`saveActions.ts`, `actionCheck.ts`, `commands.ts`, `character.ts`, `d2hud.ts`, `Game.ts`):**
     - `ActionBody`: `{ kind: 'sortGrid'; cls: ClassName; grid: GridKind; mode: SortMode }`.
     - `READERS.sortGrid`: validate `cls`, `grid` (`'inventory' | 'charms' | StashTab`), `mode` (`'sort' | 'compact'`).
     - `STEPS.sortGrid`: refuse `'busy'` if `save.hand` is occupied; run `applyGridSort(gridItems(save, cls, grid), gridSize(grid), mode, grid === 'charms')`; refuse `'nothing'` if unchanged, else `done()`.
     - `commands.ts`: register `'sortGrid'` in `SCREEN_CALLS` so mid-run sorting (inventory / charms / act-smith stash) logs and replays deterministically!
     - UI buttons: Add compact **Sort** button (Shift-click for **Compact**) on Inventory footer, Stash tab bar (beside `Collect`, hidden on `uniques`), and Charms window header (**Arrange**).
  3. **Animated Step-by-Step Auto-Temper UI (`d2screens.ts` `renderForge`, `Game.ts` `forgeActions` / `forgeByAction`, `style.css`):**
     - Add **`Auto-Temper`** toggle stone button beside the Forge service buttons (disabled when no temperable item is on the anvil), plus a compact **`Repeat Last`** stone button (enabled whenever `canRepeatAutoTemper(...)` is true and Auto-Temper is not currently running).
     - When toggled open, render a D2-styled `.auto-temper-panel` (dark `#0c0a08` stone box, sharp `0px` corners, `1px`/`2px` bronze bevel border matching `QUEST_BOX`, all labels rendered in D2 `font8`/`font16` bitmap text, all buttons built with `hud.textButton` / `hud.pageButton`) beside/over the Forge area:
       - Selectable temper lines from `anvilView.lines` (`lit` lines with checkboxes; clicking a line toggles it as target)
       - Max budget (`-` / `+` / `50` / `Max`)
       - Toggles: `Auto-Undo (3)`, `Auto-Clean (1)`, `Stop at cap`
       - Live estimate from `estimateAutoTemper(...)`: `"Est. ~{0} essences for +1 ({1}% within budget)"`
       - **`Auto-Temper`** button (no Stop button — runs **once** to land `+1` on target, saves `lastAutoTemper`, and finishes automatically; disabled while running)
       - **`Repeat Last`** button (shown both inside the panel and beside the Forge buttons once a run has completed; hover displays `repeatAutoTemperLabel(...)`, e.g. `"Repeat: +1 to +All Skills · budget 25 · Auto-Undo"`; 1 click immediately runs another `+1` using that exact saved config!)
       - Live progress & completion banner: `"6 tries · 2 undos · 12 essences spent — Target hit!"`
     - **Animated Runner Loop (`Game.ts`):**
       - Drives `nextAutoTemperStep(...)` using the **existing** `forgeByAction(act)` pipeline (so offline AND online work identically with zero new server action!).
       - Runs **once** per click of **Auto-Temper** or **Repeat Last** until `good >= startGood + 1` (or budget/essences/cap is reached), then stops automatically.
       - Offline pace: `140ms` timer between steps (smooth animation).
       - Online pace: triggers next step cleanly inside the completion callback once `this.forgeWaiting` clears (never double-fires while waiting on server seed!).
       - Internally cleans up timer if the player changes the anvil item or closes Charsi's Forge window. (Remembered `lastAutoTemper` persists across Forge interactions so clicking **Repeat Last** immediately repeats the last Auto-Temper action in 1 click.)
  4. **i18n:** Add all new strings to `ko.json`, `zh.json`, `zh-TW.json` (and `english-only.json` if needed).
- **Wave 3 Gate:** `npx tsc && npx tsc -p desktop && npx vitest run tests/gridSort.test.ts tests/autoTemper.test.ts tests/bulkCharsi.test.ts tests/saveActions.test.ts tests/stashNeverLoses.test.ts tests/koreanCoverage.test.ts tests/chineseCoverage.test.ts tests/traditionalCoverage.test.ts`

---

### WAVE 4 — Loot Filter v2 (Affix Rules, Roll Perfection, Profiles, Import/Export) + Cross-Repo Sync

#### Worker `w4-filter-core` (Parallel)
- **Features:** #13 Extended `LootFilter` rules + `localStorage` Profiles & `D2SF1:` Import/Export.
- **Files Owned:**
  - `src/game/lootFilter.ts`
  - `src/game/lootProfiles.ts` *(new)*
  - `tests/lootFilterV2.test.ts` *(new)*
- **Files Read-Only:** `src/game/items.ts` *(types only!)*, `src/game/online/actionCheck.ts`.
- **Exact Contract & Implementation:**
  1. **Keep `src/game/lootFilter.ts` free of runtime imports from `items.ts`/`itemStats.ts`!**
  2. Extend `LootFilter` with 3 optional fields:
     - `affixRules?: AffixRuleId[]` (bounded, max 8 curated IDs):
       - `'skills2'` — any `allSkills >= 2`, `class:* >= 2`, or `tree:* >= 2` in `item.mods`
       - `'fcr20'` — `fcr >= 20`
       - `'frw30'` — `frw >= 30`
       - `'allRes10'` — all 4 elemental resists (`fireResist`, `coldResist`, `lightningResist`, `poisonResist`) `>= 10`
       - `'skiller'` — charm (`item.type === 'charm'`) with any `tree:* >= 1`
       - `'casterJewel'` — jewel (`item.type === 'jewel'`) with elemental/magic skill damage or `-enemyRes`
       - `'iasEdJewel'` — jewel with `attackSpeed >= 15` or `enhancedDamage >= 30`
       - `'mf30'` — `magicFind >= 30`
     - `rollMin?: RollMinOption` — strictly whitelisted `75 | 80 | 85 | 90 | 95 | 100` (omitted when off / `0`).
     - `ethUpgrade?: true` — when `true`, always keep an ethereal twin when the kept copy in Uniques tab is non-ethereal.
  3. Update `lootAction(filter, item, own, kept, better, ethereal, rollPct?: number | null, ethUpgradeMatch?: boolean)`:
     - When `filter.affixRules?.length` and item is magic/rare/charm/jewel and `matchesAffixRules(filter.affixRules, item)`: promote to `'keep'` (matching `chasesJewels` precedence, never hiding/selling!).
     - When `kept && rule === 'better'`: also keep if `(filter.rollMin && rollPct != null && rollPct >= filter.rollMin)` OR `(filter.ethUpgrade && ethUpgradeMatch)`.
  4. **CRITICAL Validation Updates in `lootFilter.ts`:**
     - `readLootFilter(raw)`: strictly sanitize `affixRules` (deduped whitelist), `rollMin` (whitelisted number), `ethUpgrade` (`true` only).
     - `oddLootValues(raw)`: explicitly whitelist `'affixRules'`, `'rollMin'`, and `'ethUpgrade'` (validating their shapes so bogus values still flag, valid ones NEVER flag `'modified client'`!).
     - `setAway(filter)`: return `true` when any of `affixRules?.length`, `rollMin`, or `ethUpgrade` is set (so `saveActions.ts` never deletes `save.lootFilter`!).
     - `lootCommand` / `lootCommanded`: preserve all 3 new fields inside `lootRules` / `lootFilter` delta commands cleanly within the batch command size limit.
  5. `src/game/lootProfiles.ts`:
     - Built-in profiles: `Leveling`, `Terror Farm`, `Siege` + up to 4 user-saved slots in `localStorage` (`d2s:lootProfiles`).
     - `encodeFilter(filter: LootFilter): string` -> `'D2SF1:' + base64url(JSON.stringify(clean))`
     - `decodeFilter(code: string): { ok: true; filter: LootFilter } | { ok: false; error: string }` (validates prefix, max length 4096, JSON parse, `readLootFilter`, rejects `oddLootValues`).
  6. `tests/lootFilterV2.test.ts`: Test every `AffixRuleId`, `rollMin` threshold, `ethUpgrade`, `oddLootValues` zero false positives on valid filters and positive detection on tampered values, `lootCommand` / `lootCommanded` round-trip, and `D2SF1:` encode/decode error handling.
- **Worker Verify:** `npx tsc && npx vitest run tests/lootFilterV2.test.ts tests/lootFilter*.test.ts`

#### Worker `w4-roll-quality` (Parallel)
- **Features:** #13 Deterministic `rollPerfection` & `isEthUpgrade` helpers for Uniques/Sets/Runewords.
- **Files Owned:**
  - `src/game/uniquesTab.ts`
  - `tests/rollPerfection.test.ts` *(new)*
- **Files Read-Only:** `src/game/itemStats.ts`, `src/game/items.ts`.
- **Exact Contract & Implementation:**
  1. Export `rollPerfection(item: Item): number | null`:
     - Uses existing `itemRanges(...)` / `propRanges(...)` (`src/game/itemStats.ts`) to inspect every variable-range stat on a unique, set item, or runeword.
     - For each stat with `min < max`, computes clamped ratio `(value - min) / (max - min)` (handling negative-is-better stats cleanly if `min > max` or standard direction).
     - Returns `Math.round(avg * 100)` (`0..100`), or `null` if the item has no variable-range stats.
     - 100% deterministic (reads only `item` + static item tables).
  2. Export `isEthUpgrade(save: Save, item: Item): boolean`:
     - True when `item.ethereal` is true and the kept copy in `save.uniques` for that item's collection key exists and is **not** ethereal.
  3. `tests/rollPerfection.test.ts`: Test min-roll (`0`), mid-roll (`50`), max-roll (`100`), fixed-stat item (`null`), and `isEthUpgrade` (plain kept + eth drop -> `true`; eth kept + eth drop -> `false`).
- **Worker Verify:** `npx tsc && npx vitest run tests/rollPerfection.test.ts`

#### Worker `w4-integrator` (Serial — runs after `w4-filter-core` & `w4-roll-quality`)
- **Files Owned:**
  - `src/game/frontend/lootFilterScreen.ts`
  - `src/game/Game.ts`
  - `src/game/lang/ko.json`, `src/game/lang/zh.json`, `src/game/lang/zh-TW.json`, `src/game/lang/english-only.json`
  - `docs/reference/code-map.md`, `docs/reference/items.md`, `docs/reference/camp.md`, `docs/reference/menus-and-controls.md`, `docs/reference/save-actions.md`
  - `public/changelog.json` *(bump top entry build to `20261230.2` with QoL lines, matching `check-repo-sync.ts` requirement)*
- **Integration Checklist:**
  1. `Game.ts` (`loot(item)` L11276-11286): compute `rollPerfection(item)` and `isEthUpgrade(this.save, item)` only when `filter.rollMin` or `filter.ethUpgrade` is enabled (zero extra perf overhead when off!) and pass them to `lootAction(...)`.
  2. `src/game/frontend/lootFilterScreen.ts`:
     - Change `page` from `1 | 2` to `'main' | 'kinds' | 'affixes' | 'profiles'`.
     - Add **`AFFIX & ROLL RULES`** row on `'main'` -> opens `'affixes'` page with all 8 `AffixRuleId` toggles (`ON`/`OFF`), `ROLL QUALITY` (`OFF / 75% / 80% / 85% / 90% / 95% / 100%`), `ETHEREAL UPGRADE` (`ON`/`OFF`), and `PREVIOUS MENU`.
     - Add **`PROFILES & SHARE`** row on `'main'` -> opens `'profiles'` page with built-in presets (`Leveling`, `Terror Farm`, `Siege`), 4 user profile slots (load / save current), **`COPY FILTER CODE`** (clipboard + confirmation), **`IMPORT FILTER CODE`** (lightweight D2-styled DOM prompt overlay matching `saveTransfer.ts`), and `PREVIOUS MENU`.
  3. **i18n:** Add all new Loot Filter v2 & changelog strings to `ko.json`, `zh.json`, `zh-TW.json`, `english-only.json`.
  4. **Docs & Code Map:** Add all 7 new files (`trainingPresets.ts`, `waypointPrefs.ts`, `beltPrefs.ts`, `wishlist.ts`, `gridSort.ts`, `autoTemper.ts`, `lootProfiles.ts`) to `docs/reference/code-map.md` and update the 4 living reference docs.
  5. **Changelog Build ID:** Update `public/changelog.json` top entry to `"build": "20261230.2"` (purely numeric `YYYYMMDD.N`) so `check-repo-sync.ts` passes after `w4-replay-sync`.
- **Wave 4 Client Gate:** `npx tsc && npx tsc -p desktop && npx vitest run`

#### Worker `w4-replay-sync` (Serial — runs ONLY after `w4-integrator` passes full `d2-survivors-web` test suite)
- **Repos Touched:** `/Users/smurf/games/d2-replay`, `/Users/smurf/games/d2-private-server`, `/Users/smurf/games/d2-survivors-web/replay.lock.json`
- **Exact Steps:**
  1. Mirror the modified/new shared sim files from `/Users/smurf/games/d2-survivors-web/src/game/` into `/Users/smurf/games/d2-replay/src/sim/`:
     - `meta.ts`
     - `gridSort.ts` *(new)*
     - `lootFilter.ts`
     - `uniquesTab.ts`
     - `commands.ts`
     - `saveActions.ts`
     - `online/actionCheck.ts`
     *(Check import paths in `d2-replay/src/sim/` match its existing relative conventions!)*
  2. In `/Users/smurf/games/d2-replay`:
     - Run `npm run typecheck && npm run test && bun run build:runtimes`
     - Commit the mirrored changes locally in `d2-replay` (`git add ... && git commit -m "feat(sim): mirror QoL SaveActions (bulk buyRank, sortGrid) and LootFilter v2"` — **NO git push**, required because `check-repo-sync.ts` checks `replayCommit` matches `d2-replay HEAD`!).
  3. In `/Users/smurf/games/d2-private-server`:
     - Run `D2S_BUILD=20261230.2 bun run bin/sync-replay-lock.ts` (updates `replay.lock.json` in both `d2-private-server` and `d2-survivors-web` and runs `check-repo-sync.ts` automatically).
     - Run `bun test` and `bun run bin/check-repo-sync.ts`.
- **Wave 4 Parity Gate:** `d2-replay` tests pass, `d2-private-server` `bun test` passes, `check-repo-sync.ts` prints `X/X checks clean`.

---

### WAVE 5 — Dedicated Final Review & Audit Wave

Launch **3 parallel read-only reviewers** after Wave 4 passes all tests:

1. **Reviewer `rev-correctness` (Logic, Edge Cases & Determinism):**
   - Inspects `git diff` across `d2-survivors-web` and `d2-replay`.
   - Verifies:
     - `updateCamp` never mutates `player.speed`; Hardcore mode never leaks into Softcore.
     - `saveActions.ts`: `buyRank` bulk & `sortGrid` validate before mutating, never lose items or alter `Item.id`, refuse when hand is busy (`sortGrid`).
     - `autoTemper.ts` + `Game.ts` runner: runs **once** per click to land `+1` on target (no Stop button; disabled while running), persists `lastAutoTemper` for 1-click **Repeat Last** (disabled if target lines don't exist on current anvil item or essences < 1), never double-sends while `forgeWaiting`, cleans up if item changes or Forge window closes, respects `UNDO_COST = 3` and `CLEAN_COST = 1`.
     - `wishlist.ts` + `Game.ts` re-draft auto-pick: never fires while `online.sync.rolling`, pauses when no offered card is starred, never skips evolutions unexpectedly.
     - `beltPrefs.ts`: respects 1 potion kind per belt column and Sorceress-only mana potions.
     - `upgrades.ts`: `catalystForHeld` strictly uses `heldBases` (never unheld `catalysed` fallback).
     - Returns structured findings tagged `[P0]`, `[P1]`, `[P2]` with exact file:line references.

2. **Reviewer `rev-ux-i18n` (UI Layout, D2 Aesthetic Fidelity, Controls, i18n & Docs):**
   - Verifies:
     - **D2 1.14 Aesthetic Compliance (strict):** Zero modern web pills (`border-radius > 2px`), zero Unicode emoji (`⭐`/`🔥`), zero system sans-serif fonts inside D2UI, all new buttons use `hud.textButton`/`hud.pageButton`, all labels/badges use D2 bitmap fonts (`hud.canvas`/`hud.print`) and D2's dark bronze-bevel stone palette.
     - Level-up badges sit outside `.lines` and `tests/cards.test.ts` passes with margin.
     - `#clock-pace` does not overlap `#boss` on desktop or portrait layouts.
     - Waypoint direct tier `<input>` stops keydown propagation (`Space`/`Esc`/hotkeys) cleanly.
     - Skill Tree `.wish-star` does not hijack `modChooser` clicks, and Bulk Charsi handles macOS `Ctrl+click` (`contextmenu`).
     - All new strings exist in `ko.json`, `zh.json`, `zh-TW.json` with natural D2R terminology and matching `{0}` placeholders.
     - `docs/reference/code-map.md` and living docs match every new file/symbol.

3. **Reviewer `rev-parity-security` (Online Validation, Replay Parity & Repo Hygiene):**
   - Verifies:
     - `actionCheck.ts` bounds every new input (`count: 1..999`, `grid`, `mode`, `affixRules`, `rollMin`, `ethUpgrade`).
     - `oddLootValues` accepts all valid LootFilter v2 shapes and rejects unknown/malformed keys.
     - `lootFilter.ts` has zero runtime imports from `items.ts` / `itemStats.ts`.
     - `d2-replay/src/sim/` matches `d2-survivors-web/src/game/` on all shared files, `replay.lock.json` matches in client & server, `check-repo-sync.ts` is 100% clean, and zero Blizzard game files or secrets were introduced.

4. **Coordinator Fix Pass & Final Verification Gate:**
   - Apply all valid `[P0]` and `[P1]` fixes (plus quick `[P2]` polish).
   - If any shared sim/action file changed during review fixes, re-mirror to `../d2-replay`, amend/commit locally in `../d2-replay`, and re-run `D2S_BUILD=20261230.2 bun run bin/sync-replay-lock.ts`.
   - Run the **Final Full Gate**:
     - In `/Users/smurf/games/d2-survivors-web`: `npx tsc && npx tsc -p desktop && npx vitest run`
     - In `/Users/smurf/games/d2-replay`: `npm run typecheck && npm run test`
     - In `/Users/smurf/games/d2-private-server`: `bun test && bun run bin/check-repo-sync.ts`
   - Report final summary: all 13 features status, review findings resolved, test/check results, and git status across all 3 repos.

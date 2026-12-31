# Loot filter UX clarity — design

## Intent

The LOOT FILTER is hard to approach: the main screen is one flat list of 18 rows, the priority order that decides conflicts is only implied by a sentence shown after selecting a row, and two different preset systems compete (`PRESET` on the main page and `PROFILES & SHARE` on its own page). A player opening it cannot tell at a glance what the filter does right now or which rule wins when two lines name the same drop.

The goal is not new filtering behavior. It is to make the existing behavior legible: show the current profile's effect and the priority order up front, group rows by what they are for, put the profile choices in one place, and give the priority rules a page of their own.

## Goals

- Main page shows, without selecting anything: the current profile's name and hint, and the conflict priority in plain words:
  `KEEP wins over every other line. Otherwise the strictest wins: HIDDEN > HIDE AND SELL > SELL > PICK UP`.
- Main page rows are grouped under short section headings: `WHAT HAPPENS TO DROPS`, `UNIQUES & RUNEWORDS`, `RULES THAT OVERRIDE`, with `PROFILE & SHARE` and `HOW IT DECIDES` above them and `PREVIOUS MENU` below.
- `HOW IT DECIDES` opens a read-only page laying out the decision order in selectable steps; selecting a step shows its full sentence below, in the panel's existing hint area.
- One profile picker (`PROFILES & SHARE`) contains both the simple ready-made presets (`OFF`, `HIDE MAGIC`, `SELL MAGIC`, `SELL MAGIC AND RARE`, `MY CLASS ONLY`, `RARES FOR MY CLASS`) and the three built-ins (`Leveling`, `Terror Farm`, `Siege`), plus the four saved slots and share code rows.
- The main page's `PROFILE & SHARE` row shows the active profile name (`CUSTOM` when none matches) and its hint.
- Keep the D2 1.14 panel look: `font16` rows, existing action colours, canvas drawing, keyboard/controller/touch navigation, no new overlay except the existing import box.
- All new player-facing text is translated in `ko.json`, `zh.json`, `zh-TW.json`.

## Non-goals

- No new filter rules, actions, defaults, save fields, or filter-code changes.
- No change to `src/game/lootFilter.ts` behavior or bytes: it is mirrored byte-for-byte to `d2-replay/src/sim/lootFilter.ts` and held by `check-repo-sync`.
- No guided wizard or item-simulator preview.
- No changes to the Uniques-tab cards, saved slots storage, or D2SF1 codes.
- No rename of existing rule/action words (`IN MY COLLECTION`, `BETTER ONLY`, `HIDDEN`, etc.).

## Approaches

1. **Clarify the current screen (chosen).** Add the always-visible summary and priority line, group the existing rows under headings, add the `HOW IT DECIDES` page, and merge the two preset systems into one `PROFILES & SHARE` picker. Medium UI rework; keeps every existing rule and the D2 look; teaches priority where the player already is.
2. **Guided builder.** A first-run three-question screen generates a filter; advanced controls move behind a Customize button. Easiest for a brand-new player, but new state/routing and hides the existing rules players already use.
3. **Rule tester only.** Keep the flat list and add a "test an item" preview showing the winning line and why. Smallest change, but does not fix the flat list, the summary gap, or the two profile systems.

The chosen approach gives the biggest understanding win per line of code and leaves the filtering logic untouched.

## Design

### Main page

- Title remains `LOOT FILTER`.
- Below the title, an always-drawn summary block (not selectable):
  - Active profile name and hint, e.g. `TERROR FARM` and `Hides magic and sells rares except chased rolls, keeps only the best twins`, or `CUSTOM` and `You set each line below`.
  - Priority line in `font8` grey: `KEEP wins over every other line. Otherwise the strictest wins: HIDDEN > HIDE AND SELL > SELL > PICK UP`.
- Selectable rows in order:
  - `PROFILE & SHARE` — value: active profile name or `CUSTOM`; opens the picker page.
  - `HOW IT DECIDES` — opens the priority page.
  - Section `WHAT HAPPENS TO DROPS`: `MAGIC ITEMS`, `RARE ITEMS`, `NOT FOR MY CLASS`, `CHARMS`, `JEWELS`, `BY KIND`, `HORADRIC CODEX`.
  - Section `UNIQUES & RUNEWORDS`: `IN MY COLLECTION`, `ETHEREAL UNIQUES`, `RUNEWORDS`, `ETHEREAL RUNEWORDS`, `PER ITEM`.
  - Section `RULES THAT OVERRIDE`: `CHASED JEWELS`, `AFFIX & ROLL RULES`.
  - `PREVIOUS MENU`.
- Section headings are display-only: not pointer targets, skipped by keyboard/controller movement, and drawn in D2's gold/tan small style above their rows.
- The existing chosen-row action words and live sentence remain exactly as they are; the never-touched footnote stays under the sentence.

### HOW IT DECIDES page

A page of selectable priority steps; selecting a step shows its full explanation in the existing sentence area. Rows:

1. `1 ALWAYS PICKED UP` — new uniques and sets, Annihilus, Hellfire Torch, Gheed's Fortune, quest items, essences, and the hero's own drops.
2. `2 FORCE PICKUP` — affix rules, chased jewels, ethereal-only twins, and Uniques-tab cards set to KEEP.
3. `3 FORCE SALE` — Uniques-tab cards set to SELL.
4. `4 UNIQUES & RUNEWORDS` — `IN MY COLLECTION` decides uniques and sets alone; `RUNEWORDS` decides runewords alone.
5. `5 EVERYTHING ELSE` — `KEEP` wins over every other line; otherwise the strictest wins: `HIDDEN` > `HIDE AND SELL` > `SELL` > `PICK UP`.
6. `PREVIOUS MENU` — returns to the main page.

### PROFILES & SHARE picker

- The main-page `PRESET` stepper is removed; its six filters become ready-made profile rows alongside the three built-ins in one list:
  `OFF`, `HIDE MAGIC`, `SELL MAGIC`, `SELL MAGIC AND RARE`, `MY CLASS ONLY`, `RARES FOR MY CLASS`, `Leveling`, `Terror Farm`, `Siege`.
- Each ready-made row shows `ACTIVE` when it matches the current filter, else `LOAD`. Its hint is shown when selected.
- Loading a ready-made profile from `CUSTOM` keeps the existing two-press guard (`PRESET_ASK`: first press asks in red, second replaces all lines). From a known profile one press loads. Moving selection away clears the ask.
- Below a `YOUR PROFILES` heading: the four saved slots, behaving as today (`LOAD`/`SAVE`, `EMPTY` when unset).
- Below a `SHARE` heading: `COPY FILTER CODE`, `IMPORT FILTER CODE` (unchanged behavior).
- `PREVIOUS MENU` back to the main page.
- Opening the picker selects the active profile row if the current filter matches one; otherwise the first ready-made row.
- New pure helpers in `src/game/lootProfiles.ts` combine the two profile lists and report the active profile name/hint and matching row. They compare rules the way `lootFilter.ts`'s private `sameFilter` does (lines, eth-only, chased jewels, affix rules, roll minimum, ethereal upgrade; ignoring `keepAll`/`sellAll` and matching how `loadProfileFilter` preserves them). `lootFilter.ts` is not edited.

### Layout and input

- Summary block and section headings count toward the vertical span so the existing `lineStep` shrink keeps the panel inside the view on desktop, landscape and upright phone widths.
- Pointer targets exist only for selectable rows; headings and the summary are not clickable.
- Keyboard/controller up/down skip headings and summary; left/right still cycles only rows with settings, never profile loads, copy/import, or back.
- Touch tap behavior stays: a row with action words is chosen on first tap and its word takes a second; rows without choices act on first tap.

## Constraints

- Do not edit `src/game/lootFilter.ts` (byte parity with `d2-replay` is enforced cross-repo).
- No new source files; new pure helpers go in `src/game/lootProfiles.ts`, UI in `src/game/frontend/lootFilterScreen.ts`.
- New English strings need Korean (`ko.json`), Simplified Chinese (`zh.json`) and Traditional Chinese (`zh-TW.json`) entries; coverage tests must pass.
- Update `tests/lootFilterLayout.test.ts`, `tests/lootFilter.test.ts`, `tests/lootFilterV2.test.ts`, and add helper tests in `tests/lootFilterV2.test.ts` or a focused profile test; keep the existing import-overlay and arrow-key protections.
- Living docs move with the code: `docs/reference/menus-and-controls.md` (the loot filter panel), `docs/reference/code-map.md` (`lootProfiles.ts`, `lootFilterScreen.ts`), and `docs/reference/items.md` if affected; run `npm run docs:affected`.
- Verification: `npx tsc`, `npx tsc -p desktop`, targeted vitest (loot filter, layout, i18n coverage, docs, game text), then the full suite per `AGENTS.md` before commit.

## Left to the builder

- Exact wording and translations for the new headings/priority lines; keep them short enough to fit the panel on a 390 px upright phone.
- Measure the summary + headings height on narrow views and adjust spacing (`GAP`, header height, `STEP`) so no row or hint clips; add a layout assertion for the narrow view.
- Keep the `PROFILES & SHARE` page within the existing vertical span math (9 ready rows + 4 slots + copy/import/back + headings) without clipping; if needed, split ready profiles and saved slots or shrink the header style, but keep all ready profiles on the picker page.
- Update docs and tests that assert the old main-page row order or `PRESET` row behavior.

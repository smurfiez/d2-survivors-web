# Unlimited forging in D2 Survivors — an open balance question

*Self-contained brief written 29 Dec 2026 for an outside reviewer (human or AI) with no prior knowledge of the project or this conversation. Everything you need is in this file.*

## What I want from you

I want to **remove the hard cap on item tempering** (currently at most 10 tempers per item, 20 after a successful Hellforge) so players can keep forging indefinitely. My current idea is: **leave the Hellforge exactly as it works today, but make every Temper and Undo after the normal cap cost more essences.** I want your honest read on whether that balances, what breaks, and what you'd change instead.

If you're short on time, read **§2 (current rules)**, **§4 (my proposal + numbers)** and **§7 (questions)**. Sections 1–3 give the context and why the cap can't simply be deleted.

---

## 1. The game and the Forge

**D2 Survivors** is a browser game in the Diablo II universe: a survivor-like/roguelite where a hero clears waves across acts and an endgame ladder of increasingly hard "Terror tiers". Gear drops from runs; between runs the hero (and a mercenary who wears 4 gear slots; the hero has 10) shops in a camp. Items have D2-style rarities (normal, magic, rare, set, unique, runeword, crafted) and a list of stats ("lines"), e.g. "+2 to All Skills", "+30% Enhanced Damage", "+20 to Strength", "+40% All Resistances", "Cannot Be Frozen".

An item's power is fixed per item — it does not scale with the difficulty tier reached; enemies scale up, the hero's kit doesn't. The endgame is pushing deeper tiers and improving gear.

**Charsi's Forge** is a page in the camp's smith shop where the player improves gear with one currency, the **Burning Essence of Terror**. It has five services (Temper, Undo, Clean, the Hellforge, Upgrade), detailed in §2. The Forge is online-only and the game server rolls every attempt, so outcomes can't be save-scummed or edited on the device. The leaderboard verifies runs against the server's item records.

### Terms used below

- **Essence** — Burning Essence of Terror, the only Forge currency. Drops only in Terror tiers (endgame tiers): every tier boss drops 1, a second at the drop rate of another rare material (12% base, up to 42% with Magic Find), plus a rare world drop (~1 in 12 tier clears). Rough rate: **~1.2 essences per tier clear**.
- **Magic Find (MF)** — a stat that raises drop chances.
- **Tempering** — raising one of an item's stats. The Forge picks one eligible line at random and raises it (details in §2).
- **Line** — one stat on the item. **Temperable line** — a stat a temper is allowed to raise (amounts and skill levels; never yes/no flags, sockets, base damage/defense, set bonuses, jewels, etc.).
- **Temper count (`n`)** — total tempers an item currently holds across all its lines.
- **Cap** — the current rule: each temperable line counts for 2 tempers toward an item cap of 10 (details §2.3). Past the cap, Temper is refused; only the Hellforge can push past it, to 2× cap.
- **Hellforge** — a gamble available at the cap: 30% "brick" (every temper on the item is removed; the item itself stays, as it rolled) or 70% "god tier" (every line's tempers are doubled). One doubling at a time: a god-tier item's Hellforge is closed until a Clean; a bricked item can Hellforge again once tempered back to its cap.
- **Clean** — wipes all tempers (and marks); item as it rolled; upgraded base stays.
- **Undo** — removes only the single temper that just landed.
- **Upgrade** — moves a weapon/armour's base up the normal → exceptional → elite chain, keeping lines and tempers.
- **Skill line vs amount line** — a skill/aura/proc/charge line gains **+1 level** per temper; any other eligible numeric line gains **+40% of its rolled (original) value** per temper (details §2.2).

---

## 2. Current rules in full (as of 29 Dec 2026)

Code source of truth: `src/leaderboard/forge.ts` (**not needed** to answer; rules are restated here). Original design doc: `docs/design/2026-11-03-tempering.md`.

### 2.1 Currency and prices

- One material only: **Burning Essence of Terror**, stored as a count (no inventory slot). ~1.2 per Terror tier clear (see §1). Deep players grind Terror tiers for it.
- Prices in essences: **Temper 1/try**, **Clean 1**, **Undo 3**, **Hellforge 1**, **Upgrade 3** (normal→exceptional) then **6** (exceptional→elite).
- Gold is not used for the Forge (deep players hold billions; it's inflated).

### 2.2 Temper

- **What it works on:** every worn item of the hero or mercenary (both weapon sets included), all rarities except magic. Never charms or jewels, never magic items. Works on rings/amulets too.
- **Line choice:** each attempt picks one of the item's temperable lines **uniformly at random** (all alike). The same line can be raised again and again; there is no per-line limit other than the item cap in §2.3.
- **Effect per successful temper:**
  - A skill / aura / item's own skill / chance-to-cast / charge line: **+1 level**.
  - Any other eligible amount line (damage, Enhanced Damage, life, mana, attributes, resistances, speed, leech, Crushing Blow, Magic Find, Gold Find, etc.): **+40% of the value the item rolled at** (not of its current value; minimum +1; a damage range rises at both ends). So a 350% Enhanced Damage line gains 140 per temper.
  - Stat caps still apply (resistances, Damage Reduced, cast rate, etc.). Tempers can exceed D2's normal roll maxima, just not hard caps.
  - Drawbacks (negative lines) are never tempered. "Whole" stats (All Resistances, all Attributes) are one line; some runeword sums are one line too.
- **Chance a temper takes** on an item currently holding `n` total tempers:

  `chance(n) = 1 / (1 + n / 4)`

  100% at n=0, 80% at n=1, 50% at n=4, 33% at n=8, 20% at n=16, 10% at n=36; never reaches 0.
- A missed temper spends its essence and changes nothing else.
- **Expected essences** to go from `n` to `n+1` is `1 + n/4` (1 essence/try). Total expected essences from 0 to `N` tempers is `N + N(N−1)/8` — quadratic: **10 → ~21, 20 → ~68, 30 → ~139, 50 → ~356, 100 → ~1,338**.
- The anvil UI lights the temperable lines, shows the next temper's chance on the button ("Temper: 33%"), and shows tempers held vs cap ("Tempers: 3 / 6", "Tempered (3/6)").
- **Clean** (1 essence, second-click confirm): removes all tempers and Forge marks; next temper chance goes back to 100%; upgraded bases stay upgraded.
- **Undo** (3 essences, second-click confirm): removes only the temper that just landed (server remembers which line); available only right after a successful temper; no roll; any failed temper, Undo, Clean, Hellforge or Upgrade puts it out until the next success.

### 2.3 The cap (what limits forging today)

- Cap on the item: **2 tempers per temperable line, max 10 per item**:
  `cap = min(10, 2 × number_of_temperable_lines)`.
  A 1-line item caps at 2, 2 lines at 4, 3 lines at 6, 4 at 8, 5+ at 10.
- Crafted items count their socket line, Cannot Be Frozen and Knockback as extra "lines" toward the cap even though no temper raises them (so 4 temperable lines + 2 such lines = cap 10).
- The cap is **on the item, not per line**: all tempers may land on one line.
- Once `n >= cap`, Temper is refused ("full"). The only way past is a god-tier Hellforge, which doubles the tempers already there (so up to 2× cap, i.e. 20 on a 5+ line item).

### 2.4 Hellforge

- **When:** once the item holds at least its cap (`n >= cap`) and it is not currently holding a god-tier doubling (`g`). In practice, since Temper stops at the cap, an item goes to the Hellforge with **exactly its cap** of tempers (max 10).
- **Price:** 1 essence; second-click confirm naming the tempers at stake.
- **Outcomes (chosen by the server): 30% "brick"** — all tempers on the item are removed (item stays as rolled; chance 100% again; can be tempered and Hellforged again later) — or **70% "god tier"** — every line's temper count is doubled, capped at 2× the item's cap (20 on a 10-cap item), the item gets a `g` mark that closes its Hellforge until a Clean.
- A Clean wipes all tempers and marks, so the item can be tempered back up to its cap and Hellforged again; a brick does not close the Hellforge.
- Hellforge never destroys the item.

### 2.5 Upgrade

- Magic, rare, runeword and crafted weapons/armour move one base tier up (normal → exceptional → elite) for 3 then 6 essences, keeping every line and temper. Uniques and set items are excluded. Not central to this question.

### 2.6 Server, saves, leaderboard (why rules are sticky)

- The **server rolls every Forge try** from a seeded draw; the device shows the result. Each item's Forge state (tempers per line, upgrade level, Hellforge marks, a record hash) is on the server; a save put back is refused as stale. There is no offline forging.
- Saves store tempers per line; older saves are migrated and over-cap items were once trimmed with an essence refund.
- The online **item check** holds items to those caps (tempers ≤ cap, or ≤ 2× cap for a god tier) when validating saves and runs; leaderboard ceilings include flat limits raised by what tempers add (e.g. Magic Find 3,000%, attack +100,000% plus tempers' extra, 300M damage/second, 4,000 kills/minute). The safety limit `MOST_ON_A_LINE = 100_000` exists per line in the save format.
- The 40% step was raised from 20% because the designer observed **"+1 skill is way stronger than the other lines"**; +skills carry casters/summoners, Enhanced Damage carries physical builds. Skill levels also feed skill curves/synergies in this game.

### 2.7 Brief history of the cap

- Original design (3 Nov 2026): **no cap** — "No limit an item. The chance falls with each temper the item holds: 1 in (1 + n/4)… It never reaches 0." The designer's intent: "same mod can be upgraded multiple times … its fine to break the game like that … should be a bit RNG so players keep pushing."
- The next day (5 Nov) the designer added the cap: "limit to +X tempers only per item + hellforge only", X = 10; later refined to 2 tempers per line / max 10, Hellforge doubling one at a time until Clean, Undo, chance shown on the button, server-rolled tries.
- The design doc's own estimate: a full 14-piece kit at 10 tempers each ≈ 300 essences ≈ 250 tier clears; an item at 50 tempers ≈ 350 essences; at 100 ≈ 1,340.
- So "unlimited forging" now means revisiting the original idea, but with the whole current ecosystem (Undo, Clean, god-tier Hellforge, server item checks, leaderboards) already built around the cap.

---

## 3. Why not just delete the cap?

Removing `n >= cap` alone has these problems:

1. **Line concentration.** The random line pick is the only thing spreading tempers; Undo (3 essences) lets a player erase off-line hits, so deep items funnel onto one chosen line. `+all skills` per temper is worth far more than +40% of one rolled line (the designer already flagged this), and skill levels compound through curves/synergies. Unlimited +skills on one line is the outlier.
2. **Hellforge math breaks at depth.** Its payout (double *all* tempers) scales with the whole stack while its price is 1 essence. `hellforgeOpen` fires at `n >= cap` (not god-locked). Uncapped, a player can bank, say, 60 tempers and Hellforge: 70% → 120 tempers, 30% → lose 60. Expected value scales with `n`, so "bank a big stack then gamble" becomes the dominant play — or an unacceptable 30% wipe.
3. **The economy already has a quadratic brake.** With `chance(n) = 1/(1+n/4)`, total expected essences to `N` tempers is `N + N(N−1)/8`. That is already a soft cap; adding another cost curve stacks on it.
4. **Rules are coupled.** The cap lives in the shared rules (`temperCap`, `temperFull`, `temperMost`, `hellforgeOpen`, `hellforgeDone`, `forgeTry`), the online item check (`forgeFault`), save trims/migrations, UI ("x/y"), leaderboard ceilings, wiki and tests. Client and server must change together.

---

## 4. My proposal: Hellforge as-is + rising Temper/Undo price after the cap

### 4.1 The idea

> "Have the Hellforge done normally but every Temper and Undo after that gets more expensive."

Concretely, as I currently imagine it:

- **Up to the item's cap** (2/line, max 10): everything unchanged — Temper 1 essence, Undo 3, same chance curve, same Hellforge at cap (30/70, doubles all, one doubling until Clean, Clean reopens).
- **Past the cap:** Temper is allowed forever, chance formula unchanged, effects unchanged, but the **price per try rises in steps** with how far past the cap the item is. Example ladder: `price = 1 + floor((n − cap) / 10)` → 1 essence through the cap, 2 for the next 10 tempers, 3 for the next 10, etc.
- **Undo's price rises with the depth too** (candidate: `3 × price`, or `2 × price + 1`).
- **Clean** stays 1 essence and resets the ladder (wipes all tempers, as today).
- **Hellforge** stays mechanically identical (odds, double-all, brick-wipe, `g` lock, reopens at cap after Clean/brick).

### 4.2 Cost numbers for that example ladder (cap = 10)

Expected total essences from 0 to `N` tempers (chance curve × price ladder):

| N tempers | Today (1/try always) | With price `1 + floor(n/10)` |
|---|---|---|
| 10 | 21 | 21 |
| 20 | 68 | 114 |
| 30 | 139 | 328 |
| 50 | 356 | 1,319 |
| 100 | 1,338 | 9,419 |

At ~1.2 essences per tier clear, 100 tempers under that ladder is ~7,800 tier clears. (For comparison, in `docs/design/2026-11-03-tempering.md` the designer was comfortable with 50 tempers ≈ 350 essences and 100 ≈ 1,340.)

### 4.3 Pros (my read)

- **Small rule change.** Effect math, chance formula, +40%/+1 steps, random line pick and Hellforge odds all stay as tuned. The cap check goes away; prices change. Most of the server-side changes are the ones any uncapped rule needs (item check, ceilings, migrations, wiki, UI).
- **Transparent and plannable.** A deterministic price shown on the button ("Temper: 3") is easy to understand; no hidden pick weighting or diminishing numbers.
- **Hellforge keeps its role** *if* the ladder starts at the item's cap: a god tier jumps 10→20, skipping 10 tempers of the expensive zone, so Hellforging at cap stays the sensible play.
- **Preserves designer intent:** every temper is still worth its full value; same line can rise repeatedly; "fine to break the game"; early game (first cap + Hellforge) untouched.
- **Clean/Undo remain pressure valves**: Clean resets to the cheap zone at the cost of all progress; scaling Undo prices aiming at depth.

### 4.4 Cons / open risks (my read)

1. **Stacking two grind curves.** The chance curve is already quadratic in essences; a rising price multiplies it (super-quadratic). Unless the steps are gentle, deep forging becomes a wall where nobody goes past ~30–40 tempers.
2. **Hellforge "as-is" + uncapped stack = bank-then-gamble.** As noted in §3.2: bank `n` tempers, Hellforge for 1 essence, 70% double all `n`, 30% lose all `n`. Expected temper gain is `+0.4n` per 1 essence, growing with stack size (today `n` ≤ 10). Options: let Hellforge only fire at *exactly* the cap; cap the doubling to one "band" of tempers; or consciously accept the all-in gamble.
3. **Threshold ambiguity in "after that":** price from the item's cap (recommended: keeps Hellforge's 10→20 skip valuable) vs only after the god-tier 2×cap (then 10→20 is cheap and Hellforge is optional) vs keyed to the cap of each item's own line count (3-line items enter the expensive zone at 6).
4. **Undo pricing vs aiming.** Uniform pick means only `1/k` of successful tempers hit the wanted line; Undo is the aiming tool. If Undo gets expensive at depth, players stop correcting misses (they'll just accept the spread or Clean early). Undo at `3×price` at depth could feel punitive.
5. **Power is still unbounded.** Price slows but never caps; deep items will still concentrate into skill-sticks (especially +all skills). And the server/leaderboard still needs loosening: `forgeFault` caps, `trimmedTempers`/`cappedTempers` migrations, ceiling formulas, wiki/tests.

---

## 5. Alternatives we considered (for comparison)

### 5.1 Weighted line pick + banded Hellforge (my previous pick)

- Delete the item cap; keep chance curve, +40%/+1 effects, uniform price.
- **Pick odds fall as a line stacks:** line weight halves for every 5 tempers already on that line (`w = 2^(−floor(count/5))`). Example with 5 lines at counts `[8,0,0,0,0]`: weights `[0.5,1,1,1,1]` → stacked line has 11% chance instead of 20%; at `[15,0,0,0,0]` ≈ 3%.
- Undo still allows aiming but every miss+Undo costs extra, so forcing tempers onto a stacked line gets steadily dearer; "wasted" landings on other lines still raise the item.
- **Banded Hellforge:** each Hellforge stakes one band of 10 tempers (available whenever a band is full): 70% doubles that band (+10 tempers' worth), 30% strips that band (−10), 1 essence. Stake stays constant at any depth; no "one god tier" lock needed. (Expected temper gain is still +4 per band — may need retuning.)
- Pros: keeps every temper full value; brakes concentration directly. Cons: single-line items have no pick protection; anvil needs to explain/possibly show pick chances.

### 5.2 Per-line diminishing returns

- Delete item cap; keep uniform pick; each line's first 5 tempers give full value, each further temper on that line gives half.
  - Amounts: +40% of roll for first 5, then +20% of roll (a 350% ED line with 9 tempers: 1,330% instead of 1,610%).
  - Skill lines: +1 level for first 5, then +1 level per 2 tempers (9 tempers → +7 levels, not +9).
- Hellforge still needs the band fix; doubling a band's tempers into already-diminished lines gives less.
- Pros: directly brakes one-line stacking (even single-line items). Cons: most invasive to implement (`raisedLine`, `temperedList(s)`, server packed items, item checks, Undo/refund math, wiki, UI), fractional skill progress to display, walks back "same mod keeps full value".

### 5.3 Pure curve, no new rules

- Just remove the cap; keep uniform pick and full effects forever; only fix Hellforge (band) so doubling doesn't scale with the whole stack.
- Essence curve is the only brake: 10→21, 20→68, 50→356, 100→1,338 essences. Undo at 3 makes aiming at a +skills line affordable relative to depth, so skill-sticks become the meta; flat leaderboard ceilings will eventually refuse honest runs unless raised.
- Pros: least rules, matches the original design doc. Cons: no structural defense against concentration.

### 5.4 One-line comparison

| Direction | Main brake | Effect per temper | New rules needed | Main risk |
|---|---|---|---|---|
| **Rising price (my proposal)** | Essence price past cap | Full forever | Price ladder + Undo pricing (+ HF loophole fix) | Super-quadratic wall; bank-then-Hellforge |
| Weighted pick + banded HF | Target line gets rarer to hit | Full forever | Pick weighting + banded HF | Single-line items unprotected |
| Per-line diminishing | Same-line gains halve | Tapers per line | Piecewise effect math everywhere | Most invasive; changes feel |
| Pure curve | Essences only (already quadratic) | Full forever | Remove cap + banded HF | Skill-stick meta, power inflation |

---

## 6. Constraints and values to respect

- One material only (Burning Essence of Terror); no inventory micromanagement; price and chance always shown on the button.
- +40% of *rolled* value (never compounding on current value); skill lines +1 level; "same mod can be raised again and again"; stats may pass D2 maxima but not hard stat caps.
- "Fine to break the game like that" — designer wants players to keep pushing (RNG chase), not a hard power ceiling.
- Every try is server-rolled and recorded; outcomes must not be save-scummable or device-rolled.
- Never destroy items: brick removes tempers only.
- Online save migrations must keep existing items (some currently at cap or god tier) working.
- The first cap + Hellforge loop should stay intact for newer players (no regression in the 0→10 experience).

---

## 7. Questions for you

1. Is the **price ladder** (rising Temper/Undo price past the cap, Hellforge unchanged) a sound primary brake for unlimited forging compared with 5.1–5.3? Why or why not?
2. If yes: where should the ladder start (at the item's cap vs only past the god-tier 2×cap), how steep should the steps be for a target like "deepest players reach ~30–50 tempers", and how should Undo scale so aiming stays meaningful but costly?
3. What should happen to the **Hellforge** once tempering is uncapped: keep bank-stack-then-gamble as the design, restrict it to exactly the cap, or convert its doubling to a fixed band? What are the expected-value and feel consequences?
4. Does the price-only approach create any dominant strategy or degenerate loop (bank-then-god, Clean+Hellforge cycling, single-line +skill stacking, Undo abuse)?
5. Is there a better place to put the brake entirely (e.g., on the chance curve, line choice, effect strength, per-line caps, essence income, or a second cost) — and if so, what concrete numbers would you use?
6. Anything else that must change alongside (leaderboard ceilings, item checks, UI honesty, save migrations, anything I've missed)?

---

## 8. Appendix: code/reference map (only if you have repository access)

- **Rules (shared client/server):** `src/leaderboard/forge.ts` — `TEMPER_STEP = 0.4`, `TEMPER_COST = 1`, `CLEAN_COST = 1`, `UNDO_COST = 3`, `HELLFORGE_COST = 1`, `UPGRADE_COSTS = [3, 6]`, `TEMPER_MOST = 10`, `TEMPERS_A_LINE = 2`, `temperCap(lineCount)`, `temperChance(n) = n <= 0 ? 1 : 1 / (1 + n / 4)`, `temperFull`, `temperMost`, `hellforgeOpen`, `hellforgeDone`, `HELLFORGE_ODDS = { brick: 0.3, god: 0.7 }`, `hellforged`, `forgeTry`, `temperedList(s)`, `raisedLine`, `trimmedTempers`, `cappedTempers`, `MOST_ON_A_LINE = 100_000`, `readForge`.
- **Client game Forge:** `src/game/forge.ts`, `src/game/forgeAnvil.ts`, `src/game/forgeView.ts`, `src/game/saveActions.ts`, `src/game/meta.ts` (save migrations).
- **Online/server:** `src/game/online/itemCheck.ts` (`forgeFault`), `src/game/online/actionCheck.ts`, account object save actions under `online/`; `src/leaderboard/legit.ts` (ceilings), `src/leaderboard/pack.ts`, `src/leaderboard/attack.ts`, `src/leaderboard/find.ts`.
- **Docs/content:** `docs/design/2026-11-03-tempering.md` (original approved design), `docs/history/decisions.md` lines 101–102, `docs/reference/online.md` (section "Charsi's Forge"), `src/wiki/pages/forge.ts` (player-facing text).
- **Tests:** `tests/forgeRules.test.ts`, `tests/forgeCapJourney.test.ts`, `tests/forgeLineCap.test.ts`, `tests/hellforge*.test.ts`, `tests/onlineItemCheck.test.ts`, `online/test/forge.test.ts`.

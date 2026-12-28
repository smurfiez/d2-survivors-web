# D2 Survivors — Future Plan

Status: planning / future roadmap (2026-12-26)  
Scope: browser fork design notes. No implementation work is specified as done; numbers are proposals to validate.

## 1. Intent

The future game should:

- Break the high-Terror progression wall around Terror 2000 without making Normal/Nightmare/Hell or low Terror easier for newcomers.
- Make positioning and movement a core combat skill, not a side meter or anti-AFK reward track.
- Selectively adapt Diablo III and Diablo IV systems only where they add a verb D2 Survivors does not already have.
- Make the Infernal Siege a truly endless, portal-less arena mode with auto-banked rewards, deep-Terror Apocrypha milestones, and separate infinite records.
- Reuse existing D2 assets, areas, monsters, item data, replay verification and transform architecture wherever possible.

Design principles:

- High-Terror power unlocks are gated at Terror 1000+ (and/or Apocrypha pages) so newcomers see no change.
- Newcomer-facing difficulty curve stays fixed; new baseline mechanics add skill expression, not raw power.
- Prefer horizontal sidegrades and build expression over stacking multipliers; where raw power is required to beat the HP curve, make it tier-gated and compounding.
- Do not duplicate existing systems: Horadric Codex, Tools of the Trade, Charsi's Forge, Terror tiers, Siege, Set Trials, Training Ground, etc.

## 2. Current problem: high-Terror DPS and the exponential wall

Past Terror 266, monster life compounds at **×1.0068 per tier** (`mle = 1.0068`, applied via the high-Terror life function). Act bosses also gain **+7 player equivalents per tier** past 100. Past roughly tier 700, the exponential term dominates.

Useful tier-shift math:

- +25% DPS ≈ +33 tiers
- ×2 DPS ≈ +102 tiers
- ×10 DPS ≈ +340 tiers
- One 1,000-tier band (e.g. T1000→T2000) ≈ **×875** regular-monster life; roughly ×30 per 500 tiers
- Amazon current max 1653 → T2000: about **×10.5** DPS needed
- Paladin T1500 → T2000: about **×30** DPS needed
- Paladin outlier T1876 → T2000: still about **×2.3**

### Evidence caveats

- The repo has no local telemetry, replay stats, ladder snapshot or save data.
- The figures used in this plan came from a **public ladder API snapshot on 2026-12-24** (self-selected players, pooled builds, top-100 bias, tiny samples at high tiers). Treat as directional, not controlled measurement.
- Formula/line references come from the current de-minified build `20261222.1`; anchors may move on game updates.

### Snapshot summary (2026-12-24)

| Class | Runs | Players | T100 median | T500 clears | T1500 clears | T2000 clears | Highest tier |
|---|---:|---:|---:|---:|---:|---:|---:|
| Amazon | 346,853 | 2,765 | 116.7s | 95 | 9 | 0 | 1653 |
| Assassin | 234,862 | 1,701 | 140.2s p50 | 99 | 41 | 0 | 1806 |
| Barbarian | 520,392 | 2,505 | 123.3s p50 | 191 | 28 | 0 | 1727 |
| Druid | 101,119 | 944 | 147.2s p50 | 52 | 23 | 9 | 2112 |
| Necromancer | 112,353 | 1,321 | 120.2s p50 | 34 | 11 | 3 | 2023 |
| Paladin | 63,237 | 1,060 | 176.3s | 10 | 5 | 0 | 1876 (one-player outlier) |
| Sorceress | 123,522 | 1,420 | 115.8s p50 | 44 | 6 | 0 | 1831 |
| Warlock | 47,841 | 612 | 135.2s p50 | 24 | 7 | 0 | 1798 |

Top-run damage shares from the same snapshot:

- **Amazon T1500:** Freezing Arrow 28%, mercenary 28%, Immolation 19%, gear Static Field 7.5%, Ice 5.9%, Exploding 5.6%. Top build is elemental bows; Valkyrie, Widowmaker and physical skills contribute almost nothing.
- **Paladin T1500:** Zakarum's Hand 50.1% + Blessed Hammer 26.6% = ~77% magic hammers; gear Static Field 8.7%; mercenary 8.7%.
- **Druid T2000:** Shock Wave 73%, gear Static Field 25%.
- **Necromancer T2000:** Revive 78%, mercenary 22%.

Implication: the classes clearing T2000 have a second scaling layer that tracks monster life or doubles down on weapon/summon scaling. Amazon and Paladin have one linear damage family plus shared procs.

## 3. Class balance: Amazon and Paladin high-Terror DPS

These fixes address the T500–T1000 gap and get both classes to the Apocrypha on-ramp. They are separate from, and complementary to, the Apocrypha pages below.

### 3.1 Amazon

| Priority | Change | Effect / notes |
|---|---|---|
| 1 | **Class-scoped multiplicative elemental scaling** | Currently her elemental mastery is additive: `M = 1 + E + G + P`. Change Amazon's branch to `(1 + P)(1 + E)(1 + G)` where `P` = Penetrate mastery, `E` = Energy damage, `G` = +% element gear. Softer fallback: `(1 + P + E)(1 + G)`. At +16 skills: ×1.9 at modest E100/G50, ×3.7 at E300/G150, ×5.5 at E500/G250. Applies to Fire/Cold/Lightning/Poison/Magic; physical builds unaffected. |
| 1 | **Class-gated current-life rider on Freezing/Immolation bursts** | The lever that tracks exponential HP. Use Static Field semantics (50% life floor, resist/immunity checks, per-monster ICD) but inside Amazon burst code, **not** the global proc/Static Field system. Keep it below Druid's ~25% Static Field share. Optionally require pierce or add a tuned physical component so cold/fire immune walls do not nullify it. |
| 2 | **Evolved-skill growth floor 15% → 20% per +skill**, Amazon-only | At +8 skills: +18.2%; at +16: +23.5% on evolved elemental/lightning skills. Stacks with the elemental multiplier. |
| 2 | **Add Amazon to caster FCR soft-cap set** | Zero effect below 200 FCR; +3.6% at 300, +7.3% at 500, +10.7% at 1000 without Charsi castBase; nearly no effect with high Charsi ranks. |
| 3 (optional) | **Physical lane** | Half-multiplicative Penetrate: physical pool `(B + S) × (1 + 0.5P)` gives ×1.31 at +8 / ×1.52 at +16. Or give Widowmaker/Guided Arrow a Shock-Wave-style physical weapon-damage AoE splash lane. Only if physical Amazon should share the ceiling; buffs already-fast T100–T500 physical clears by ~24–31%. |

Amazon projection: core multiplier + growth floor + FCR is roughly **×2.4–7.3 at +16** depending on gear, projecting ~T1780–T1950. The current-life burst rider is what makes T2000 credible.

Skip:

- Valkyrie weapon scaling as a primary fix — even doubled she remains ~6% of Strafe and <0.3% in top T1500 runs.
- Raising “Amazon spell +skill rate 2.5→4” as currently coded — it is inert because the non-weapon growth table has no Amazon skill IDs.
- 20-point evolved-skill synergy credit — it buffs T100–T500 evolved builds by +20–65%; 10-point credit (+3–11%) is only a small optional add-on.

### 3.2 Paladin

| Priority | Change | Effect / notes |
|---|---|---|
| 1 | **Class-gated current-life rider on Hammer/Zakarum hits** | Top Paladin damage is ~77% hammers. Put the exponential-HP engine on the actual main skill: modest %, per-monster ICD, 50% floor, resist/immunity checks, Paladin skill code only. Do not touch global Static Field/proc rates. |
| 1 | **Conviction lowers magic resistance, gated above aura level 5** | Add magic resistance reduction to Conviction's `by` map: 10% per aura level above 5, cap 150%. At +0: zero effect. At +8: Hammer/Holy Bolt ×1.8, Fist of Heavens ×2.03 vs no Conviction. At +16: ×2.5. Zero Zealot/Holy Shock gain. Respect the one-fifth rule against immune monsters. |
| 2 | **Paladin spell FCR soft-cap parity + FCR-scaled Zakarum's Hand cooldown** | Add Paladin to the caster soft-cap set, and change Zakarum's Hand from fixed 0.55s cooldown to FCR scaling. At high FCR this is +15–25% spell speed. Zero Zealot gain; moderate T100–T500 effect because Fanaticism + Meditation already reach the hard cap. |
| 2 | **Conversion as a real secondary engine** | Replace its dead damage line with Revive-style scaling: class mastery × `fn483('conversion', level)` × `fn3002(physical)` (or tuned magic equivalent); keep `fn778.blow` and add `fn778.life` for converted-monster survival. Add controlled post-T300 tier scaling, e.g. `blow = (fn779(300)/fn779(T)) × (gle(T)/gle(300))^k` with **k ≈ 1.2**: T500 ×1.6, T1000 ×19, T1500 ×437; tune k/caps carefully. Keep non-elite/boss restriction and target caps. This is the only Paladin lever that can independently match the life curve past T1800. |
| 3 (optional) | **Boss single-target** | Hammer boss-hit cadence `0.2s → 0.1s` (boss-only ×1.5–2), or Smite/Alma Negra aura-add share gated at aura level >12 (`share = clamp((auraLevel−12)/8, 0, 1)`: zero through +7 skills, 12.5% at +8, 62.5% at +12, 100% at +16; ~114k DPS at +16, below Zealot). Add only if boss DPS is the binding constraint after the other changes. |

Paladin projection: Conviction magic-res + spell FCR gives a large Hammer/FoH jump without touching Zealot; boss cadence adds more. Fixed DPS alone plateaus around T1800–T1900; the Hammer current-life rider or reworked Conversion is required for T2000.

Skip / correct:

- **Fanaticism is not bugged.** Its cast-speed formula is working as coded; do not patch it as a bug.
- Weapon-skill +skill rate 2.5→4 — only +4–11 tiers, early-weighted, not worth it as a high-Terror solution.
- Aura pulse or aura attack-add buffs — they buff the already-outlier Zeal/Holy Shock build instead of fixing typical high-Terror clear.
- Removing `fn778.blow` globally — would explode Necromancer Revive; keep any tier scaling inside Paladin Conversion.

### 3.3 Class balance guardrails

- Class-gate riders and scaling formulas; do not modify shared Static Field, `item_skillonhit`, mercenary tables, global Energy/mastery jewel ranges, +skill conversion tables, or `fn778.blow` globally.
- Do not copy Assassin's weapon double-dip (`AMe`) to Amazon or Paladin.
- Test at 0/+8/+16 skills; low/mid/high gear; boss and horde targets; magic/cold/fire/lightning-immune dummies.
- Watch ladder T100/T500/T1000/T1500/T2000, medians and top-10 averages; expect T100–T500 movement to stay modest.

## 4. Terror Apocrypha: ten pages from T1000 to T10,000

### 4.1 Purpose

T1000 is already a natural boundary: field density caps at 3× by T1000 and the Training Ground dummy cap is 1,000. T1000+ needs a progression layer that breaks the current T2000 standstill without changing low-tier play.

T100 is Tools of the Trade (“new crafting verb”); T300 is Infernal Siege (“new run structure”). T1000/T2000+ should add high-Terror power progression plus build expression.

### 4.2 Page spine

| Page | Unlocks at | What it does | Active verses |
|---:|---:|---|---:|
| I | T1,000 | Apocrypha opens; first verse per class; first Attunement band | 1 |
| II | T2,000 | Second verse per class; **Unabridged Codex** (second active verse slot); second Attunement band | 2 |
| III–IX | T3,000–T9,000 | One new Attunement band and one new verse per class per page | 2 |
| X | T10,000 | Final verse per class; third active verse slot; **Apocrypha Bound** capstone cosmetic/camp banner/ladder badge; Attunement band for beyond 10,000 | 3 |

Notes:

- Proposed unlock scope: **per class**, like Tools of the Trade (each class must clear T1000 on its own). Alternative: save-wide; decide before implementation.
- One page = one verse per class = 8 verses per page; 10 pages = 80 verses total. Ship pages I–II first; make later pages data-driven and release in batches.
- Verses are sidegrades with tradeoffs, not raw multipliers: targeting rule, trigger, element conversion, defensive trade, movement/positioning interaction, summon/mercenary interaction, etc.
- The Attunement is the automatic backbone; verses are optional build expression and should not be required for basic progression.

### 4.3 Terror Attunement (progression backbone)

Each page unlocked at threshold `1000n` grants a damage multiplier in Terror runs at or above that threshold:

- Multiply damage by **×1.0068 per tier above the page threshold**, matching the monster-life slope.
- Cap the growth after **1,000 tiers earned for that page** (max ≈ ×875).
- The capped bonus remains permanently and stacks with later pages.
- Page I at T1,000 grows through T1,999; Page II starts at T2,000 and grows through T2,999; etc.
- By T10,000 pages I–IX are mature: `×1.0068^9000 ≈ ×3×10^26`, matching monster-life growth from T1,000 to T10,000. Page X starts its own band for beyond 10,000.
- Existing high-tier saves immediately receive accumulated Attunement appropriate to their current tier when the system ships. Expect leaderboard jumps; consider a ladder reset with release.

Activation and fairness rules:

- Only active in **Terror runs and Infinite Infernal Siege** whose current tier is at or above the page threshold.
- No effect in campaign, Tools of the Trade, normal The Siege, or low-Terror runs; Training Ground simulation at a tier at/above threshold can reflect it.
- In Infinite Infernal Siege, reaching a page threshold (1,000 / 2,000 / 3,000 …) unlocks that page automatically during the run and applies its Attunement immediately for the rest of the run.
- Apply it to direct skill damage; **exclude %-current-life effects** (Static Field, Crushing Blow, Corpse Explosion-style effects, converted/revived %-life trims) so it cancels the HP wall without supercharging builds that already bypass HP.
- Keep it class-agnostic so every class can progress regardless of verse choice.
- Bosses retain their extra player-equivalent growth; if boss time becomes the new wall, add a small boss-specific clause to later pages rather than raising the whole curve.

### 4.4 Newcomer protection

- Below T1000, the Apocrypha does nothing. No damage, loot, XP or speed effects.
- Show the Apocrypha as a **sealed** page in the Codex before T1000; no camp spam or popups for newcomers.
- Do not lock class DPS/scaling fixes, raw stats, +skills, required item power, or basic QoL behind Apocrypha pages.
- Do not move existing unlocks: Tools at T100, Infernal Siege at T300, base Codex options stay where they are.
- Remember 10,000 is astronomically far: T2,000→T10,000 is roughly 23 orders of magnitude of life growth. Treat pages III–X as a long-term spine, not a near-term content target.

### 4.5 Technical/cap changes

- Raise the current **9,999** save/ladder tier cap to at least **10,000** (higher if Page X's Attunement band should have room to grow, e.g. 11,000+ or uncap).
- Raise the Training Ground dummy cap from 1,000 to any cleared tier so players can test Attunement at 2,000/5,000/10,000.
- Store per-class unlock/page state and selected verses; page unlock could be derived from best cleared tier if no extra state is desired.
- Online/replay: Attunement and verse effects must be deterministic and included in replay-kit/server validation; otherwise online runs will desync.
- Expect an immediate ladder shift on release; pair with a ladder reset if clean post-Apocrypha boards are wanted.

## 5. Positioning and movement as core gameplay

No Stride meter, no movement reward track, no anti-AFK detector. Positioning should matter because combat rules make it matter.

### 5.1 Facing and flanking

- Monsters have a ~120° front arc. Attacks from the **side** deal +10% damage; attacks from **behind** deal +20%. Bosses reduced to +5% / +10%.
- Monsters turn toward their target at limited rate; bosses turn slower. Circling a boss or stepping behind a charging pack matters.
- Aggro already targets the nearest of hero, mercenary, summons and Decoy. A Valkyrie, Shadow or Decoy holding a pack's front lets the hero flank. Turns summons/mercenaries into positioning tools.
- Presentation: subtle ground wedge on elites/bosses and a “Flanked” hit cue; no extra HUD bar.

### 5.2 Telegraphed danger zones

- Elite and boss attacks get clear wind-ups and ground markers: frontal cleaves, line charges, expanding rings, cone breaths, delayed ground bursts.
- Hit area matches the marker; wind-up roughly 0.7–1.4s depending on tier and attack.
- Existing monster specials (leapers, chargers, Vipers, Oblivion Knights, act-boss attacks) should use one visual language.
- At higher Terror, add new positional attack shapes (crosses, rotating beams, shrinking rings) instead of only inflating life totals.
- Keep Normal gentle: basic packs behave mostly as now; telegraphs ramp up on named enemies, elites and bosses first.
- Clear visuals and audio cues for touch/mobile; never hide the danger zone under other effects.

### 5.3 Universal Dodge / Footwork (D4 Evade adaptation)

- Every hero gets a short dodge step in the current movement direction: quick dash/roll with brief i-frames, 2 charges and fixed short recharge.
- Does not use a skill slot; pure repositioning; can cancel movement lock and has generous input buffering.
- Controls: double-tap direction or dedicated key / controller button / touch button depending on platform. Recommend dedicated input for skill ceiling; document alternative.
- Keep distance modest and cooldown fixed so FRW/FCR does not turn it into a movement-speed stacking contest.
- Existing class movement skills (Charge, Leap, Dragon Flight, Teleport, Blade Warp) remain big repositioning tools; Dodge is the baseline.

### 5.4 Geometry pays off

- **Impact:** knocking/pulling an enemy into a wall or another enemy deals bonus damage or briefly stuns. Charge, Leap/knockback, Dragon Flight gain positional value.
- **Line-ups:** piercing shots/beams get a small bonus per enemy already passed through in the same cast; aligning packs becomes a ranged skill.
- **Zones:** ground effects, traps, auras reward pulling packs into a chosen spot rather than letting them scatter.
- Avoid automatic hero-trail/footstep damage as a core system; it becomes another automatic damage source.

### 5.5 Apocrypha positioning verses

Use T1000+ verses for positioning upgrades rather than a movement meter. Examples:

- Dodge leaves a short-lived sigil that detonates when you re-enter it.
- Backstab marks an enemy; killing marked enemies grants a small essence/MF burst.
- Piercing shots split once after passing through two enemies.
- Knockbacks create a shockwave when an enemy hits a wall.

### 5.6 Rollout order

1. Facing / flanking — smallest combat change; immediate offensive positioning.
2. Telegraphed elite/boss zones — defensive positioning; breaks stationary autopilot without AFK rules.
3. Universal Dodge — active movement verb; needs control/touch and replay parity decisions.
4. Geometry and Apocrypha positioning verses — long-tail depth.

## 6. Adapting Diablo III and Diablo IV gameplay

Rule: import only when it adds a verb D2 Survivors lacks. Do not duplicate systems already present.

### 6.1 Already covered — adapt, don't rebuild

| D3/D4 system | Existing D2 Survivors equivalent |
|---|---|
| D3 skill runes / D4 skill variants | Horadric Codex modifiers — 2–3 options per skill, 10 points per class |
| D3 Greater Rifts / D4 Pit + Nightmare Dungeons | Terror tiers — timed waves, affixes, boss, uncapped ladder |
| D4 Tempering / Masterworking | Charsi's Forge — Temper, Undo, Clean, Hellforge, Upgrade |
| D4 Aspects / crafting | Tools of the Trade, Imbue, Forge |
| D3 Set Dungeons | Set Trials already planned in `docs/superpowers/specs/2026-12-24-set-trials-design.md`; puzzle rooms deferred |
| D4 Mercenaries | Five mercenary types with gear and skill picks; only Reinforcement missing |
| D4 Infernal Hordes | The Siege keeps its waves, boons and portals; the Infernal Siege becomes the portal-less infinite arena with auto-banked Burning Aether (see §7) |
| D3/D4 Paragon boards | Skip as a separate system; Terror Apocrypha pages are the post-99 endgame board, and account-wide infinite stats would make early game too easy |

### 6.2 Recommended imports, in order

#### 1) Horadric Cube — D3 Kanai's Cube + D4 Horadric Cube (recommended first)

The Set Trials spec already reserves a Horadric Cube and Rainbow Facet recipe using Set Seals. Build that out as curated recipes, not a copy of every D3 power:

- **Extract a power:** study/salvage a unique/set item already in the Uniques tab, slot its curated power into a Cube relic slot. Limit one weapon / one armour / one jewellery power; only curated non-stat powers.
- **Set conversion:** convert one set piece into another piece of the same set (reduces Set Trials collection frustration).
- **Rainbow Facet:** `Set Seal + rare jewel + Festering Essence of Destruction → Rainbow Facet` of the authored element (already in Set Trials spec).
- **Reroll/upgrade a Tools crafted item** without touching normal gear tempering.
- Gate strongest extraction recipes at T1000+/Apocrypha so newcomers do not get a power spike.

Why first: fills documented “no Horadric Cube” gap, gives Uniques tab and Set Trials more purpose, uses existing items/assets, adds build depth without another mode.

#### 2) D3 Legendary Gems → Terror Gems / Apocrypha Glyphs

D3's named leveling Legendary Gems and D4's Pit Glyphs are a progression layer D2 Survivors lacks; jewels are random-affix and there is no named gem progression.

- Make them **unique jewels** fitting existing weapon/armour sockets. Current item rules forbid sockets on rings/amulets, so do not assume jewellery sockets; alternative is a dedicated Cube/relic slot.
- Level from high-Terror clears or Set Trials; second effect unlocks at a rank threshold, D3-style.
- Effects are sidegrade/utility (extra pierce, on-kill bursts, boss-specific effects, defensive tradeoffs); not generic +damage that compounds with Apocrypha.
- Can serve as the carrot for the Cube or Set Trials and as a long-term high-Terror chase.

#### 3) D4 Helltide → rotating Helltide event or Terror affix

Strong D4 event fit for a survivors game: dense packs, cinders, targeted reward chests, death risk.

- Not necessarily a new mode: a rare **Helltide** variant of a Terror offer at T1000+ — red sky, extra elite density, meteors/hazards, enemies drop **Cinders**.
- Spend Cinders at the end or at a camp vendor on **Tortured Gifts** by category: weapon, armour, jewellery, charms, essences.
- Dying/timing out loses half/all carried Cinders.
- Gives target farming and a strong visual event identity while reusing acts, monsters and affix logic.

#### 4) D4 Tree of Whispers → Terror Whispers

D2 Survivors has 24 one-time Cain quests; after that there is no repeatable ambient objective layer.

- During ordinary runs, mark a few elite packs/events as **Whispers**: kill three cold-enchanted elites, open two cursed chests, clear an elite pack under a timer, etc.
- Completed whispers fill a **Grim Favor** bar; turn it in at Cain or a camp shrine for a cache.
- Keep caches modest (gold, essences, targeted gear rolls, cosmetics) so this is a goal layer, not another loot fountain.
- Adds route/priority decisions to existing runs without a new mode or new monsters.

#### 5) D4 Mercenary Reinforcement → call-in second mercenary

Uses the parked mercenary roster; small import with build depth.

- Assign a second, parked mercenary as Reinforcement.
- Every X seconds, casting a skill triggers their signature ability: Desert Merc Holy Freeze, Rogue Freezing Arrow, Iron Wolf Static Field, Barbarian Taunt/Battle Cry, Frost Grump Shock Wave.
- They do not stay on field or bring their full aura; periodic burst of utility/damage.
- Gate at T1000+/Apocrypha or via a Cube recipe so early game is unchanged.

#### 6) D4 Evade → universal Dodge

Directly imports D4's movement verb (see §5.3). Complements facing/flank and telegraphed danger zones without any meter or anti-AFK system.

#### 7) D4 Infernal Hordes' Banes/Boons + Aether → Infinite Infernal Siege

Do not add a duplicate horde mode. The Infernal Siege becomes a portal-less, truly endless mode with **Burning Aether** auto-banked at boss waves and spent in camp; full design in §7.

#### 8) D4 War Plans / Command Table → later meta layer

Once the mode list gets crowded, adapt the idea as a high-Terror route planner: chain existing activities (Terror → Tools → Uber → Siege) with activity upgrades and a shared modifier/reward multiplier. Hold until Apocrypha and Cube/Helltide are stable.

#### 9) D3 Challenge Rifts → later online “Echo Runs”

Use existing replay/leaderboard snapshot infrastructure for fixed-build time attacks. Requires online backend; not first-wave.

### 6.3 Skip list

- Separate Paragon levels / boards — overlaps Apocrypha and makes early game easier.
- Full D4 Aspect imprinting / a second tempering system — overlaps Tools of the Trade and Forge.
- D4 Runewords — name collision with D2 runewords; no second runeword system needed.
- D3 Bounties as a separate mode — Whispers is the better survivors-compatible version.
- Open-world, World Boss, PvP, Dark Citadel, live co-op — outside the run-based browser fork.
- D3 Echoing Nightmare / D4 Echoing Hatred as another survival mode — Siege already fills that slot; borrow specific reward/modifier ideas only if needed.
- D3 Set Dungeons as new puzzle rooms — Set Trials already handles set content; puzzle rooms remain deferred.

## 7. Infinite Infernal Siege: portal-less true endless mode

Normal The Siege stays as it is. **The Infernal Siege becomes a separate truly infinite mode** that opens for a class after its hero clears Terror 300 (same unlock as today; Hardcore death still closes it and wipes the class record).

### 7.1 Mode rules

- **Single persistent battlefield.** No portals at all: no act-transition portals, no blue exit portal, no portal selection or portal objects. The hero remains in one continuous arena for the entire run.
- **Endless waves.** Normal waves spawn continuously; every 10th wave is a boss wave (act boss or super unique auto-selected from the full roster, cycling through the roster over time). After the boss falls, the next wave begins automatically after a short transition.
- **Tier climbs with played time only.** Continue the existing Siege clock→tier curve indefinitely beyond the old 30-minute table; no time limit, no final wave, no “gate falls” ending.
- **Run end:** only death or **End Run** from the pause menu. End Run is a menu button, not a portal; it ends the run and banks rewards.
- **Boon cards stay in-place.** Run-level ups still pause briefly on three boon cards; Auto-pick works as in Siege. No portal/intermission between waves.
- **Gate fall:** removed from Infinite Infernal Siege. Normal Siege keeps its 60-second gate-fall ending.
- **Boss waves and drops:** currency/essences are auto-granted; gear drops at the hero's feet. Single arena means nothing is lost by advancing. PULL LOOT option still works for gear.
- **Existing Infernal identity:** the mode remains the deep-Terror Siege variant; current ×1.25 champion/unique item rate and ×1.5 key-holder key rate are preserved as baseline Infernal advantages (keys granted directly on key-holder boss waves or tuned equivalent).

### 7.2 Rewards — auto-earned, auto-banked, no portals

#### Burning Aether (core currency)

- Elites, champions, uniques and boss waves award **Burning Aether** directly; no pickup object required.
- Aether earned scales with the current Infinite tier and a survival/streak multiplier for staying alive longer.
- Every **boss wave auto-banks** Aether earned since the last boss; HUD shows `Banked / Unbanked` compactly.
- End Run banks all current Aether.
- Softcore death: lose half of **unbanked** Aether; banked Aether is kept.
- Hardcore death: lose all unbanked Aether, close Infernal Siege, wipe the class's record (existing Hardcore rules).
- Aether is spent in camp after the run on **Infernal Gifts**:
  - Targeted gear chests: weapon, armour, jewellery, charms.
  - Essence bundles: Burning Essence of Terror, Larzuk's Essence, Festering Essence of Destruction.
  - Jewels/charms, crafting materials, cosmetic tokens.
- Tune Aether rates around ~30–60 minute runs; avoid an infinite loot fountain that obsoletes normal Terror/Tools.

#### Automatic milestone rewards

- Every boss wave auto-grants Burning Essence of Terror scaling with boss-wave tier; deeper boss waves add Larzuk's Essence / Festering Essence chances.
- **Apocrypha page unlocks happen automatically** when the run's current tier crosses 1000 / 2000 / 3000 …; the new page's Attunement applies immediately for the rest of the run. No portal or return to camp required.
- Milestone rewards are granted straight to the save with a brief on-screen reward line/flash; no chest or pickup needed.

#### Infinite records and cosmetics

- Separate **Infernal Siege** records outside normal Siege boards:
  - Deepest tier reached.
  - Longest time survived.
  - Most kills.
  - Per class; Softcore and Hardcore separate.
- Cosmetic/title/banner/aura rewards at 30 / 60 / 120 minutes and at 1,000 / 2,000 / 5,000 / 10,000 tiers; camp visual effect and website badge/tab for top records.
- Only online verified runs rank on public records; offline play still earns personal records and banked rewards.

#### Optional later: gem/glyph upgrade attempts

If D3 Legendary Gems / D4 Glyphs are added, boss waves can automatically add upgrade attempts scaled by boss-wave tier/time. Attempts are spent in camp after the run; no portal or in-run interaction.

### 7.3 Guardrails

- Do not make Burning Aether or Infernal Gifts the only route to required DPS; Apocrypha Attunement and class fixes remain the progression spine.
- Do not require entering any portal in the infinite mode, including exit portals; only pause-menu End Run or death.
- Do not let boon/card stacks, Aether totals or run records grow without caps or server/replay guards; add performance/save limits for multi-hour runs.
- Do not move the T300 unlock or make early-game rewards depend on the mode.
- Do not add a duplicate Infernal Hordes mode; Aether lives inside Infinite Infernal Siege.

## 8. Elite-priority auto-targeting toggle (optional)

Status: idea and sizing only (2026-12-26); not scheduled. Online-capable only with a fork replay kit — see §8.3.

### 8.1 Current auto-targeting behaviour

- Skills auto-cast on individual recharges and re-pick targets at cast time; there is no persistent lock-on. A cast with no valid target does nothing and keeps its recharge ready.
- Default rule: nearest eligible enemy within range (most ranged skills 450 units; melee uses player radius + weapon reach, default 58). Eligible = alive, not a breakable prop, and the skill's damage calculation is > 0 against it, so elemental immunes are skipped unless broken/sundered or the skill has mixed/converted damage.
- Extra projectiles cycle through the nearest-N list when fewer than N targets exist; Multi Shot needs one target and fans around it.
- Homing missiles re-target the nearest un-hit enemy within 360 when their mark dies or the missile already hit it.
- AoE/ground skills and several movement/utility skills pick the densest pack (120-unit cluster scoring) instead of the nearest enemy.
- Rank-priority selection already exists (`actBoss` > `boss` > `champion` > `normal`, tie by higher life) but only a few specific skills/options use it (such as Magic Arrow's Lance and Guided Arrow's Bounty); the default ignores rank.
- Result: elites and bosses standing behind trash are auto-cast past until nothing closer is a valid target.

### 8.2 Proposed toggle

- New **GAME OPTIONS** row `TARGET ELITES: ON/OFF` (proposed wording), persisted in localStorage key `d2s:target-elites` following the `d2s:end-pull` / `d2s:auto-swap` pattern. Default **OFF** = stock behaviour.
- Apply only to the hero's own auto-casted skills:
  - Rank-first order `actBoss` > `boss` > `champion` > `normal`; within the highest rank present in range, nearest-first; fall back to nearest normal when no elite/boss is in range.
  - Patch the shared nearest-enemy helpers (web: `fn3054`, melee reach `fn1527`) and bias the densest-pack picker (`fn472`) toward packs containing elites/bosses so AoE/ground skills do not still land on trash.
  - Extra projectiles fill highest-rank targets first, then nearest eligible monsters.
  - Mercenary, summon, Hydra and monster targeting unchanged; utility/movement skills keep the pack picker.
- Toggle OFF must be byte-for-byte stock: same calls, same RNG draws, identical world checksums.

### 8.3 Online verification, run records and leaderboard policy

- Nobody plays offline in practice, so an offline-only toggle is not enough. Every online run is re-simulated from its input log: the stock replay kit (`extracted/desktop/dist/replay-kit`, build `20261224.1`) compares world checkpoints, and a toggle-ON run diverges from the stock simulation.
- Required for toggle-ON: a **fork replay kit** — the same targeting change in kit modules (`/src/game/combat.ts`: `isTarget`, `nearestEnemies`, `enemiesWithin`, `randomEnemies`; class melee modules; `Game.ts` start/command handling), repacked `modules.json.gz`, fork kit build so `simulationOf(job.build) === kit.build`, updated `kit.lock.json` in both repos via `d2-private-server/bin/sync-replay-kit.mjs`, mirrored to `vendor/replay-kit`, and the kit pack registered in the private server's `replay_kits` table (no registration script exists yet; `GET /v1/replays/kit/:build` serves it).
- Run record: add targeting mode to the run `start` header (precedent: `autoStats`, `endPull`), seed it into the kit's storage at replay boot, and log mid-run toggles as commands (precedent: `autoStatsOn`, `endPullOn`). The server needs a run-record field (schema migration + API + leaderboard/stats read).
- **Leaderboard policy (decided 2026-12-26):** toggle-ON runs stay on the same board; targeting mode is recorded on the run for stats only. No separate category.
- Release gate: fork kit with toggle OFF must reproduce the stock kit's verdict/checksums on the same job; a real toggle-ON online run must pass lease, adjudication and server verification.

### 8.4 Effort estimate

~**4–6 focused days** across `d2-survivors-web` and `d2-private-server`, plus a coordinated deploy (the kit/build identity bump makes this a fork release, not a hot patch):

| Scope | Effort |
|---|---:|
| Targeting patch in the web bundle (`fn3054` / `fn1527` / `fn472`, hero-only gating, OFF = stock) | 0.5–1 day |
| GAME OPTIONS row, label/hint, `d2s:target-elites` persistence | 0.25–0.5 day |
| Anchor-checked transform tests, `REQUIRED_GAME_PATCHES`, browser smoke | 0.5 day |
| Fork replay kit (combat/melee patches, start/command seeding), repack, lock + sync | 1.5–2 days |
| Run-record field + private-server schema/API/stats | 0.5–1 day |
| Kit registration, build bump, deploy, OFF-parity + ON end-to-end checks | 0.5–1 day |

An offline-only version without the fork kit is ~1.5–2 days, but would not rank and is not worth shipping alone.

### 8.5 Guardrails and open points

- Do not change mercenary, summon, Hydra or monster targeting.
- Do not let toggle-ON alter the stock-offline or OFF path; the OFF golden check is the release gate.
- No separate leaderboard; record the mode for stats only.
- Open: default ON or OFF; whether “elites” means act bosses + bosses (uniques) + champions and how they rank against each other; whether AoE/ground/utility skills get the same bias; whether it ships before or after the Phase 1–2 roadmap.

## 9. Suggested rollout phases

### Phase 1 — Fix the on-ramp and break the T2000 wall

- Amazon and Paladin high-Terror scaling fixes (§3), plus the other class-specific buffs in §11, enough to comfortably reach T1000.
- Apocrypha pages I–II (T1000/T2000): Attunement backbone, first verses, Training Ground dummy cap increase, cap raise to 10,000+.
- Positioning baseline: facing/flank, first telegraphs on elites/bosses.
- Validation: ladder T100–T2000, Training Ground at 0/+8/+16 skills; newcomer tiers unchanged.

### Phase 2 — Depth, endless mode, and long-term spine

- Apocrypha pages III–X, batched; Page X capstone.
- **Infinite Infernal Siege:** single persistent arena, auto waves/boss waves every 10, no portals, no gate-fall, pause-menu End Run; Burning Aether auto-bank and camp shop; automatic milestone essence/Page unlocks; separate infinite records/cosmetics.
- Universal Dodge + geometry positional rules.
- Horadric Cube first recipes (Set conversion, Rainbow Facet, curated power extraction) plus Terror Gems.
- Helltide event/Terror affix and Terror Whispers.

### Phase 3 — Expansion and meta

- Mercenary Reinforcement.
- Optional gem/glyph upgrade attempts at Infinite Infernal boss waves once gems exist.
- D4 War Plans-style route planner, Echo Runs, and further verse batches as needed.
- Optional capstone: T10,000+ progression beyond Page X if the cap is raised further.
- Optional, not yet scheduled: elite-priority auto-targeting toggle (§8) — ~4–6 focused days across the client, fork replay kit and private server.

## 10. Implementation constraints and validation

### Existing architecture rules

- Game files are never committed or served from this repo. Client source lives in gitignored `work/deminified/web` produced by `tools/deminify`.
- Never hand-edit `work/deminified/web` or `work/build/web`. Patches are anchor-checked transforms in `tools/browser/lib/transform.mjs`, shared by `tools/browser/serve.mjs` and `tools/browser/lib/build-web.mjs`.
- Add one required patch ID per touched chunk to `REQUIRED_GAME_PATCHES`; unit-test exact output and missing/duplicate anchor failures in `tools/browser/test/transform.test.mjs`; update `tools/browser/test/build-web.test.mjs` fixtures and assertions.
- Static balance anchors in current build:
  - `work/deminified/web/assets/itemArt-C5cx-gsN.js` — skills, passives, auras, cooldowns, damage formulas.
  - `work/deminified/web/assets/Game-wfSlMRf4.js` — mana/base tables where applicable.
  - `work/deminified/web/assets/saveTransfer-CZCs44Xq.js` — starting Str/Dex/Vit/En (duplicated with `itemArt` vitality table; patch both if base attributes change).
  - Line numbers will move on upstream updates; anchor against semantic blocks and fail loudly.
- Avoid shared hooks unless explicitly class-gated:
  - `set173` FCR caps: add Paladin/Amazon class-scoped only; do not touch global curve.
  - `fn1618`/`fn3042` Static Field, `item_skillonhit`, mercenary tables: shared with other classes; use class-owned riders instead.
  - `fn778.blow`: shared with Necromancer Revive; keep global intact, put Conversion tier scaling inside Paladin code.
  - `AMe` Assassin double-dip: class-gated; do not copy to Amazon/Paladin.
  - Paladin auras (all 20) are item-grantable and six are on Desert Mercenary; avoid raw shared aura base/radius buffs unless source-gated.

### Replay, server and cache concerns

- Replay kit embeds separate TypeScript copies of game logic (`extracted/desktop/dist/replay-kit/modules.json.gz`; `/src/game/classes/amazon.ts`, `paladin.ts`, etc.). Any balance/system change that affects verified runs needs a matching fork replay kit before online verification is enabled. The elite-targeting toggle (§8.3) is the worked example of that path.
- Online requires client fork build to equal the server's accepted build; coordinate accepted build ID with the private server.
- Hashed `/assets/*.js` files are served with long-lived immutable cache headers. Transformed bytes under unchanged stock hash need cache-busting strategy (new build/project/domain) as well as a version bump.
- Ladder rules: buff-only releases do not expire old runs; balance releases that make heroes weaker cause old runs to expire after ~2 hours. Prefer buff-only builds for this roadmap; if a nerf is needed (e.g. isolated outlier pass), ship separately and account for run expiry.
- Offline and online saves are separate. New persistent systems (verses, Cube unlocks, gem levels, Helltide currency) need explicit save schema, migration, offline handling and online server validation.

### Documentation and localization

- Fork changelog needs an entry for each shipped phase. Stock `changelog.json` and wiki are static upstream files; either label stock wiki as upstream or add a fork-owned balance/Roadmap page rather than hand-editing generated wiki HTML.
- New UI/rule text needs English, Korean, Simplified Chinese, Traditional Chinese (at minimum short template-driven strings).
- Update `docs/game-inventory` only if it is intended to describe the fork rather than stock build `20261222.1`.

### Validation checklist

- Training Ground: normal + boss dummies at unlocked tiers; 0/+8/+16 skills; low/mid/high weapon tiers; element-immune dummies; keep-result A/B compare.
- Ladder: T100/T500/T1000/T1500/T2000 clear counts, medians and top-10 averages per class; population share; watch for new outlier builds.
- Newcomer guard: Normal/Nightmare/Hell and Terror below 1000 unchanged; no Apocrypha UI spam or power below 1000.
- Positioning: touch, keyboard, controller and replay determinism for Dodge/facing/telegraphs.
- Infinite Infernal Siege: zero portal interactions from entry through multi-hour run; boss waves auto-advance; End Run/death banking; Aether/Gifts/milestones/records persist; Hardcore closure; offline and online replay verified.
- Performance: 3× field density at T1000+ with new visual telegraphs/riders; long-run boon/entity/Aether growth bounded.

## 11. Buff-only class balance guarantee and remaining caps

> **Raise weaker characters without making any existing character weaker.**

This is the controlling balance rule for the whole roadmap. Every existing
character must be at least as strong after a patch as before it. Successful
Druid, Necromancer and other high-tier packages establish a viability ceiling to
raise other classes toward, not a target to reduce.

### 11.1 Zero-downgrade guarantees

- Keep Revive, Static Field, Crushing Blow and monster inheritance intact.
- Keep all-held-wereform/Lycanthropy bonuses and successful high-life Druids intact.
- Keep mercenary damage/support, Mosaic and existing charge/finisher interactions intact.
- Keep current skill/passive levels, attributes, cooldowns, item rolls, ethereal state,
  tempers and Hellforge results intact. No forced re-gear or respec.
- Add new damage as a positive final effect — for example `old × (1 + bonus)` — or an
  additional bounded echo/trigger. Never lower an existing coefficient to pay for it.
- Do not lower existing essence payouts, item rates or successful classes' farming
  efficiency to slow their lead. Add catch-up routes for weaker characters instead.
- Buff-only releases do not expire old runs. Personal progression and prior records
  remain intact; any separate board reset for the new Apocrypha remains an explicit
  open decision, not a hidden character downgrade.

The new Cube, Facets and Apocrypha are longer-term build channels. They must not hide
a subtraction from an existing skill or item, and weaker classes still need immediate
additive fixes that work before another rare drop or grind.

### 11.2 Fresh leaderboard evidence and bounds

A separate public top-20 aggregate was inspected at `2026-12-26T01:35:03.796Z`,
including public verified run snapshots. These complement rather than replace the
pooled 2026-12-24 evidence in §2. They describe particular successful clears, not a
controlled absolute ceiling or the median player's power.

| Class | Analyzed tier | Recorded evidence | Targeted buff direction |
|---|---:|---|---|
| Amazon | 1,653 | Mercenary 34.5%; 15.79B sheet damage and very high +skills | Personal bow/evolution and isolated-boss output; applies alongside §3.1 |
| Assassin | 1,806 | Class-driven output; Mosaic used by all 20 | Current-build charge-cycle options, without weakening Mosaic |
| Barbarian | 1,727 | **5.7k life despite 75% Damage Reduced** | Effective hits survived and Strength-compatible EHP |
| Druid | 2,123 | 142.7k life; Shock Wave 62.8%, gear Static Field 35.6% | Preserve; reference for viable life/output |
| Necromancer | 2,036 verified | Revive 88.8%, mercenary 10.7% | Preserve Revive; optional direct-caster improvements only |
| Paladin | 1,895 | Mercenary 38.5%; top-20 median 1,135.5 | Hammer scaling beyond one exceptional account; alongside §3.2 |
| Sorceress | 1,831 | **Static Field 49.9% + mercenary 43.8%**; 18% fire/lightning res | Personal spell conversion and Sunder-penalty relief |
| Warlock | 1,852 | Mixed personal/mercenary/Static output; newest class | Fresh current-build data, then targeted additive conversion if needed |

A Necromancer banner at 2,056 was pending verification at review time, so the verified
2,036 snapshot is used above. The Assassin record uses `20261211.1` and predates the
Thunderclap doubling fix; it cannot size a current patch and that exploit must not be
restored. The other inspected records span `20261217.2` through `20261224.1`.

### 11.3 Remaining class proposals

#### Sorceress — personal spells plus Sunder survival

- Add bounded post-cap conversion to direct-cast skills: a capped final multiplier,
  cooldown-limited echo or comparable positive effect once ordinary skill/recharge
  limits have been reached. Existing primary casts, Static Field and mercenary code
  remain unchanged.
- Measure the new personal boss time-to-kill with Static and mercenary disabled only
  in a test copy. Their live contribution is not reduced.
- Add a **shared Sunder defensive-penalty budget** or reduce stacking self-resistance
  penalties. In the inspected Sorceress clear, Flame Rift and Crack of the Heavens each
  imposed −70 to the corresponding self-resistance, leaving 18% fire and lightning
  resistance. Charm slots already impose an opportunity cost.

#### Barbarian — effective hits survived

- Add a bounded EHP route compatible with Strength/offense investment, so melee
  viability does not require abandoning that identity for another class's life engine.
- Add **spike protection** such as a rechargeable barrier or post-mitigation
  short-window guard. This should create time for life steal without reducing any
  resistance, avoidance or Damage Reduced value.
- The inspected 67.4 life/s is already ~1.18% of his life per second versus the Druid's
  ~1.0% and Assassin's ~1.04%. The target is life pool and effective hits survived, not
  a blanket regeneration multiplier. Whirling Axes, Double Throw, Frenzy and Static
  remain intact; add attack scaling separately if still required.

#### Assassin — current charge-cycle measurement

- Gather current-build clears after the Thunderclap fix before choosing a magnitude.
- If needed, add native charge generation/retention or a positive post-cap finisher
  route so Mosaic is a choice rather than the only viable answer. Do not reduce Mosaic
  or restore the old doubling bug.
- Improve underused trap/martial branches only through additive scaling supported by
  measured results.

#### Warlock and strong reference builds

- Warlock receives the same positive-only conversion treatment if current-build
  evidence confirms a hard cap, without weakening Hex, sigils, bound demons or its
  Static/mercenary package. Its recent introduction makes larger samples important.
- Druid and Necromancer remain unchanged at their successful baseline. Optional buffs
  to underused alternative builds are permitted, never a reduction to Revive, Static,
  Shock Wave, wereform stacking or other currently working kit.

### 11.4 Catch-up without making current rewards worse

- Add class-appropriate caches or first-clear bonuses at tiers that each weaker class
  can actually clear. Target its specific crafting bottleneck rather than requiring a
  stronger alt to provide the only practical income.
- Add per-item/per-stage Temper failure protection so a bad-luck sequence has a finite
  cost. Existing payouts, item rolls and Hellforge results are not taken away.
- Offer a free build reset after major balance generations without replacing or
  downgrading the previous loadout unless the player explicitly changes it.

### 11.5 Buff verification

- Use the same current ruleset, gear snapshot, act and affix seed. Extend the existing
  Training Ground to an exact T2,000 damaging boss for time-to-kill and time-to-death.
- Independently toggle mercenary, Static, Revive, item procs, Sunder and wereform
  stacking **only in test copies** to identify which personal engine needs help.
- Test an ordinary successful build as well as an exceptional crafted build. An
  Amazon/Paladin improvement that works only for a single outlier has not fixed the
  class's accessible ceiling.
- Re-run strong reference characters and assert unchanged original stats, item data and
  interactions. They may get stronger through shared positive changes, never weaker.
- Success means multiple viable routes through the timer and survival check, not the
  same tooltip DPS on every class.

## 12. Open decisions

1. **Apocrypha scope:** per class (proposed, like Tools of the Trade) vs save-wide. Per-class means each class must clear T1000 itself; save-wide accelerates alts.
2. **Verse count and release cadence:** 80 total verses (one per class per page) is a substantial content commitment. Start pages I–II; decide whether later pages carry one or more verses per class.
3. **Attunement tuning:** exact slope/cap (proposed 1.0068/tier for 1,000 tiers), whether each page should have an immediate unlock bump, and whether bosses need a small extra clause.
4. **Tier cap:** raise 9,999 to exactly 10,000, or higher (11,000+/uncap) so Page X's Attunement has room; coordinate with ladder/server validation and big-number formatting.
5. **Positioning numbers:** front-arc angle, flank damage bonuses, monster turn rates, telegraph wind-ups, Dodge charges/i-frames/bindings, and whether Normal should skip most telegraphs.
6. **D3/D4 import scope and order:** confirm Cube + Terror Gems first, then Helltide/Whispers; decide Helltide as event vs Terror affix; decide Legendary Gem socket model (weapon/armour sockets vs Cube/relic slot); decide how much of Kanai-style extraction is allowed.
7. **Mode interaction:** how Mercenary Reinforcement, Helltide, Whispers and Siege additions are gated (T1000+ Apocrypha pages, Set Trials, or separate unlock doors) without creating too many parallel XPs/currencies.
8. **Infinite Infernal Siege tuning:** exact Burning Aether gain rates, gift prices, milestone bundle sizes, survival/streak multiplier, boss-wave cadence (every 10 waves), time-to-tier curve beyond 30 minutes, long-run boon/replay caps, and whether key-holder bosses auto-grant keys directly.
9. **Ladder reset:** whether the Apocrypha release should reset boards given retroactive Attunement jumps for existing high-tier saves.
10. **Future 10,000+ expansion:** sustain Page X's band, verse unlock cadence beyond Page X, and whether Apocrypha becomes the permanent account-wide endgame progression layer.
11. **Elite-priority targeting toggle:** whether to build it at all (currently estimate-only, §8), default ON or OFF, whether AoE/ground pack selection gets the same bias, and whether the fork replay kit ships with the next game update. Leaderboard policy is settled: same board, targeting mode recorded on runs for stats.

## 13. References

- `README.md` — browser fork ground rules, build/deploy layout.
- `tools/browser/lib/transform.mjs`, `tools/browser/lib/build-web.mjs`, `tools/browser/test/transform.test.mjs`, `tools/browser/test/build-web.test.mjs` — transform/patch architecture and tests.
- `docs/game-inventory/01-modes-progression-endgame.md`, `02-classes-skills-combat.md`, `03-items-gear-crafting.md`, `04-camp-economy-quests-mercs.md`, `05-world-monsters-ux-events.md`, `06-platform-online-tech.md` — stock content inventory used for system mapping (stock build `20261222.1`).
- `docs/superpowers/specs/2026-12-24-set-trials-design.md` — existing Set Trials design, D3 set-dungeon deferral, Horadric Cube/Rainbow Facet hook.
- `work/deminified/web/assets/itemArt-C5cx-gsN.js`, `work/deminified/web/assets/Game-wfSlMRf4.js`, `work/deminified/web/assets/saveTransfer-CZCs44Xq.js`, `work/deminified/web/changelog.json` — stock game formulas/data used for numeric proposals (gitignored local files).
- `work/deminified/web/assets/itemArt-B-9yAROa.js` (`fn3054` / `fn1527` / `fn472` targeting helpers, `DZe` auto-cast loop), `screens-CjUjqLQX.js` (GAME OPTIONS rows), `saveTransfer-CFljVEc5.js` (option persistence pattern) — build `20261224.1` targeting/options anchors used for §8 (gitignored local files; names and line numbers move on updates).
- `extracted/desktop/dist/replay-kit/tools/replay/worker.mjs`, `extracted/desktop/dist/replay-kit/modules.json.gz` — replay job/checkpoint verification and embedded TS game modules (build `20261224.1`, gitignored local files); `d2-private-server/src/replay/{verify,job,warm-worker}.mjs`, `d2-private-server/bin/sync-replay-kit.mjs` — server-side replay verification, job build field, warm-worker build check and fork-kit sync used for the §8.3–§8.4 estimate.
- External D3/D4 references consulted for system concepts only: D3 Adventure Mode, Greater Rifts, Kanai's Cube, Legendary Gems, Set Dungeons, Paragon; D4 Helltide, Tree of Whispers, Nightmare Dungeons, The Pit, Infernal Hordes, Mercenaries, Runewords, Codex of Power/Aspects, War Plans, Evade, Lord of Hatred Horadric Cube.
- Public ladder API snapshots on 2026-12-24 (pooled class/tier evidence in §2) and 2026-12-26 (top-20 aggregate and successful-run character/damage snapshots in §11); not repo-local data.
- [Public leaderboard](https://d2survivors.lol/leaderboards/) and [patch notes](https://d2survivors.lol/patch-notes/) — live evidence references; historical records may use different builds and pending banners are not verified clears.

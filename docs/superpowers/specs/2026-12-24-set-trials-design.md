# Set Trials — design

Status: draft v1 (2026-12-24). Game content design for D2 Survivors.

## 1. Intent and the why

The game ships every Diablo II set (32 sets, 127 items), plus Diablo II: Resurrected's
Bane's Garments and the Warlock's Horazon's Splendor. Sets drop, roll green bonuses,
complete at full set, and are tracked in the stash's Uniques tab. But no endgame
activity asks the player to *wear* a set as a goal in itself.

**Set Trials** turn each set into a short, rule-bent challenge run that can only be
entered wearing the complete set. A trial is 3 waves plus a Warden (boss), 2–4 minutes,
fought in an existing area with existing monsters. The set is the build and the theme:
the trial's one Rule changes how the fight plays to match the set's fantasy.

Why this and why now:

- **Sets are the largest untapped content pool.** 34+ sets, all with names, themes and
  bonuses already in the game files. Trials give collecting and wearing them a
  destination without adding new items, monsters or areas.
- **It fills a play-shape hole.** Terror tiers are the scaling horde. The Siege is the
  long clock run with boons. Ubers are the key/organ boss chain. Tools of the Trade is
  the card draft that makes a crafted item. None is a short, authored, skill-expression
  challenge where the constraint is the point.
- **It ties existing systems together.** Full sets, Cain, the waypoint, save records,
  titles, the camp, the leaderboards and the planned Horadric Cube / Rainbow Facet all
  gain a new loop. Set Seals become the Cube's endgame jewel fuel.
- **It is mostly data authoring.** One rule engine with a small set of primitives, one
  template per trial, and batches of content after a first batch of ten.

## 2. Goals, non-goals, anti-goals

**Goals**

- Every set (all 32 D2 sets + Bane's Garments + Horazon's Splendor) is the key to its
  own trial, unlocked save-wide by bringing the full set to Cain.
- A trial is a distinct 2–4 minute experience: one Rule tied to the set, one Warden,
  one optional Deed, one Trial Boon that makes its band's baseline reachable.
- First-clears pay currency, a Set Seal, a title and a small camp cosmetic. Deeds and
  per-set fastest times give repeat play. Nothing permanent raises power.
- Enterable from the camp waypoint with the class's banked hero and mercenary, using
  existing save, replay verification, board and input conventions.

**Non-goals**

- No new monster models, zones, item art or skills; the trial reuses existing areas,
  monsters, bosses, skills and effects. New art is limited to UI glyphs/badges.
- No permanent stat, skill or gear power from trials; no trial-exclusive item needed
  for Terror, The Siege, ubers or Tools of the Trade.
- No XP, gold or item drops inside a trial; no new gold/experience faucet.
- No replacement of Terror tiers, The Siege or ubers; trials are another waypoint door.
- No live multiplayer, trading or new social system.

**Anti-goals**

- A trial that plays like a short Terror tier with a checklist has failed.
- Completing all sets must never be required for a core reward or progression step.
- Low-level sets must not become mandatory best-in-slot endgame gear through their Boon.
- No grind wall: a trial's first clear should be won by a player at that band with the
  set on, not by repeating it fifty times.

## 3. Constraints

- **Existing game content rules.** Everything reuses D2 Survivors' systems: the banked
  hero per class, mercenary, full-set green lines and set bonuses, item sockets, skill
  and monster systems, wave spawning, super uniques/act bosses, save records, titles,
  replay verification and boards. The client is proprietary; implementation lands in
  the game client (upstream/fork), not in this repo's browser tooling.
- **Saves.** Softcore and Hardcore are separate saves with separate records; everything
  below is per save. Softcore and Hardcore boards are separate, as for Terror tiers.
- **Online.** Offline play works against the offline save. Trials appear on boards only
  for online runs that pass the existing replay verification and build match; offline
  times and offline exploit concerns follow the same rules as other boards.
- **Localization.** New UI and rule text must be translatable in the game's four
  languages (English, Korean, Simplified Chinese, Traditional Chinese). Rule and Deed
  lines stay short and template-driven.
- **Input.** Keyboard/mouse, touch and controller: the Trials tab and entry flow use
  existing waypoint/camp navigation patterns.
- **No game files here.** This repo holds the design only; no proprietary assets.

## 4. Approaches considered

**A. Authored short trials — chosen.** Three waves plus a Warden, one Rule primitive and
one Deed per set, in an existing area. Distinct from every existing mode, cheap in
assets, and authoring stays data-shaped. Cost: each trial needs a few authored choices
(area, packs, rule, Warden, Boon, Deed).

**B. Reskin Terror tiers with set-locked gear — rejected.** Reuse the 9-wave tier
generator and lock gear to the full set. Cheapest, but it reads as "another Terror
tier"; no set identity, no new play, and masks the difference between sets in stats
alone.

**C. Puzzle rooms (D3 set-dungeon style) — deferred.** Objective-only encounters
(escort, kill order, survive-the-zone) with little or no horde. Strong identity, but
needs several new encounter mechanics and much heavier authoring; risks failing on the
engine's strengths (the horde). Revisit after a trial rule set exists.

**Rollout.** Launch with a first batch of **ten** sets: all eight class sets (M'avina's
Battle Hymn, Immortal King, Griswold's Legacy, Tal Rasha's Wrappings, Trang-Oul's
Avatar, Aldur's Watchtower, Natalya's Odium, Horazon's Splendor), plus Sigon's Complete
Steel (the starter classic) and Cow King's Leathers. Remaining sets follow in batches
built from the same template and shared Rule primitives.

**Deferred stretch:** *Trial Mastery* — replaying a cleared trial at the hero's open
Terror tier, with the set's Boon scaling to the tier, for a per-set depth board. Not in
the first cut; the data template must leave room for it.

## 5. The design

### 5.1 Unlocking and entering

1. Wear every piece of a set at once on a hero and click **Cain** in the camp.
2. Cain adds that set's trial to the **TRIALS** tab of the waypoint and records the set
   as unlocked for the save, for both Softcore and Hardcore's own records (each save
   unlocks its own). All pieces must be worn at once; stash possession alone does not
   unlock. A hero whose stash/inventory holds the full set gets the existing gear-set
   loadout as the quick way to wear it.
3. The waypoint's **TRIALS** tab lists unlocked trials (locked ones show their set's
   pieces or "Bring the full set to Cain"). Each row: set name, band, Rule name, Warden,
   cleared/Deed marks, best time, title/cosmetic status.
4. Starting a trial uses the class's banked hero exactly as equipped and his mercenary.
   Entry checks only that the complete set is worn in the active weapon set; there is no
   hero-level requirement.
5. **Gear is locked for the trial.** Worn equipment and weapon swap cannot be changed
   inside; the Charms window is as carried at entry and cannot be edited; the mercenary
   keeps his own gear and cannot be re-geared inside. Inventory/stash are unavailable
   during the trial. The set is the build.

The trial ends when the Warden falls (clear), the hero dies (fail), or the player
leaves. Leaving or dying returns to camp; a failed trial keeps the gear and save.
Charsi sells no Resurrect inside a trial, and the hero's Resurrects cannot be used
there. In Hardcore, dying in a trial kills the hero permanently, as any Hardcore run;
the entry confirmation says so.

### 5.2 Bands and the Trial Boon

Each set has one **authored band field**, defaulted from its data (highest required
level of its pieces; thresholds tunable) and overridable where the set's fantasy calls
for it — e.g. Cow King's Leathers is authored as Band III despite its low required
level:

- **Band I — starter/mid sets** (e.g. Sigon's, Angelic, Tancred's): Normal-era difficulty.
- **Band II — mid/exceptional sets** (e.g. Hwanin's, Naj's, Sazabi's): Nightmare-era.
- **Band III — elite/class sets** (the class sets, Cow King's, The Disciple, Bane's):
  Hell/Terror-era; the competitive endgame tier.

A band sets the trial's monster level, damage and life (fixed per trial, not scaling
with the hero's open Terror tier). A hero's own level and skills are not normalized.
Low bands are approachable collection content for any developed hero; band III is where
fast times mean something.

**Trial Boon:** each trial defines a small fixed bundle of run-only bonuses printed on
its card (like the Siege's boons, locked and pre-chosen, not drafted). Its job is to
lift the set's own theme to its band's baseline and make its Rule playable — never to
leave the trial. Examples: Sigon's gets life, block chance and crushing blow so its
Band I trial feels like a line-holder; a caster set gets cast speed and mana cost so
its Rule's element rotation is not starved. Boons never modify the actual item, so an
item's rolled lines and tempers remain what they are everywhere else.

### 5.3 Run structure

- **One existing D2 area** per trial (chosen from the set's lore or era; e.g. the
  Rogue gate for Sigon's, the Arreat Summit for Immortal King, a forge floor for
  Griswold's, the cow pasture for Cow King's).
- **Three waves** of themed packs from the existing monster roster, spawning at the
  screen edges in batches as Terror waves do. A wave starts once it has fully arrived
  and at most 40% of it still stands, or a per-wave cap passes (e.g. 45 seconds). The
  Warden arrives once wave three resolves; a banner announces it.
- **The Warden** is an existing super unique or act boss appropriate to the set,
  scaled to the band (no new models). The trial ends when it falls.
- **No drops, no XP, no gold, no lootable objects** inside. The hero enters with the
  belt as carried; no refills or shrines unless a Rule says so.
- **Trial clock:** time from the first wave arriving to the Warden's fall. It pauses in
  menus and cards as the run clock does. This is the board time.
- **One Rule**, active from the first wave through the Warden fight; **one Deed**, an
  optional mastery condition tracked for the attempt and shown on the clear screen and
  boards.
- **Friendly sources:** unless a Rule says otherwise, a Rule applies to all friendly
  damage and kills — hero, mercenary and summons alike.
- **Wave's end** means the moment the next wave starts, or the Warden arrives after
  wave three; Deed checks that depend on a wave's end use that moment.

### 5.4 Rules and Deeds — first batch examples

Rules are built from a small shared rule engine (see 5.6), not scripted per trial.
The table is **replaceable sketches, not binding**: a builder may swap any Rule or Deed
for one built from the shared primitives, especially where a sketch would need a new
mechanic. Numbers, packs, Warden and areas are left to the builder.

| Set (band) | Trial & Rule | Warden | Deed |
|---|---|---|---|
| Sigon's Complete Steel (I) | **Trial of the Rogue Gate** — monsters stream at a gate with its own life bar; if it falls the trial fails. | A Rogue captain pack, then a super unique archer. | Clear without the gate dropping below half. |
| Cow King's Leathers (III) | **Trial of the Moo** — cows stampede toward a portal and keep coming through the Warden fight; each cow that reaches it heals the Warden. | The Cow King. | Clear with no cow reaching the portal. |
| M'avina's Battle Hymn (III) | **Trial of the Frozen Vale** — only kills on frozen enemies shatter; a shatter chain spreads freeze to nearby monsters. | A cold-themed super unique / act boss. | Shatter twenty frozen monsters in one chain. |
| Immortal King (III) | **Trial of the Ancients** — no potions drop; the Warden fights in three increasingly enraged aspects. | One of the Ancients (or a super unique), three phases. | Clear without a potion. |
| Griswold's Legacy (III) | **Trial of the Smith** — lava pools split the arena; the Warden calls forge spirits in waves. | The Smith (scaled). | Clear without stepping in lava. |
| Tal Rasha's Wrappings (III) | **Trial of the Elements** — packs carry one elemental immunity that rotates on a timer; the Warden cycles its immunity too, and an immune element deals no damage. | A Council member (scaled). | Kill the Warden within one immunity window. |
| Natalya's Odium (III) | **Trial of the Claw** — marked targets appear; only marked targets can be damaged, and traps/martial arts mark on hit. | A super unique assassin-type (e.g. a scaled act boss). | No marked target is alive when a wave ends. |
| Trang-Oul's Avatar (III) | **Trial of the Dragon** — the vampire form is permanent; enemy undead keep rising and only fire damage (from any friendly source) hurts them. | A scaled act boss (e.g. Diablo or a super unique dragon). | Kill the Warden with no other monster alive. |
| Aldur's Watchtower (III) | **Trial of the Grove** — nature only: elemental damage outside summon/plant effects is greatly reduced, and waves include beast packs. | A scaled act boss (e.g. Baal) or super unique. | Clear without a summon dying. |
| Horazon's Splendor (III) | **Trial of the Grimoire** — elites slain are bound and fight for the hero for the rest of the trial, up to three (a new bind replaces the oldest). | A scaled act boss or super unique caster. | The Warden falls with three bound demons alive. |

The rest of the sets draw on the same primitives: element rotations, restricted damage
sources, zone defense, marked targets, tether/aura zones, timed shrines, Warden phases,
shifting immunities, and summon/form rules. Each set gets the Rule its fantasy implies.

### 5.5 Rewards and progression

- **First clear (per save):**
  - **Trial Cache** — band-appropriate currency, paid once: Band I gold + Charged
    Essence of Hatred; Band II adds Larzuk's Essence; Band III adds Burning Essence of
    Terror and Festering Essence of Destruction. Amounts tuned with the plan.
  - **Set Seal** — the set is marked cleared and the save's seals earned and unspent
    both go up by 1: earned is the lifetime count of cleared sets, unspent is the
    spendable count shown beside the keys/essences in the inventory. Shared by every
    hero of the save; Softcore and Hardcore saves keep their own. Each set grants one
    Seal per save, ever. The trial stays cleared and repeatable.
  - **Title** — one per set, drawn from its theme (e.g. "Warden of the Elements" for Tal
    Rasha's), shown with existing title presentation.
  - **Camp cosmetic** — one small light-art unlock per set: a camp banner/pennant it
    chooses from a small palette, or an added glow colour. Builder picks the lightest
    option that reads.
- **Deed** — a badge on the trial row, clear screen and board entry, plus a small
  one-time extra cache (essences). No power.
- **Repeat clears** — no cache; the attempt can set the per-set best time.
- **Horadric Cube hook:** Seals are the Cube's endgame jewel ingredient. Interface this
  doc fixes: an unspent Seal can be spent in Cube recipes; each trial's data row names
  its `facetElement` (authored where the set has no canonical element) for the proposed
  recipe *1 unspent Seal + 1 rare jewel + 1 Festering Essence of Destruction → Rainbow
  Facet of that element*. Spending a Seal lowers unspent only, never earned or the
  cleared flag. If the Cube ships later, Seals still record completion.
- **Boards:** a **Trials** tab on the camp's book and the website ladder: per-set
  fastest clear time, Deeds shown, Softcore and Hardcore apart, plus a save's cleared
  sets / Seals total. Online runs rank only through the existing verified replay path.

### 5.6 Rule engine, data template and rollout

- **Rule primitives** are shared, parameterized behaviours (element immunity cycle,
  restricted damage source, zone defense, marked target, Warden phases, tether/aura,
  summon/form rule, shatter chain, bind-on-kill). Each trial references one rule id and
  its parameters. Adding a set usually means a data row, not new code; a new idea gets a
  new primitive only when no existing one fits.
- **A trial's data row:** `{setId, band, area, wavePacks[3], ruleId + params, wardenId
  + scale, boonBundle, title, cosmetic, cache, deed, facetElement}`. `band` defaults
  from the set's data but is stored per trial so it can be overridden. Everything else
  — entry rules, clock, cache payment, Seal, record, board entry, UI text — comes from
  the shared mode.
- **Batches:** Batch 1 is the ten sets in 5.4; Batch 2 onward covers the remaining D2
  sets (starter sets first as Band I onboarding, then mid sets, then the remaining elite
  and D2R sets) using the same template and rule primitives.
- **Save records per save:** unlocked sets, cleared sets (per set), Deed flags, seals
  earned (lifetime), seals unspent (spendable), best time per set (Softcore and
  Hardcore saves each hold their own). A later re-spend cannot change earned or cleared.

### 5.7 What the player sees

A new **TRIALS** tab beside the waypoint's act tabs opens a list of set cards. A card
reads, for example:

```
Tal Rasha's Wrappings · Band III
Trial of the Elements
Rule: packs rotate elemental immunity; match the element to break them.
Warden: Council member        Deed: three elements in one fight
Best: 02:41 (Hardcore: —)     Cleared · Seal earned
```

Starting it shows the same entry confirmation the waypoint rows use, including the
Hardcore warning when relevant, then the trial loads into its area with a small badge
for the Rule and the Deed tracker on the HUD. The clear screen shows time, Deed, cache,
Seal and title; the waypoint row and the board update.

## 6. Calls made in this doc

The conversation left these to me; correct any before the plan:

- Approach A (authored 3-wave trials), first batch of ten, rest in batches with shared
  rule primitives; Trial Mastery as a deferred stretch. The Batch 1 Rule/Deed sketches
  are replaceable examples; any that would need a new mechanic may be swapped for an
  existing primitive.
- Band is a stored per-trial field, defaulted from the set's data by highest required
  level and overridable per set (Cow King's Leathers is Band III); hero level and
  skills are not normalized; entry requires only the full set worn.
- Gear locked in the trial; charms carried and locked; mercenary allowed with his own
  gear; no Resurrect and no potions/shrines except as a Rule provides. Rules apply to
  all friendly damage and kills (hero, mercenary, summons) unless stated otherwise, and
  stay active through the Warden fight; a wave's end is the next wave starting or the
  Warden arriving.
- No drops/XP/gold; first clear pays a band cache, one Seal, a title and a light camp
  cosmetic; Deeds pay a small extra cache and a badge; no permanent power.
- Seals track earned (lifetime, = cleared sets) and unspent (spendable) counts; Cube
  recipes spend unspent only and use each trial's authored `facetElement`.
- Boards are per-set best time plus cleared/Deed counts, Softcore and Hardcore apart;
  online runs verified through the existing replay path.

## 7. Left to the builder

- Exact area, wave packs, Warden, boon numbers, cache amounts and band thresholds, per
  trial in Batch 1.
- Rule primitive implementation hooks and how rules flag damage/kills/objects in the
  client; how the gear lock, clock and entry check hook into the run start.
- Save schema and version migration for the new records; localization keys for four
  languages; board/API entry shape and the Trials tab UI.
- Confirming online replay eligibility and anti-cheat for trial runs, and the Hardcore
  entry confirmation text.
- Tuning pass for Band I playability with each starter set wearing only its set, and
  for Band III times.

# Audit: why players skip some skill modifiers, 2026-10-26

HOR-3455. Every skill has up to three modifier options (HOR-2581), and since HOR-3048 every leaderboard run records the option on each skill it holds. On 26 Oct the live statistics showed 74% of skill slots running no option, several options with 0-30 runs, and options whose runs reach lower Terror tiers than the skill's other runs. This record says why, option by option, with the numbers. It changes no code and files no ticket: the bugs below wait for the owner's approval as tickets.

**Sources:**
- **The live statistics:** `GET https://d2survivors.example/api/leaderboard/stats?flagged=hide`, generated 26 Oct 15:22 UTC, `mods` (`src/leaderboard/api.ts` `ModSkillStat`). It covers 108,850 unflagged runs from 31,695 players. The 234 KB file isn't kept here.
- **The code:** main `ea13267c`. `src/game/skillModTable.ts` holds each option's line and shared effects, and `src/game/classes/*.ts` holds what each class's `option` reads. Four read-only helpers read one class pair each, and every bug below was checked again in the code before it went in.
- **The modifier ladder:** `npm run balance:ladder -- mods --stages hell,terror4`, in Node, on `ea13267c`, the same day. Each damage option plays alone at its skill's max level in Act III, against the skill with no option. It reports the horde's damage and the boss's damage, each as a multiple. "Overall" is their geometric mean. Both stages took about two minutes. The regenerated `docs/balance/mod-ladder.md` was put back as it was: the numbers here are the day's.

## How to read the numbers

- **Runs, not players.** `runs` counts leaderboard runs. One player who submits many runs counts many times, so a few players can account for 0 picks out of 200 on a small skill.
- **"None" is mostly not a choice.** Runs from before HOR-3048 (25 Oct) carry no option and count as none. On the Terror boards, where every run is from the waves release (26 Oct) and carries its options, 39-77% of slots hold an option, by class. The Paladin holds the fewest, at 39%, because he has 15 slots (skills and auras) and at most 10 points. Points come one at a time from the Horadric Codex, a rare drop. A run averages 0.9 options (Necromancer) to 3.6 (Amazon).

  | Class | Runs | Options a run | Slots a run | Slots with an option, Terror boards |
  | -- | --: | --: | --: | --: |
  | Amazon | 31,744 | 3.6 | 8.4 | 77% |
  | Sorceress | 15,462 | 1.0 | 6.9 | 74% |
  | Assassin | 8,463 | 1.8 | 7.7 | 66% |
  | Necromancer | 10,037 | 0.9 | 6.8 | 63% |
  | Barbarian | 15,098 | 2.4 | 8.2 | 62% |
  | Druid | 7,174 | 1.0 | 7.2 | 50% |
  | Paladin | 20,872 | 3.0 | 15.0 | 39% |

- **So "under 5% of the skill's runs" mostly measures scarce points.** That rule picks 225 of the 513 options. The tables below also give each option's share of its skill's picks, where a fair share is a third. That share is the measure of skipping.
- **Median tiers are confounded by progress.** Players with more Codex points are further along, so any option's runs reach higher tiers than none's. `behind` compares an option with all the skill's other runs, none included. Compare an option with its siblings instead.
- **The ladder's arena** is static: the hero never moves and the horde walks into her. It flatters options that leave ground under a standing pack and hides problems of range, movement and a target dying. Curses, auras, armors, warcries and the Paladin's auras deal nothing in it and are judged by their code ("by play").

## Summary

Which options are listed: every option under 5% of the runs of a skill held by 1,000 or more, every option with 0 runs, and every option marked `behind`. That makes 262 options on 142 skills.

| Verdict | Options | What it means here |
| -- | --: | -- |
| Fine | 83 | Picked at a fair share of the skill's picks, or too few runs on the skill to judge. Listed only because points are scarce |
| Fine but niche | 73 | Does what it says, and wins only in its own case: an immunity, a boss, one build |
| Weak | 58 | Worth less than its siblings, or than none, by its code or the ladder |
| Badly worded | 27 | Its line undersells it, hides its cost, or gives Normal's numbers for Terror |
| Bugged | 17 | Its code doesn't do what its line says (the bugs below) |
| Outclassed | 4 | A sibling does the same job better, or costs nothing |

**Why players skip or fall behind, by cause:**

| Cause | Options | The numbers |
| -- | -- | -- |
| Points are scarce, and support skills get them last | Most of the 225 under 5%; every Paladin aura | 0.9-3.6 options a run; the Paladin's 15 slots against 10 points; 39% of his Terror slots hold an option |
| Element conversions are undersold | Frost Fury, Frostburn, Frost Charge, Frost Edge, Frost Javelin, the Frostfires, Dragon Breath | 50 conversions get a median 16% of their skill's picks against 36% for the rest, yet measure 1.16× on the Terror 4 horde against 1.02×. Eleven measure 1.2-2.5× overall at Terror 4 and are picked at 5-21%. Exploding Arrow's Frostfire and Ice Arrow's Frostburn runs reach tier 25, against 13-16 for their siblings |
| Boss options fall behind in Terror | Slayer, Tether, Wrath, Hunter, Thunderclap, Focused Tail, Patience, Deep Cold, Ember, Tremor, Brand, Fealty | Boss options are a quarter of all options and take 43% of the picks. 14% of them are `behind`, against 4% of horde options. Their median tier is 0.80 of their best sibling's, against 1.00 for horde options. A Terror tier is nine waves of packs and one boss |
| A low-life condition | Bloodlust, Flight, Last Stand (Defiance, Shout, Salvation), Vengeance, Blood Rage, Deep Roots | Each breaks even only if the hero spends a quarter to 44% of her time below 40-50% life, the state that ends Terror runs. Bloodlust 1% of picks, Flight 4%, Shout's Last Stand 0 |
| It helps another skill's monsters | Might's and Vigor's Rally, Prayer's Benediction, Life Tap's Blood Pact, Fealty | They cut the hero's share for converted monsters or summons. Conversion holds 1-3 monsters. Rally 1% of picks, Benediction 1 run, Blood Pact 1 |
| It trades with no upside | Rumble, Twin Kick, Mind Blast's Echo, Quick Drain, Heavy (Jab), Frenzied, Pulse (Nova, Frost Nova), Bramble, Siphon, Static (Claws of Thunder) | Two halves of the same blow, or more hits at less each, net 0.94-1.0× (Bramble and Siphon below 1). The ladder agrees: Pulse 0.92-0.93×, Frenzied 0.99× |
| The base skill already does it | Hunter's Mark, Doom, Judas, Leech | Base curses already take the act boss or a super unique first and outlast their recharge from level 3. A single-target curse gives up the pack for nothing. Hunter's Mark: 0 of 50 Amplify Damage picks |
| A bug | The 17 marked bugged | Rumble's two landings knock the pack out of the second. The resist auras' Absorb triples the element's damage taken in Terror. Charge's Trail burns at level 1's damage |

**The Necromancer's curses (HOR-3396).** His curse options are rarely appealing because:
- each trades away the area or the duration a curse lives on, for what the base curse already does;
- the ground options cost 40% of the radius, about two thirds of the area;
- the single-target ones lose the pack, while the base already takes the boss first;
- Contagion shortens the curse by 40%, spreads only to monsters not yet cursed, and at level 1 leaves 48% uptime against the base's 80%;
- two are broken: Siphon is never better than none, and Spite reflects after his resistances.

Contagion is the only one picked (Amplify Damage 94%, Weaken 72%, Decrepify 66% of picks). The Necromancer also runs the fewest options of any class: 0.9 a run.

## Bugs found: proposed tickets

For the owner to approve. None is filed. Each was checked in the code on `ea13267c`. The fixes are suggestions, measured where it says so.

1. **A converted weapon blow loses the weapon's added elements.** `combat.ts:246` returns the converted share before `:248` adds the weapon's fire, cold, lightning and magic. On every conversion of a physical weapon skill (any skill whose damage reads `attackPower`), such as Jab's Storm Edge, Impale's Venom Tip and the Barbarian's Storm Edge, Charged Blow and Flame Edge, the gear's elements are resisted as physical or as the new element. Fix: split off the weapon's elements first, as the unconverted path does.
2. **Charge's Trail burns at Charge level 1's damage.** `paladin.ts:1405` reads `chargeHit(world, 1)`. At level 8 the trail burns 20 where its level gives 83, 24%, while the dash hits still lose 15%. Fix: the skill's level. 76 runs (3% of picks), `behind`.
3. **Salvation's Absorb costs nothing.** `paladin.ts:2154` gives Salvation no cut with Absorb (`id !== 'salvation'`), and `:2272` heals 6% of the fire, cold and lightning taken. That makes it a pure upgrade, against the rule in `skillMods.ts`'s header, so its sibling Last Stand is never the pick: Absorb has 99% of picks, Last Stand 1%. Fix: give Absorb a cost, or Last Stand a gain. Under the no-nerfs rule (`docs/working.md`), raising Last Stand is the move.
4. **The resist auras' Absorb halves the resistance in Terror's −100.** `paladin.ts:2154`, `-of / 2`: at level 5 the aura's 131 becomes 65.5. With 45 from gear, the hero goes from the 75% cap to 10%, and takes 0.9 of a fire hit instead of 0.25. The heal is 10% of that larger hit, so Absorb nets about 3.2 times the damage of its element. Absorb is still the most picked (68-78%), and its runs are `behind` on all three auras: tier 8-10 against Retort's 12.5-17. Fix: −20 resistance like Retort, or keep the resistance and heal less.
5. **Leap's Rumble knocks the pack out of its second landing.** `barbarian.ts:1661` knocks back on both landings (`knock` is true for Rumble), 60 px out of an 80-115 radius. The second landing 0.4 s later finds 6-23% of the pack, so Rumble is 0.53-0.61 of plain Leap on a pack. The ladder agrees: 0.78× on the Terror 4 horde, 1.12× on the boss, who isn't pushed. 0 of 204 picks. Fix: no knockback on the first landing.
6. **Howl's Echo extends nothing from level 6, and its line is wrong.** `barbarian.ts:1742`: the first howl is full length, and the echo at 0.6 comes 2 s later. It re-fears only while 2 + 0.6T > T, that is a howl under 5 s, which `howlTime` reaches at level 6. With the 40% longer recharge, fear uptime falls 10-29%. The line says "monsters flee 60% as long", which describes the echo alone. 0 of 217 picks. Fix: an echo at full length or no recharge cost, and a true line.
7. **Grim Ward's Martyr Totem scares away what it bursts on.** `barbarian.ts:1113-1126`: the totem keeps terrifying everything in its radius every 0.5 s while it stands, so the radius is close to empty when it bursts as it falls. 51 runs (5% of picks). Fix: no fear in its last second, or a burst on the fleeing within twice its radius. Its line's 168 also grows with attack power, which it doesn't say.
8. **Shock Web's Creeping webs drift away in a straight line.** `assassin.ts:2340` gives each web a fixed velocity toward the monster nearest when it landed, and `effects.ts:424` moves it that way for its whole life. That monster is usually inside the 28 px web already, so the web crosses it and leaves the pack. 7 runs. Fix: steer toward the nearest monster each tick, or stop while one is inside.
9. **Chain Lightning's Tether holds the nearest monster, not the toughest, and stops when it dies.** `sorceress.ts:1940` picks `nearestEnemies(world, 1, …)`, and `:1944` drops every remaining strike, and its chain, once it's dead. On a Terror pack the nearest dies in 1-2 of the 5 strikes. Ladder: 0.55× horde, 1.25× boss, 0.83× overall. Its runs are `behind`: tier 5 against Storm Chain's 7. Fix: hold the toughest in reach, and move to the next when it dies.
10. **The Return options turn back before their skill's range.** Multiple Shot turns at 0.45 s, about 243 px (`amazon.ts:212`), and on the way back stops at its first monster (`:1580`, `p.pierce = 0`, though the line says "through every monster and back"). Ice Bolt turns at 0.7 s, about 224 px (`sorceress.ts:105`). Both aim at targets up to 450 px away, so a target past about 240 px is never hit. The static arena hides it. Fix: turn at the target's distance, and keep piercing on the way back.
11. **Cold Arrow's Frostbite is +5%, not the design's +40%.** `amazon.ts:202`: ×1.05 on a chilled monster and ×0.8 on the rest. The design (`docs/design/2026-10-23-skill-modifiers.md`) says +40%. Cold Arrow's own chill lasts about 0.5 s in Hell and Terror, shorter than its 0.66 s recast at level 8, so most arrows land at 0.8. 12% of picks. Fix: +40% as designed.
12. **Skeletal Mage's Champion is never below the base (noted, keep).** `necromancer.ts:2073`: 3 mages at 2.85 each is 8.55 units against a cap of 3-8, a pure upgrade (+185% at levels 1-2, +7% at 8). It isn't why anyone skips a modifier, and the no-nerfs rule keeps it. The same holds for Fissure's Wide Fissure: 1.75× the bursts at no cost, 1.15× at Terror 4.
13. **Holy Fire's Trail zones stack (noted, keep).** `paladin.ts:2172` drops a burning zone every 0.3 s that lasts 2 s, each dealing the aura's full damage, and `effects.ts:431` ticks each on its own. Standing still, that's about 6.7 times the aura on what touches him. The arena can't see it. The no-nerfs rule keeps it, but its line should say the ground he stands on burns hardest.
14. **Spirit of Barbs' Bramble is never better than none.** `druid.ts:1297`: up to 6 monsters at half instead of 3 at full. min(n, 6) × 0.5 ≤ min(n, 3) for any crowd. 16 runs. Fix: 6 at 0.75.
15. **Weaken's Siphon is never better than none.** `necromancer.ts:1116` halves Weaken's cut, and `:1161` heals what the halved cut took off. The net damage per blow is the same as plain Weaken, the heal comes after the hit (it can't save him from a killing blow), it's wasted at full life, and his summons get half the cut. 14 runs. Fix: heal on top of the full cut.
16. **Iron Maiden's Spite reflects after his resistances.** `necromancer.ts:1164` reflects `taken`, the missile's damage after his resistances, where Iron Maiden's base reflect uses the raw blow. At 75% resistance an elemental missile sends back 15% of what a blow that size would. Fix: the raw hit. Spite is picked anyway (55%): it is the only option of the three that adds rather than trades.
17. **Blizzard's Mantle casts with no monster near her.** `sorceress.ts:1603` casts whenever a pack is within 450 px, and `:1612` drops every shard within 90 px of her. A Sorceress who keeps her distance spends the cast and its recharge on empty ground. 38 runs (3% of picks). Fix: cast only with a monster within 90.
18. **Holy Bolt's Lance ignores its wider burst.** `paladin.ts:1622` sets the bolt's radius to 1.5× for Lance, but `:1588` finds its hits within the plain `BOLT_RADIUS`. Minor. Its runs are `behind`: tier 5.5 against 7-10.

**Not bugs, but the lines need fixing** (the "badly worded" verdicts): freeze and chill times are given at Normal's length, but Hell and Terror divide them by 4 (Frost Step's "1 second" is 0.25 s). The Returns' shorter reach isn't said (Blade Fury, Lacerator, Molten Boulder). Crusade's and Twin Strike's lines hide a gain of 25-67% and 20%. The conversions don't say they hit what the skill's own element can't.

## What this couldn't settle

- **Players behind the runs.** The public statistics count runs, not players, so how many players a 0 or a 30 represents is unknown. `tools/leaderboard/mods-report.ts` on the VPS's `runs.jsonl` can't split them either. A players count per option in `modShares` would answer it.
- **The by-play options** (curses, auras, armors, warcries, Oak Sage) are judged by their code here, not by play. The low-life options' break-even points need the share of time a hero spends below 40% life in Terror, which no harness reports yet.
- **Movement problems** (the Returns, Mantle, Dervish's target in any direction) are found in the code. The static arena can't measure them.

## Every option listed

What it does is as the code does it, in short. Ladder figures are the overall multiple against the skill with no option, at Hell and Terror 4. "by play" marks an option the arena can't measure. The median tier is of the option's Terror clears, from 20 runs on that board; "–" means fewer.

### Amazon

| Skill | Option | Runs (share); of the skill's picks | Median tier (siblings; none) | Why listed | What it does | Ladder Hell / T4 × | Verdict | Suggested fix |
| -- | -- | -- | -- | -- | -- | --: | -- | -- |
| Valkyrie | **Frost Maiden** | 189 of 20287 (<1%); 5% of 3530 picks | 11.5 (Shieldmaidens 13, Huntress 12; none 8) | <5% | Half her physical damage as cold, no gain; the cold half gets only physical pierce | – / – | weak | Add the gain the other physical converts carry (Frost Volley +45%), or let her -cold gear count |
| Lightning Fury | **Frost Fury** | 709 of 16494 (4%); 8% of 8911 picks | 13 (Chain 18, Thunderstrike 12; none 8) | <5% | Half cold: beats lightning immunes | 1.65 / 1.60 | badly worded | Say it hits lightning immunes ("Half its damage is cold: it hurts what lightning can't") |
| Ice Arrow | **Frostburn** | 716 of 16007 (4%); 9% of 7762 picks | 25 (Shatter 15, Deep Freeze 13; none 8) | <5% | Half fire; its freeze is cut to 0.72 s | 1.37 / 1.43 | badly worded | Say it hits cold immunes; its runs reach the highest tier of any Ice Arrow option |
| Fire Arrow | **Trail** | 669 of 15262 (4%); 11% of 5983 picks | 17 (Frostfire 21, Kindle 15; none 7) | <5% | Arrow ×0.6, burning ground for 1 s along its flight | 1.04 / 1.07 | fine but niche | — |
| Exploding Arrow | **Frostfire** | 704 of 14343 (5%); 11% of 6155 picks | 25 (Cluster 16, Focused 13; none 8) | <5% | Half cold: beats fire immunes | 1.52 / 1.52 | badly worded | Say it hits fire immunes; its runs reach tier 25 against 13-16 |
| Multiple Shot | **Return** | 674 of 14335 (5%); 11% of 6065 picks | 15 (Full Circle 13, Narrow 13; none 7) | <5% | ×0.65 a hit, out and back; turns at about 243 px though it aims to 450, and the way back stops at the first monster (pierce 0) | 1.03 / 1.01 | bugged | Turn at its target's distance (or 450 px), keep pierce on the way back |
| Magic Arrow | **Volley** | 331 of 12196 (3%); 7% of 4756 picks | 12 (Ricochet 16, Lance 15; none 7) | <5% | 6 arrows ×0.7 against 4 at level 8: about 1.05× | 1.07 / 1.05 | outclassed | Ricochet (77% of picks) clears packs better; give Volley a spread or 0.8× |
| Plague Javelin | **Pyre** | 265 of 7557 (4%); 10% of 2733 picks | 12 (Lingering 15, Concentrated 12; none 7) | <5% | Burst and trail burn as fire at 8% of the poison a zone instead of poisoning | 1.08 / 1.09 | weak | Raise the fire to match the poison it replaces; the arena's stacked zones flatter it |
| Cold Arrow | **Frostbite** | 364 of 7513 (5%); 12% of 3164 picks | 15 (Split 19, Rime Trail 21; none 10) | <5% | ×1.05 on a chilled monster, ×0.8 on the rest; Cold Arrow's own chill (about 0.5 s in Hell) rarely outlasts its 0.66 s recast | 1.08 / 0.99 | bugged | The design's +40% became +5%: restore +40%, or make it chill longer |
| Cold Arrow | **Rime Trail** | 159 of 7513 (2%); 5% of 3164 picks | 21 (Split 19, Frostbite 15; none 10) | <5% | −15% for frost ground that chills "1 second", 0.25 s in Hell and Terror | 0.88 / 0.94 | weak | Chill time after Hell's ÷4 in the text; less cost (−5%) |
| Lightning Bolt | **Frost Javelin** | 114 of 6773 (2%); 5% of 2267 picks | 13 (Fork 11, Thunderbolt 12; none 7) | <5% | Half cold: beats lightning immunes | 1.14 / 1.23 | badly worded | Say it hits lightning immunes; 1.23× at Terror 4 |
| Charged Strike | **Frost Charge** | 199 of 5105 (4%); 11% of 1775 picks | 13 (Arc 11, Grounded 12.5; none 7) | <5% | Half cold, thrust and bolts: beats lightning immunes | 1.23 / 1.99 | badly worded | Say it hits lightning immunes; 1.99× at Terror 4, the best Charged Strike option |
| Impale | **Skewer** | 94 of 3362 (3%); 24% of 388 picks | 9 (Venom Tip 24, Slayer 7; none 7) | <5% | ×0.85; monsters behind take 6% of the blow | 1.14 / 1.06 | weak | 5% splash (the design said 50%): raise to 40-50% |
| Impale | **Venom Tip** | 103 of 3362 (3%); 27% of 388 picks | 24 (Skewer 9, Slayer 7; none 7) | <5% | Half poison, +8% | 1.04 / 0.88 | weak | Poison half meets full resistance with no gear pierce; +30% like the other physical converts |
| Impale | **Slayer** | 191 of 3362 (6%); 49% of 388 picks | 7 (Skewer 9, Venom Tip 24; none 7) | behind | ×1.4 on champions and bosses, ×0.7 on the rest (unique minions count as the rest) | 1.11 / 1.11 | fine but niche | Boss lean costs Terror's horde waves; its runs reach tier 7 against 9 and 24 |
| Power Strike | **Frost Edge** | 67 of 2288 (3%); 14% of 489 picks | 14.5 (Arc 9, Overcharge 13; none 7) | <5% | Half cold: beats lightning immunes | 1.07 / 1.36 | badly worded | Say it hits lightning immunes; 1.36× at Terror 4 |
| Poison Javelin | **Venom Tip** | 33 of 2272 (1%); 14% of 232 picks | 6.5 (Lob 8, Blight –; none 7) | <5% | ×1.4 poison on the struck monster, no trail | 1.04 / 1.03 | fine but niche | — |
| Poison Javelin | **Blight** | 9 of 2272 (<1%); 4% of 232 picks | – (Lob 8, Venom Tip 6.5; none 7) | <5% | Clouds burn as fire at 5% of the poison a zone; the hit still poisons | 1.02 / 1.03 | weak | Fire at the poison's strength; say the hit still poisons (9 runs) |
| Jab | **Storm Edge** | 5 of 1143 (<1%); 4% of 130 picks | – (Cleave 10, Heavy 6.5; none 5) | <5% | Half lightning, no gain; the gear's added elements are lost (bug 1) | 1.00 / 0.90 | bugged | Fix the weapon-element loss; add the +35% Barbarian converts carry |
| Jab | **Heavy** | 28 of 1143 (2%); 22% of 130 picks | 6.5 (Cleave 10, Storm Edge –; none 5) | <5% | 2 thrusts ×1.5 = 3 ×1.0: the same damage, fewer on-hit rolls | 1.05 / 0.90 | weak | 1.6× a thrust, or say it is for Crushing Blow/stun |

### Assassin

| Skill | Option | Runs (share); of the skill's picks | Median tier (siblings; none) | Why listed | What it does | Ladder Hell / T4 × | Verdict | Suggested fix |
| -- | -- | -- | -- | -- | -- | --: | -- | -- |
| Phoenix Strike | **Rebirth** | 302 of 5867 (5%); 14% of 2210 picks | 4 (Tempest 7, Ember 3; none 4) | behind | Nothing on 3 blows, then all three releases ×1.1 on the 4th | 1.04 / 1.05 | weak | About 0.93× around the target; ×1.3 on the release |
| Phoenix Strike | **Ember** | 612 of 5867 (10%); 28% of 2210 picks | 3 (Tempest 7, Rebirth 4; none 4) | behind | A meteor on every blow at 40%: +60% on the target, −43% around | 1.02 / 1.02 | fine but niche | Boss lean behind on Terror's hordes (tier 3 against Tempest 7) |
| Cobra Strike | **Quick Drain** | 104 of 5222 (2%); 9% of 1121 picks | 5 (Spit 7, Fang 7; none 3) | <5% | Drains every 3rd blow at ⅔: −11% drain, −26 to −41% healing | 0.97 / 0.97 | weak | It has no upside: drain at 0.85 so it heals more |
| Blades of Ice | **Frostfire** | 34 of 5221 (<1%); 2% of 1649 picks | 5 (Shards 7, Deep Cold 4; none 3) | <5% | Half fire, ×0.9: beats cold immunes | 1.12 / 1.09 | fine but niche | 34 runs; say it hits cold immunes |
| Blades of Ice | **Deep Cold** | 569 of 5221 (11%); 35% of 1649 picks | 4 (Shards 7, Frostfire 5; none 3) | behind | Release +80% on its target (+22% after the shatter it also sits in), shatter −35%, no ice cubes | 0.93 / 0.91 | badly worded | Say +22% on the target; or exclude the target from the shatter cut |
| Dragon Flight | **Twin Kick** | 187 of 5184 (4%); 10% of 1813 picks | 6 (Arrival 8, Hunter 5; none 4) | <5% | 2 kicks × 0.49 = 0.98 of one | 0.94 / 1.02 | weak | No upside: 0.6 a kick |
| Dragon Flight | **Hunter** | 1049 of 5184 (20%); 58% of 1813 picks | 5 (Arrival 8, Twin Kick 6; none 4) | behind | ×1.3 on an elite within 450, ×0.9 otherwise; she can fly back into the pack | 1.09 / 1.05 | fine but niche | Boss lean behind (tier 5 against 8) |
| Shadow Master | **Martyr** | 25 of 4724 (<1%); 3% of 812 picks | 4 (Legion 6, Stalker 5; none 4) | <5%, behind | −30% life; bursts when slain (never on time-out) | 1.00 / 1.00 | weak | 25 runs; burst also on time-out |
| Blade Shield | **Burst** | 138 of 3975 (3%); 14% of 1005 picks | 6 (Storm 9, Hunt 6; none 3.5) | <5% | 24 blades ×1.2 as it ends, but the shield lasts 7 s of every 10 | 1.13 / 1.11 | fine but niche | Say the downtime |
| Death Sentry | **Pyre** | 39 of 3842 (1%); 6% of 689 picks | – (Chain Blast 6, Overcharge 6; none 3) | <5% | 4 shots + a 0.6-shot nova instead of 5 shots and 5 corpse blasts | 1.07 / 1.11 | weak | A net loss: nova at a full shot |
| Death Sentry | **Overcharge** | 152 of 3842 (4%); 22% of 689 picks | 6 (Chain Blast 6, Pyre –; none 3) | <5% | ×1.15 aimed shots, no corpse blasts | 1.14 / 1.16 | fine but niche | Loses most of its area damage; measures 1.16× only in the arena |
| Claws of Thunder | **Static** | 64 of 3531 (2%); 6% of 1117 picks | 5 (Chain 8, Thunderclap 4.5; none 3) | <5% | Release ×0.9; 3 zaps at 20% on one monster each | 0.97 / 0.95 | weak | Loses in packs and on one target: release ×1.0 |
| Claws of Thunder | **Thunderclap** | 523 of 3531 (15%); 47% of 1117 picks | 4.5 (Chain 8, Static 5; none 3) | behind | Release lightning and bolts ×2, nova ×0.5 | 0.94 / 0.96 | fine but niche | Boss lean behind (tier 4.5 against Chain 8) |
| Wake of Inferno | **Fan** | 64 of 3347 (2%); 20% of 313 picks | 6 (Brazier 6, Blowtorch 7; none 4) | <5% | 3 streams ×0.37 in a narrow fan | 1.08 / 1.10 | fine but niche | — |
| Wake of Inferno | **Blowtorch** | 59 of 3347 (2%); 19% of 313 picks | 7 (Fan 6, Brazier 6; none 4) | <5% | Lands at the toughest's feet; its fire reaches 128 px, the trap aims to 256 | 1.04 / 1.03 | fine but niche | Check that it aims within its own reach (probable, unmeasured) |
| Mind Blast | **Echo** | 66 of 3158 (2%); 12% of 530 picks | 9 (Wide Mind 6, Focus 5; none 3) | <5% | 0.66 + 0.33 = 0.99 of one blast | 1.04 / 1.04 | weak | No upside: second blast at 0.5 with full first |
| Dragon Tail | **Searing** | 22 of 2639 (<1%); 3% of 865 picks | – (Wide Tail 9, Focused Tail 4; none 3) | <5% | Burst ×0.7 plus 0.6 burning on the target | 0.97 / 1.01 | weak | 22 runs; about 1.0× |
| Dragon Tail | **Focused Tail** | 349 of 2639 (13%); 40% of 865 picks | 4 (Wide Tail 9, Searing –; none 3) | behind | Half the radius (¼ area) ×1.7 | 0.93 / 0.91 | fine but niche | Boss lean behind (tier 4 against Wide Tail 9) |
| Shock Web | **Wide Net** | 38 of 2447 (2%); 63% of 60 picks | 7 (Creeping –, Snare –; none 4) | <5% | 2 more webs ×0.8, wider | 0.94 / 0.95 | fine | — |
| Shock Web | **Creeping** | 7 of 2447 (<1%); 12% of 60 picks | – (Wide Net 7, Snare –; none 4) | <5% | ×1.5; each web drifts in a straight line toward the monster nearest when it landed, out of the pack | 0.98 / 0.99 | bugged | Steer each tick toward the nearest monster, or stop when one is inside |
| Shock Web | **Snare** | 15 of 2447 (<1%); 25% of 60 picks | – (Wide Net 7, Creeping –; none 4) | <5% | One wider web under the toughest, ×1.1 all webs, chills | 1.09 / 1.10 | fine | — |
| Tiger Strike | **Pounce** | 8 of 2343 (<1%); 2% of 510 picks | – (Shockwave 9, Patience 4; none 4) | <5% | Half lightning, ×0.78 | 0.92 / 1.00 | weak | 8 runs; a physical convert with a cost; +20% like the Barbarian's and a name that fits |
| Tiger Strike | **Patience** | 169 of 2343 (7%); 33% of 510 picks | 4 (Shockwave 9, Pounce –; none 4) | behind | 6 charges released on the 7th blow: +14% a blow | 0.95 / 1.06 | fine but niche | Boss lean behind (tier 4 against 9) |
| Blade Fury | **Hail** | 52 of 1821 (3%); 21% of 246 picks | 5 (Return –, Bullseye 6; none 3) | <5% | 10 blades ×0.62 = 1.03× | 1.07 / 1.04 | fine | — |
| Blade Fury | **Return** | 10 of 1821 (<1%); 4% of 246 picks | – (Hail 5, Bullseye 6; none 3) | <5% | 4 blades out and back ×0.82; turns at about 168 px | 1.18 / 1.07 | badly worded | 10 runs; say the reach is a third |
| Wake of Fire | **Full Circle** | 17 of 1587 (1%); 31% of 55 picks | – (Overload –, Tight Wave –; none 4.5) | <5% | A full circle of 14 flames ×0.65 | 1.09 / 1.09 | fine | 17 runs |
| Wake of Fire | **Overload** | 19 of 1587 (1%); 35% of 55 picks | – (Full Circle –, Tight Wave –; none 4.5) | <5% | 4 waves and a half-wave nova | 0.99 / 0.99 | fine | 19 runs |
| Wake of Fire | **Tight Wave** | 19 of 1587 (1%); 35% of 55 picks | – (Full Circle –, Overload –; none 4.5) | <5% | 3 flames in a narrow line ×0.45 each | 1.00 / 0.99 | fine | 19 runs |
| Fists of Fire | **Embers** | 26 of 1442 (2%); 7% of 367 picks | – (Flare 10.5, Sear 6; none 4) | <5% | 3 blows burst for 0.55 each, the 4th none; loses the burning ground | 1.00 / 1.00 | weak | 26 runs; say it loses the burning ground |
| Dragon Claw | **Storm Claw** | 27 of 1242 (2%); 5% of 530 picks | 5 (Cleave 8, Slayer 3; none 3) | <5%, behind | Half lightning, ×0.75 | 1.33 / 1.07 | fine but niche | 27 runs; physical convert with a cost |
| Dragon Claw | **Slayer** | 141 of 1242 (11%); 27% of 530 picks | 3 (Cleave 8, Storm Claw 5; none 3) | behind | ×1.2 on elites, ×0.6 on the rest | 1.13 / 0.86 | weak | Boss lean behind (tier 3 against 8): ×0.8 on the rest |
| Shadow Warrior | **Martyr** | 0 of 738 (0%); 0% of 4 picks | – (Legion –, Stalker –; none –) | 0 runs | −30% life; 4 blows to all near when slain | 1.00 / 1.00 | fine but niche | 4 runs on the skill: too few to judge |
| Fire Blast | **Napalm** | 0 of 378 (0%); 0% of 8 picks | – (Cluster –, Sticky –; none –) | 0 runs | Burst 0.6, burning ground 0.5 over 2 s | 1.04 / 1.04 | fine but niche | 8 runs on the skill: too few to judge |
| Charged Bolt Sentry | **Overload** | 0 of 286 (0%); 0% of 23 picks | – (Legion –, Lance –; none –) | 0 runs | 16 bolts at 10% as it ends: +6% | 1.04 / 1.04 | fine but niche | 23 runs on the skill: too few to judge |

### Barbarian

| Skill | Option | Runs (share); of the skill's picks | Median tier (siblings; none) | Why listed | What it does | Ladder Hell / T4 × | Verdict | Suggested fix |
| -- | -- | -- | -- | -- | -- | --: | -- | -- |
| Whirlwind | **Dervish** | 567 of 13763 (4%); 13% of 4309 picks | 5 (Cyclone 7, Blazing Path 6; none 4) | <5% | Spins 2 s on the toughest nearby, ×0.93; picks a target in any direction | 1.07 / 1.01 | fine but niche | Check the in-path rule while running |
| Battle Cry | **Rolling Cry** | 202 of 12184 (2%); 9% of 2375 picks | 8 (Mark 6, Contagion 8; none 4) | <5% | Reach ×1.8, extra damage ×0.6 | by play | fine but niche | — |
| Battle Command | **Second Wind** | 243 of 9640 (3%); 14% of 1692 picks | 7 (War Banner 7, Bloodlust 7; none 5) | <5% | Heals 25% each renew, guard and life halved | by play | fine but niche | — |
| Lacerator | **Return** | 403 of 8202 (5%); 11% of 3628 picks | 6 (Bullseye 6, Storm Axes 7; none 4) | <5% | 0.42 out and back, every monster; turns at 144 px of 432 | 1.18 / 1.16 | badly worded | Say the reach is a third |
| Berserk | **Blood Rage** | 154 of 7537 (2%); 5% of 3281 picks | 5 (Gore 6, Overhead 7; none 4) | <5%, behind | ×1.5 below 40% life, ×0.85 above | 0.92 / 0.92 | weak | Breaks even only at 23% of the time below 40%; ×1.0 above |
| Stun | **Aftershock** | 313 of 7406 (4%); 18% of 1758 picks | 7 (Concussion 7, Crack 6; none 3) | <5% | Stun −25%; 4 monsters take 8% when it ends | 1.10 / 1.07 | weak | Up to +32% only if the blow didn't kill: 25% |
| Grim Ward | **Martyr Totem** | 51 of 3290 (2%); 5% of 1077 picks | 5 (Lure 9, Dread Ward 6; none 3) | <5% | Bursts for 168 × attack power as it falls; stands −40%, and its fear empties the radius first | by play | bugged | No fear in the last second, or burst on the fleeing within 2× radius |
| Bash | **Hurl** | 51 of 3138 (2%); 8% of 660 picks | 5 (Pin 6, Charged Blow 6; none 3) | <5% | Knocks 4× as far; up to 3 it lands beside take 0.6, only if the target lives | 1.05 / 0.97 | badly worded | Say the target must survive |
| Battle Orders | **War Banner** | 32 of 2836 (1%); 26% of 124 picks | – (Bloodlust 8, Second Wind –; none 3) | <5% | ×1.5 only near where cast; stepping out takes the life, and it comes back empty (on purpose, barbarian.ts:548) | by play | badly worded | Say that leaving its reach costs the life it added |
| Battle Orders | **Bloodlust** | 69 of 2836 (2%); 56% of 124 picks | 8 (War Banner –, Second Wind –; none 3) | <5% | 4% leech, divided by difficulty (÷3 in Hell) | by play | badly worded | Say the Hell cut, or 12% so Hell nets 4% |
| Battle Orders | **Second Wind** | 23 of 2836 (<1%); 19% of 124 picks | – (War Banner –, Bloodlust 8; none 3) | <5% | Heals 25% each renew, guard and life halved | by play | fine but niche | — |
| Leap | **Rumble** | 0 of 1572 (0%); 0% of 204 picks | – (Gather 8, Hammerfall 4; none 3) | 0 runs, <5% | A second landing 0.4 s later, each half; both knock back, so the second hits 6-23% of the pack | 0.96 / 0.93 | bugged | No knockback on the first landing |
| Howl | **Echo** | 0 of 1253 (0%); 0% of 217 picks | – (Cower 5, War Howl –; none 4) | 0 runs, <5% | Full howl, then a 0.6 howl 2 s later that extends nothing once a howl lasts 5 s; recharge ×1.4 | by play | bugged | Echo at full length, or no recharge cost; fix the text ("flee 60% as long") |
| Howl | **War Howl** | 16 of 1253 (1%); 7% of 217 picks | – (Cower 5, Echo –; none 4) | <5% | Howls whenever crowded, fear ×0.5 | by play | fine but niche | 16 runs |
| Shout | **Last Stand** | 0 of 420 (0%); 0% of 31 picks | – (Rally –, Spikes 13.5; none 5) | 0 runs | Guard ×2 below 40% life, ×0.5 above | by play | weak | 0 runs: breaks even only at a third of the time below 40% |

### Druid

| Skill | Option | Runs (share); of the skill's picks | Median tier (siblings; none) | Why listed | What it does | Ladder Hell / T4 × | Verdict | Suggested fix |
| -- | -- | -- | -- | -- | -- | --: | -- | -- |
| Molten Boulder | **Avalanche** | 99 of 4576 (2%); 22% of 443 picks | 6 (Magma Core 6, Rebound 12; none 4) | <5% | 4 boulders ×0.6, no bursts | 0.98 / 1.01 | fine | — |
| Molten Boulder | **Rebound** | 71 of 4576 (2%); 16% of 443 picks | 12 (Avalanche 6, Magma Core 6; none 4) | <5% | Rolls back ×0.52, no burst; turns at 161 px of 391 | 1.04 / 1.04 | badly worded | Say the reach is cut |
| Spirit of Barbs | **Vengeance** | 16 of 4221 (<1%); 2% of 642 picks | – (Thorn Nova 7, Bramble 5; none 4) | <5% | ×2.5 below 40% life, ×0.5 above | by play | weak | 16 runs; breaks even at a quarter of blows taken below 40% |
| Spirit of Barbs | **Bramble** | 91 of 4221 (2%); 14% of 642 picks | 5 (Thorn Nova 7, Vengeance –; none 4) | <5% | Up to 6 monsters at half instead of 3 at full: min(n,6)×0.5 ≤ min(n,3) | by play | bugged | Never better than none: 6 at 0.75 |
| Solar Creeper | **Sunburst** | 184 of 3895 (5%); 39% of 467 picks | 5 (Long Day 5, Stillness 9; none 5) | <5%, behind | A fire burst per corpse; haste per meal halved | 1.00 / 1.00 | fine but niche | Its runs reach tier 5 like Long Day; burst size unmeasured |
| Solar Creeper | **Long Day** | 152 of 3895 (4%); 33% of 467 picks | 5 (Sunburst 5, Stillness 9; none 5) | <5% | 15 s haste, 18% at most | 1.00 / 1.00 | fine | — |
| Solar Creeper | **Stillness** | 131 of 3895 (3%); 28% of 467 picks | 9 (Sunburst 5, Long Day 5; none 5) | <5% | Haste builds only while she stands still; the Creeper eats nothing | 1.00 / 1.00 | weak | In an auto-cast kiting game it is close to 0 |
| Hurricane | **Squall** | 95 of 3887 (2%); 14% of 667 picks | 5 (Gale Force 7, Eye Wall 5; none 3) | <5% | One strike every 2 s, same total; knockback pushes monsters out of it | 1.11 / 1.02 | badly worded | "Same damage in all" isn't true for those pushed out |
| Volcano | **Lava Bombs** | 180 of 3822 (5%); 43% of 423 picks | 7 (Caldera 7, Lava Flow 6; none 4) | <5% | Rocks ×0.8 over 1.93× the area | 1.14 / 1.10 | fine | — |
| Volcano | **Lava Flow** | 30 of 3822 (<1%); 7% of 423 picks | 6 (Lava Bombs 7, Caldera 7; none 4) | <5% | Rocks ×0.6 plus small burning ground: about 0.84× | 0.85 / 0.84 | weak | 0.84× at Terror 4: rocks ×0.75 |
| Arctic Blast | **Wide Blast** | 88 of 3624 (2%); 56% of 158 picks | 6.5 (Ice Lance 7, Dragon Breath –; none 5) | <5% | 7 shards ×0.8 in a wider fan | 1.15 / 1.13 | fine | — |
| Arctic Blast | **Ice Lance** | 47 of 3624 (1%); 30% of 158 picks | 7 (Wide Blast 6.5, Dragon Breath –; none 5) | <5% | One lance, 4.6 shards' damage, twice as far, 0.4 s stun | 0.91 / 0.93 | fine | — |
| Arctic Blast | **Dragon Breath** | 23 of 3624 (<1%); 15% of 158 picks | – (Wide Blast 6.5, Ice Lance 7; none 5) | <5% | Half fire and small fires where shards end | 1.31 / 1.31 | badly worded | 23 runs; 1.31× at Terror 4: say it hits cold immunes |
| Summon Grizzly | **Alpha** | 207 of 3534 (6%); 29% of 722 picks | 4 (Wild Pack 6, Rabid Pack 6; none 3) | behind | Only the grizzly and ravens; swipe ×2.5, stun | 1.14 / 1.20 | fine but niche | 1.20× in the arena; behind (tier 4 against 6), likely the 8 lost bodies that soak hits |
| Armageddon | **Scorched Earth** | 117 of 2829 (4%); 14% of 839 picks | 12.5 (Wrath 6, Hailstorm 5; none 3) | <5% | Rocks on any monster nearby ×0.8, each leaves fire | 0.93 / 0.94 | fine but niche | — |
| Armageddon | **Hailstorm** | 132 of 2829 (5%); 16% of 839 picks | 5 (Scorched Earth 12.5, Wrath 6; none 3) | <5% | Half cold | 0.93 / 0.95 | fine but niche | — |
| Fury | **Storm Fangs** | 105 of 2807 (4%); 13% of 795 picks | 7 (Rampage 7, Lacerate 5; none 4) | <5% | Half lightning, ×0.82 | 0.99 / 0.97 | fine but niche | — |
| Twister | **Gale** | 20 of 2735 (<1%); 10% of 194 picks | – (Dust Devil 5, Vortex 13; none 4) | <5% | Twice the twisters ×0.55, no stun | 1.01 / 1.03 | fine | 20 runs |
| Twister | **Dust Devil** | 41 of 2735 (1%); 21% of 194 picks | 5 (Gale –, Vortex 13; none 4) | <5% | One large twister ×3.7, longer stun | 1.00 / 1.05 | fine | — |
| Twister | **Vortex** | 133 of 2735 (5%); 69% of 194 picks | 13 (Gale –, Dust Devil 5; none 4) | <5% | Pull instead of stun, ×0.62 | 0.99 / 1.01 | fine | — |
| Shock Wave | **Tremor** | 298 of 2588 (12%); 37% of 811 picks | 5 (Earthquake 9, Molten Stomp 7.5; none 3) | behind | Half the reach (¼ area) ×1.8, longer stun | 1.12 / 1.17 | fine but niche | Boss lean behind (tier 5 against 9): 0.45× in a horde |
| Tornado | **Maelstrom** | 111 of 2560 (4%); 30% of 366 picks | 11 (Eye of the Storm 6, Firenado 4; none 3) | <5% | Pull instead of stun, ×0.6 | 1.10 / 1.02 | fine | — |
| Tornado | **Firenado** | 69 of 2560 (3%); 19% of 366 picks | 4 (Maelstrom 11, Eye of the Storm 6; none 3) | <5%, behind | Half fire, flames behind | 1.12 / 1.10 | fine but niche | Behind on 69 runs; 1.10× at Terror 4 |
| Firestorm | **Wildfire** | 50 of 2459 (2%); 41% of 121 picks | 20.5 (Firewall 5, Frostfire –; none 5) | <5% | 5 trails ×0.7 in a wider fan | 1.10 / 1.09 | fine | — |
| Firestorm | **Firewall** | 55 of 2459 (2%); 45% of 121 picks | 5 (Wildfire 20.5, Frostfire –; none 5) | <5% | One trail at the toughest ×1.65, twice as wide | 1.12 / 1.08 | fine | — |
| Firestorm | **Frostfire** | 16 of 2459 (<1%); 13% of 121 picks | – (Wildfire 20.5, Firewall 5; none 5) | <5% | Half cold | 0.93 / 0.95 | fine but niche | 16 runs |
| Fissure | **Wide Fissure** | 80 of 1886 (4%); 46% of 173 picks | 9 (Rift 9, Quake –; none 4) | <5% | 1.75× the bursts over twice the ground, no cost | 1.13 / 1.15 | fine | A pure gain (1.15×): breaks the no-pure-upgrade rule; keep (no nerfs) |
| Fissure | **Rift** | 91 of 1886 (5%); 53% of 173 picks | 9 (Wide Fissure 9, Quake –; none 4) | <5% | Under the toughest, a little tighter, ×1.1 | 0.91 / 0.89 | fine | — |
| Fissure | **Quake** | 2 of 1886 (<1%); 1% of 173 picks | – (Wide Fissure 9, Rift 9; none 4) | <5% | Around her as she moves, 3 s, ×0.55 a burst | 1.10 / 1.09 | outclassed | 2 runs: Wide Fissure is a free +75%; nothing makes Quake worth it |
| Summon Dire Wolf | **Legion** | 55 of 1147 (5%); 59% of 93 picks | 13 (Fenris 8, Frenzied –; none 5) | <5% | 6 dire wolves at half damage, full life | 0.98 / 1.00 | fine | — |
| Summon Dire Wolf | **Fenris** | 35 of 1147 (3%); 38% of 93 picks | 8 (Legion 13, Frenzied –; none 5) | <5% | One wolf ×3.4, stuns | 1.03 / 1.08 | fine | — |
| Summon Dire Wolf | **Frenzied** | 3 of 1147 (<1%); 3% of 93 picks | – (Legion 13, Fenris 8; none 5) | <5% | 30% faster bites ×0.75 = 0.97× | 0.98 / 0.99 | weak | 3 runs; no upside: ×0.85 |
| Oak Sage | **Deep Roots** | 0 of 1057 (0%); 0% of 8 picks | – (Sap –, Heartwood –; none 4) | 0 runs, <5% | Life bonus ×2 below half life, ×0.5 above; the extra comes empty, so she holds about half the Oak's life | by play | weak | Fill the life it adds, or ×1.5 below / ×0.8 above |
| Oak Sage | **Sap** | 8 of 1057 (<1%); 100% of 8 picks | – (Deep Roots –, Heartwood –; none 4) | <5% | No max life; heals 2% a second | by play | fine but niche | 8 runs on the skill |
| Oak Sage | **Heartwood** | 0 of 1057 (0%); 0% of 8 picks | – (Deep Roots –, Sap –; none 4) | 0 runs, <5% | Her beasts get the full bonus, she half | by play | fine but niche | 8 runs on the skill: too few to judge |
| Raven | **Murder** | 0 of 711 (0%); 0% of 4 picks | – (Nightwing –, Blinding –; none 6) | 0 runs | 9 ravens ×0.58 against a cap of 5 | 0.99 / 1.00 | fine | 4 runs on the skill |
| Raven | **Nightwing** | 0 of 711 (0%); 0% of 4 picks | – (Murder –, Blinding –; none 6) | 0 runs | One raven ×4.6, 3× life, no peck limit | 1.00 / 1.01 | fine | 4 runs on the skill |
| Poison Creeper | **Spores** | 0 of 707 (0%); 0% of 12 picks | – (Thicket –, Strangler –; none 3) | 0 runs | Bite poisons 3 near at 3%, own poison ×0.85 | 1.07 / 1.11 | weak | A weak poison only lengthens a stronger one: 0.94× at best |
| Maul | **Quake Paw** | 0 of 10 (0%); 0% of 0 picks | – (Grudge –, Retaliate –; none –) | 0 runs | Splash grows to 2×, blows ×0.85 | 1.09 / 1.05 | fine but niche | 10 runs on the skill |
| Maul | **Grudge** | 0 of 10 (0%); 0% of 0 picks | – (Quake Paw –, Retaliate –; none –) | 0 runs | Charges on one monster only, ×1.6 | 0.92 / 0.94 | fine but niche | 10 runs on the skill |
| Maul | **Retaliate** | 0 of 10 (0%); 0% of 0 picks | – (Quake Paw –, Grudge –; none –) | 0 runs | Charges from blows taken | 0.59 / 0.60 | fine but niche | 10 runs on the skill |
| Summon Spirit Wolf | **Legion** | 0 of 5 (0%); 0% of 0 picks | – (Champion –, Frost Wolves –; none –) | 0 runs | 9 wolves ×0.62 | 1.01 / 1.08 | fine | 5 runs on the skill |
| Summon Spirit Wolf | **Champion** | 0 of 5 (0%); 0% of 0 picks | – (Legion –, Frost Wolves –; none –) | 0 runs | 2 wolves ×2.5 | 0.98 / 1.08 | fine | 5 runs on the skill |
| Summon Spirit Wolf | **Frost Wolves** | 0 of 5 (0%); 0% of 0 picks | – (Legion –, Champion –; none –) | 0 runs | Half cold, +35% | 0.98 / 0.99 | fine | 5 runs on the skill |

### Necromancer

| Skill | Option | Runs (share); of the skill's picks | Median tier (siblings; none) | Why listed | What it does | Ladder Hell / T4 × | Verdict | Suggested fix |
| -- | -- | -- | -- | -- | -- | --: | -- | -- |
| Revive | **Martyr** | 205 of 7761 (3%); 15% of 1357 picks | 6 (Legion 5, Champion 5; none 3) | <5% | ×0.8; bursts for 15% of its life when killed (not when it times out) | 1.00 / 1.00 | fine but niche | — |
| Life Tap | **Blood Pact** | 1 of 6836 (<1%); <1% of 113 picks | – (Feast 3, Leech –; none 5) | <5% | Heals her summons twice as much, her nothing | by play | weak | 1 run: summoners still need her own heal; give her half |
| Life Tap | **Feast** | 78 of 6836 (1%); 69% of 113 picks | 3 (Blood Pact –, Leech –; none 5) | <5%, behind | 6% of a cursed kill's life instead of the damage dealt; behind | by play | weak | Matches base only on kills at level 8; 10%, or both |
| Life Tap | **Leech** | 34 of 6836 (<1%); 30% of 113 picks | – (Blood Pact –, Feast 3; none 5) | <5% | The toughest within 450 only, ×3 | by play | weak | Breaks even only if that one takes a third of the damage |
| Raise Skeletal Mage | **Legion** | 302 of 6457 (5%); 50% of 599 picks | 5 (Champion 4, Attuned 7; none 3) | <5% | 12 mages ×0.66 = 0.99× | 1.04 / 1.00 | fine | — |
| Raise Skeletal Mage | **Champion** | 121 of 6457 (2%); 20% of 599 picks | 4 (Legion 5, Attuned 7; none 3) | <5% | 3 mages ×2.85 against a cap of 3-8: never below base | 1.14 / 0.90 | fine | A pure upgrade (bug 12): not why anyone skips it |
| Raise Skeletal Mage | **Attuned** | 176 of 6457 (3%); 29% of 599 picks | 7 (Legion 5, Champion 4; none 3) | <5% | ×0.92, each bolt the least-resisted element | 1.05 / 1.02 | fine | — |
| Bone Spirit | **Spectral Fire** | 408 of 6082 (7%); 30% of 1345 picks | 4 (Restless 7, Reaper 5; none 4) | behind | Half fire, +33% | 0.98 / 1.01 | fine but niche | Behind (tier 4 against 7): fire half loses Bone Spirit's magic, which nothing resists |
| Bone Prison | **Pen** | 143 of 6015 (2%); 31% of 460 picks | 5 (Crushing 6, Bulwark –; none 4) | <5% | Cages up to 8 for half as long | by play | fine | — |
| Bone Prison | **Crushing** | 283 of 6015 (5%); 62% of 460 picks | 6 (Pen 5, Bulwark –; none 4) | <5% | Cages −30%; a level-1 Bone Spear hit as one crumbles | by play | badly worded | The hit ignores Bone Spear's level and synergies |
| Bone Prison | **Bulwark** | 34 of 6015 (<1%); 7% of 460 picks | – (Pen 5, Crushing 6; none 4) | <5% | Bone walls 1.5 s, recharge ×1.5 | by play | weak | 12-21% uptime against melee only |
| Corpse Explosion | **Focused** | 251 of 5526 (5%); 28% of 908 picks | 5 (Chain 6, Grave Chill –; none 3) | <5% | Half the area ×1.6 = 0.8× | by play | fine but niche | — |
| Corpse Explosion | **Grave Chill** | 55 of 5526 (<1%); 6% of 908 picks | – (Chain 6, Focused 5; none 3) | <5% | The physical half becomes cold, losing Amplify's −100% physical resistance | by play | weak | Say it, or keep the physical part |
| Decrepify | **Withering Ground** | 80 of 5361 (1%); 15% of 539 picks | 7 (Contagion 5, Doom 5; none 4) | <5% | Ground curse 6 s, radius 100 against 170 | by play | fine but niche | — |
| Decrepify | **Doom** | 102 of 5361 (2%); 19% of 539 picks | 5 (Contagion 5, Withering Ground 7; none 4) | <5% | One monster slowed 70%, −60% damage | by play | fine but niche | — |
| Bone Spear | **Boomerang** | 168 of 3898 (4%); 26% of 635 picks | 4 (Impaler 5.5, Ossuary 7; none 3) | <5%, behind | ×0.5 there and back = 1.0× | 1.05 / 1.06 | fine but niche | Behind (tier 4 against 5.5-7); no gain: 0.6 |
| Bone Spear | **Ossuary** | 115 of 3898 (3%); 18% of 635 picks | 7 (Boomerang 4, Impaler 5.5; none 3) | <5% | ×0.7 plus a trail at 16%/s for 1.5 s ≈ 0.87× | 1.01 / 1.00 | weak | 1.00× in the arena only because monsters stand in it |
| Fire Golem | **Storm Golem** | 128 of 3818 (3%); 21% of 624 picks | 4 (Inferno 7, Forge 6; none 3) | <5%, behind | Half its blow lightning, no cost | 0.93 / 1.02 | fine but niche | Behind (tier 4 against 6-7); the lightning half gets her fire pierce |
| Poison Nova | **Venom Ring** | 115 of 2851 (4%); 20% of 567 picks | 4 (Plague Wave 4, Bone Nova 5; none 3.5) | <5% | 60% reach ×1.13 | 1.13 / 1.13 | fine | — |
| Blood Golem | **Twins** | 37 of 2523 (1%); 37% of 101 picks | – (Bloodbond 9, Grapple –; none –) | <5% | 2 golems ×0.55 | 1.04 / 1.09 | fine | — |
| Blood Golem | **Bloodbond** | 38 of 2523 (2%); 38% of 101 picks | 9 (Twins –, Grapple –; none –) | <5% | Half her damage to the golem; it heals nothing | 1.00 / 1.00 | fine but niche | — |
| Blood Golem | **Grapple** | 26 of 2523 (1%); 26% of 101 picks | – (Twins –, Bloodbond 9; none –) | <5% | ×1.15, a 1 s pin every 2 s | 1.08 / 1.10 | fine | — |
| Poison Explosion | **Miasma** | 62 of 2325 (3%); 33% of 186 picks | 4 (Vile Burst 4, Fester –; none 5) | <5% | A 3 s cloud ×0.6 | – / – | fine | — |
| Poison Explosion | **Vile Burst** | 87 of 2325 (4%); 47% of 186 picks | 4 (Miasma 4, Fester –; none 5) | <5% | Half as wide ×1.6, and corpses searched within 50 instead of 100 | – / – | badly worded | Say the shorter corpse reach |
| Poison Explosion | **Fester** | 37 of 2325 (2%); 20% of 186 picks | – (Miasma 4, Vile Burst 4; none 5) | <5% | Bursts from the toughest without a corpse, ×0.7 always | – / – | fine but niche | — |
| Attract | **Lure** | 36 of 1650 (2%); 7% of 493 picks | 7.5 (Sacrifice 6, Regicide 5; none 3) | <5% | A totem pulls the pack 4 s; no infighting | by play | badly worded | Say they no longer fight each other |
| Teeth | **Barbed** | 44 of 1553 (3%); 17% of 265 picks | 5 (Clench 6, Splinter 5; none 4) | <5% | Pierces 2 ×0.62 | 1.08 / 1.08 | fine | — |
| Teeth | **Splinter** | 67 of 1553 (4%); 25% of 265 picks | 5 (Barbed 5, Clench 6; none 4) | <5% | ×0.8, splits in two at 40% | 1.08 / 1.08 | fine | — |
| Iron Maiden | **Contagion** | 51 of 1476 (3%); 29% of 176 picks | 3 (Spite 7, Judas 7; none 5) | <5%, behind | Spreads on death to uncursed monsters within 80, curse −40% | by play | weak | Behind (tier 3 against 7): 4.5 s at level 8; −20% |
| Iron Maiden | **Judas** | 29 of 1476 (2%); 16% of 176 picks | 7 (Spite 7, Contagion 3; none 5) | <5% | The toughest within 450 only, ×2.5, melee blows within 30 only | by play | badly worded | Say melee-only |
| Weaken | **Siphon** | 14 of 1037 (1%); 14% of 100 picks | – (Contagion 7, Cursed Ground –; none 4) | <5% | Takes off half as much and heals that half: the same net damage, healed after the hit | by play | bugged | Never better than none: heal on top of full Weaken |
| Weaken | **Cursed Ground** | 14 of 1037 (1%); 14% of 100 picks | – (Contagion 7, Siphon –; none 4) | <5% | Ground curse 4 s at 60% radius | by play | fine but niche | 14 runs |
| Clay Golem | **Hulk** | 0 of 698 (0%); 0% of 11 picks | – (Twins –, Mire –; none –) | 0 runs | ×1.25 on its target, splash kept, ×1.5 life | 1.11 / 1.12 | badly worded | 11 runs on the skill; "but not around it" reads as no splash |
| Confuse | **Madding Ground** | 0 of 528 (0%); 0% of 28 picks | – (Contagion –, Bedlam –; none –) | 0 runs | Ground curse 4 s at 61% radius | by play | fine but niche | 28 runs on the skill |
| Amplify Damage | **Hunter's Mark** | 0 of 509 (0%); 0% of 50 picks | – (Contagion 9, Cursed Ground –; none 10) | 0 runs | One monster ×3 as long; base already takes the act boss first and outlasts its recharge from level 3 | by play | outclassed | 0 of 50: mark champions and keep the pack's curse at 50% |
| Dim Vision | **Shroud** | 0 of 244 (0%); 0% of 1 picks | – (Contagion –, Fog –; none –) | 0 runs | A fixed 120 radius around her (43% of level 8's) | by play | weak | 1 run on the skill |
| Dim Vision | **Fog** | 0 of 244 (0%); 0% of 1 picks | – (Contagion –, Shroud –; none –) | 0 runs | Ground curse 4 s, no cost | by play | fine | 1 run on the skill |
| Iron Golem | **Taunt** | 0 of 1 (0%); 0% of 0 picks | – (Charged Iron –, Anvil –; none –) | 0 runs | Monsters near it go for it, ×0.95 | 0.97 / 0.95 | fine | 1 run on the skill: it evolves into Fire Golem |
| Iron Golem | **Charged Iron** | 0 of 1 (0%); 0% of 0 picks | – (Taunt –, Anvil –; none –) | 0 runs | Half lightning ×0.9 | 1.03 / 1.01 | fine | 1 run on the skill |
| Iron Golem | **Anvil** | 0 of 1 (0%); 0% of 0 picks | – (Taunt –, Charged Iron –; none –) | 0 runs | Every 1.6 s, ×1.9, stun | 0.95 / 0.92 | fine | 1 run on the skill |

### Paladin

| Skill | Option | Runs (share); of the skill's picks | Median tier (siblings; none) | Why listed | What it does | Ladder Hell / T4 × | Verdict | Suggested fix |
| -- | -- | -- | -- | -- | -- | --: | -- | -- |
| Concentration | **Steadfast** | 105 of 17391 (<1%); 3% of 3559 picks | 8 (Bloodrush 12, Momentum 11; none 7) | <5% | Half as strong; no chill or freeze | by play | weak | 0.68× damage when it is his main multiplier: 0.75 strength |
| Might | **Crowd** | 709 of 15235 (5%); 41% of 1729 picks | 10 (Duel 11, Rally –; none 9) | <5% | 0.5× alone to 1.5× with 10 near | by play | fine | — |
| Might | **Rally** | 19 of 15235 (<1%); 1% of 1729 picks | – (Crowd 10, Duel 11; none 9) | <5% | His bonus −30%; converted monsters get it all; nothing without Conversion | by play | weak | Say it needs Conversion; his share at −10% |
| Passion | **Holy Edge** | 659 of 14112 (5%); 10% of 6378 picks | 9.5 (Sweep 11, Fervor 9; none 7) | <5% | Half lightning ×0.92 | 1.04 / 1.01 | fine but niche | — |
| Fanaticism | **Bloodlust** | 30 of 13679 (<1%); 1% of 2508 picks | 6 (Crowd 11, Duel 10; none 9) | <5%, behind | ×2 below 50% life, ×0.5 above | by play | weak | Breaks even at a third of the time below half |
| Alma Negra | **Fault Line** | 492 of 13192 (4%); 13% of 3860 picks | 10 (Wide Wave 10, Holy Edge 8; none 9) | <5% | A line behind the monster at 35% instead of a circle at 20%: about 0.8× | 0.91 / 0.93 | weak | 0.93× at Terror 4: 40% |
| Alma Negra | **Holy Edge** | 458 of 13192 (3%); 12% of 3860 picks | 8 (Wide Wave 10, Fault Line 10; none 9) | <5% | Half lightning ×0.92 | 1.06 / 1.02 | fine but niche | — |
| Vigor | **Stride** | 138 of 12523 (1%); 64% of 214 picks | 10 (Flight –, Rally 13; none 9) | <5% | ×2 with no monster within 120, 0 otherwise | by play | weak | About 0 in a horde |
| Vigor | **Flight** | 8 of 12523 (<1%); 4% of 214 picks | – (Stride 10, Rally 13; none 9) | <5% | ×2 below 40% life, ×0.5 above | by play | weak | 8 of 12,523: breaks even at a third of the time below 40% |
| Vigor | **Rally** | 68 of 12523 (<1%); 32% of 214 picks | 13 (Stride 10, Flight –; none 9) | <5% | Speed −30% for converted monsters' speed | by play | weak | Needs Conversion; say so |
| Conversion | **Fealty** | 395 of 12395 (3%); 16% of 2472 picks | 7 (Legion 15, Redeemed 9; none 7) | <5%, behind | Converts a champion too, but only one at a time (normally 2-3) | by play | weak | Behind (tier 7 against 15): converts one normal monster when no champion is near; keep the cap |
| Herald of Zakarum | **Crusade** | 506 of 12095 (4%); 8% of 6411 picks | 10 (Lance 10, Trail 10; none 7) | <5% | 5 charges ×0.75; the stop bursts stay full: about 1.25-1.67× | 1.03 / 1.01 | badly worded | The text undersells it (the bursts aren't cut) |
| Herald of Zakarum | **Trail** | 384 of 12095 (3%); 6% of 6411 picks | 10 (Crusade 10, Lance 10; none 7) | <5% | Burning ground on the dashes instead of the stop bursts | 0.99 / 1.00 | fine but niche | 6% of picks; 1.00× at Terror 4 |
| Holy Shock | **Arc** | 614 of 11740 (5%); 61% of 1012 picks | 9 (Wider 10, Thunderhead 10; none 11) | behind | Chains through up to 8 at ×1.5 instead of everything within 190 | by play | weak | Behind (tier 9 against 10-11): better only below 12 monsters; 12 jumps |
| Holy Shock | **Wider** | 164 of 11740 (1%); 16% of 1012 picks | 10 (Arc 9, Thunderhead 10; none 11) | <5% | Reach ×1.7 at ×0.6 | by play | fine | — |
| Holy Shock | **Thunderhead** | 234 of 11740 (2%); 23% of 1012 picks | 10 (Arc 9, Wider 10; none 11) | <5% | ×3 every 3 s, stuns 0.3 s: the same damage | by play | fine | — |
| Blessed Hammer | **Swarm** | 484 of 10857 (4%); 33% of 1454 picks | 6 (Tight Orbit 10, Return 8; none 7) | <5% | 2 more hammers ×0.72: 2.2× at level 1, 1.08× at 8 | 1.07 / 1.07 | fine | — |
| Blessed Hammer | **Tight Orbit** | 341 of 10857 (3%); 23% of 1454 picks | 10 (Swarm 6, Return 8; none 7) | <5% | Close ring ×0.35, about 1.05×, only 33-87 px out | 1.05 / 1.05 | fine | — |
| Defiance | **Last Stand** | 95 of 10117 (<1%); 14% of 693 picks | 9 (Bulwark 11, Rebuke 14; none 7) | <5% | ×2 below 40% life, ×0.5 above | by play | weak | Breaks even at a third of the time below 40% |
| Defiance | **Rebuke** | 30 of 10117 (<1%); 4% of 693 picks | 14 (Last Stand 9, Bulwark 11; none 7) | <5% | Half the guard; melee attackers knocked back | by play | weak | 30 runs: about 10 Damage Reduced for a shove |
| Vengeance | **Burst** | 281 of 10091 (3%); 29% of 961 picks | 9 (Focused 10, Attuned 11; none 7) | <5% | Splash 90 at 20% instead of 40 at half | 1.11 / 1.11 | fine | — |
| Vengeance | **Focused** | 363 of 10091 (4%); 38% of 961 picks | 10 (Burst 9, Attuned 11; none 7) | <5% | Target ×1.25, splash ×0.35 | 0.98 / 0.98 | fine | — |
| Vengeance | **Attuned** | 317 of 10091 (3%); 33% of 961 picks | 11 (Burst 9, Focused 10; none 7) | <5% | The element each resists least, ×0.85 | 1.05 / 1.05 | fine | — |
| Exile | **Echo** | 321 of 9865 (3%); 19% of 1686 picks | 8 (Focused 9, Retribution 10; none 7) | <5% | 2 × 0.52 = 1.04× | 1.08 / 1.08 | fine | — |
| Exile | **Retribution** | 227 of 9865 (2%); 13% of 1686 picks | 10 (Echo 8, Focused 9; none 7) | <5% | Blasts only on a block, 0.45, every 0.8 s at most | 0.00 / 0.00 | fine but niche | Needs him blocked 0.55 times a second |
| Conviction | **Wider** | 115 of 9603 (1%); 22% of 530 picks | 10 (Brand 8, Lingering 8; none 10) | <5% | Reach ×1.8, cut ×0.6: −12 to −29% on monsters in the old reach | by play | fine but niche | — |
| Conviction | **Brand** | 381 of 9603 (4%); 72% of 530 picks | 8 (Wider 10, Lingering 8; none 10) | <5%, behind | The toughest only, ×1.5 cut; gains only on monsters above 25 resistance (the −100 floor) | by play | weak | Behind (tier 8 against 10): every other monster loses Conviction; keep half on the rest |
| Conviction | **Lingering** | 34 of 9603 (<1%); 6% of 530 picks | 8 (Wider 10, Brand 8; none 10) | <5%, behind | Held 3 s after leaving, cut ×0.75 | by play | weak | Behind: monsters come toward him, so the 3 s barely counts; ×0.9 |
| Holy Shield | **Ward** | 248 of 9548 (3%); 19% of 1273 picks | 8 (Retribution 14; none 11) | <5%, behind | The smite goes to the shooter of a blocked missile | – / – | fine but niche | Never worse; behind on 248 runs (tier 8 against 14), likely who takes it, not what it does |
| Rusthandle | **Duel** | 596 of 9178 (6%); 15% of 3917 picks | 7 (Cascade 12, Attuned 11; none 8) | behind | 2 × 0.6 on an elite in reach; others still take the splash | 1.10 / 1.10 | badly worded | "No other monster is struck" is untrue; behind (tier 7 against 11-12) |
| Fist of the Heavens | **Twin Strike** | 213 of 8923 (2%); 9% of 2449 picks | 7 (Storm 9, Judgement 7; none 7) | <5% | Sky bolt twice at 0.6 = 1.2×, holy bolts unchanged | 1.06 / 1.03 | badly worded | The text hides a +20% gain |
| Charge | **Trail** | 76 of 8001 (<1%); 3% of 2729 picks | 8 (Arrival 12, Lance 11; none 8) | <5%, behind | Burning path; burns at Charge level 1's damage, not its level | 0.88 / 0.91 | bugged | Use the skill's level (bug 2) |
| Prayer | **Vigil** | 143 of 7266 (2%); 39% of 363 picks | 7 (Reserve 7, Benediction –; none 5) | <5% | ×2.5 below 40% life, ×0.5 above | by play | fine | — |
| Prayer | **Reserve** | 219 of 7266 (3%); 60% of 363 picks | 7 (Vigil 7, Benediction –; none 5) | <5% | Stores healing above 60%, all at once below | by play | fine | — |
| Prayer | **Benediction** | 1 of 7266 (<1%); <1% of 363 picks | – (Vigil 7, Reserve 7; none 5) | <5% | Heals converted monsters; him −30% | by play | weak | 1 of 7,266: needs Conversion; say so |
| Holy Fire | **Focused** | 205 of 6941 (3%); 16% of 1311 picks | 11 (Pyre 13, Trail 10.5; none 12) | <5% | Half the reach ×1.7: 0.43× at even density | by play | fine but niche | — |
| Holy Fire | **Trail** | 36 of 6941 (<1%); 3% of 1311 picks | 10.5 (Pyre 13, Focused 11; none 12) | <5% | Half the reach; a burning zone every 0.3 s, each its full damage, stacking | by play | fine but niche | About 6.7× standing still on what touches him (bug 13); keep (no nerfs), say it |
| Smite | **Rebound** | 246 of 6866 (4%); 17% of 1468 picks | 9 (Pin 14, Holy Edge 12; none 9) | <5%, behind | ×0.85; the knocked monster hits 3 for 0.3 | 1.08 / 1.08 | fine but niche | Behind (tier 9 against 12-14) on 246 runs; 1.08× at Terror 4 |
| Salvation | **Last Stand** | 16 of 6836 (<1%); <1% of 2121 picks | – (Absorb 9; none 7) | <5% | ×1.5 below 40% life, ×0.6 above | by play | outclassed | Absorb costs nothing (bug 3): 1% of picks |
| Redemption | **Ascension** | 178 of 6572 (3%); 74% of 239 picks | 7 (Sacrament 5; none 7) | <5% | No heals; every 12th, a holy blast | by play | fine | — |
| Redemption | **Sacrament** | 61 of 6572 (<1%); 26% of 239 picks | 5 (Ascension 7; none 7) | <5%, behind | Elite and boss kills heal 8× (3 → 24 life) | by play | weak | Behind: 24 life is nothing in Terror; heal 5% of life |
| Resist Fire | **Absorb** | 217 of 6287 (3%); 68% of 318 picks | 8 (Retort 17; none 12) | <5%, behind | Half the resistance (131 → 65.5); 10% of fire taken heals | by play | bugged | Behind: under Terror's −100 he takes about 3× more fire; −20 like Retort |
| Resist Fire | **Retort** | 101 of 6287 (2%); 32% of 318 picks | 17 (Absorb 8; none 12) | <5% | −20 resistance; a fire hit bursts back | by play | fine | — |
| Sacrifice | **Martyr** | 173 of 6093 (3%); 10% of 1740 picks | 10 (Bloodletting 14, Atonement 15; none 9) | <5% | Costs 3% life; +0.8% damage a 1% missing | 1.07 / 0.94 | badly worded | "None below 20%" reads as free: it doesn't swing at all |
| Bloodrise | **Martyr** | 227 of 5862 (4%); 17% of 1302 picks | 10 (Whirl 9, Hemorrhage 6; none 6) | <5% | Costs 3% life; +0.8% damage a 1% missing | 0.97 / 1.00 | fine but niche | — |
| Bloodrise | **Hemorrhage** | 150 of 5862 (3%); 12% of 1302 picks | 6 (Whirl 9, Martyr 10; none 6) | <5% | 45% over 3 s instead of 30% at once | 0.99 / 0.99 | fine but niche | — |
| Blessed Aim | **Sundering** | 232 of 5826 (4%); 35% of 659 picks | 11 (Executioner 10, Stunning 8; none 8) | <5% | Chance −30%; a separate roll splashes half to 3 | by play | fine | — |
| Blessed Aim | **Stunning** | 52 of 5826 (<1%); 8% of 659 picks | 8 (Sundering 11, Executioner 10; none 8) | <5% | Chance −25%; crits stun 0.4 s | by play | weak | −7% damage for a short stun |
| Resist Cold | **Absorb** | 235 of 5394 (4%); 78% of 302 picks | 10 (Retort 14; none 12) | <5%, behind | Half the resistance; 10% of cold taken heals | by play | bugged | As Resist Fire's |
| Resist Cold | **Retort** | 67 of 5394 (1%); 22% of 302 picks | 14 (Absorb 10; none 12) | <5% | −20 resistance; a cold hit bursts back | by play | fine | — |
| Holy Bolt | **Fan** | 233 of 5341 (4%); 39% of 604 picks | 10 (Lance 5.5, Ricochet 7; none 7) | <5% | 5 bolts ×0.67 in a fan | 1.13 / 1.12 | fine | — |
| Holy Bolt | **Lance** | 99 of 5341 (2%); 16% of 604 picks | 5.5 (Fan 10, Ricochet 7; none 7) | <5%, behind | One slow bolt ×0.95 of all; its wider burst radius is ignored | 1.13 / 1.14 | bugged | Behind (tier 5.5 against 7-10): use the 1.5× radius; faster bolt |
| Resist Lightning | **Absorb** | 233 of 5146 (5%); 77% of 303 picks | 9 (Retort 12.5; none 12) | <5%, behind | Half the resistance; 10% of lightning taken heals | by play | bugged | As Resist Fire's |
| Resist Lightning | **Retort** | 70 of 5146 (1%); 23% of 303 picks | 12.5 (Absorb 9; none 12) | <5% | −20 resistance; a lightning hit bursts back | by play | fine | — |
| Meditation | **Rapture** | 82 of 1903 (4%); 59% of 139 picks | 10 (Contemplation 7; none 7) | <5% | ×2 for 5 s after an elite dies, ×0.5 otherwise | by play | fine | — |
| Meditation | **Contemplation** | 57 of 1903 (3%); 41% of 139 picks | 7 (Rapture 10; none 7) | <5% | No faster recharge; 0.4% life a second | by play | weak | Gives up 48% FCR for 6 life a second |
| Holy Freeze | **Wider** | 67 of 1777 (4%); 27% of 246 picks | 7 (Glacier 13, Deep Freeze 12; none 10) | <5%, behind | Damage reach ×1.7 at ×0.6, slow keeps its reach | by play | fine but niche | Behind on 67 runs |
| Holy Freeze | **Glacier** | 81 of 1777 (5%); 33% of 246 picks | 13 (Wider 7, Deep Freeze 12; none 10) | <5% | No slow; freezes 0.6 s every 3 s, ×3 | by play | fine | — |
| Thorns | **Bramble** | 5 of 1492 (<1%); 7% of 71 picks | – (Spite 6, Duel –; none 5) | <5% | ×0.8 back plus 3 near at half | by play | fine but niche | 5 runs |
| Thorns | **Spite** | 58 of 1492 (4%); 82% of 71 picks | 6 (Bramble –, Duel –; none 5) | <5% | Missiles that hit him take back half (physical only) | by play | badly worded | Say physical missiles only |
| Thorns | **Duel** | 8 of 1492 (<1%); 11% of 71 picks | – (Bramble –, Spite 6; none 5) | <5% | ×2 on elites, ×0.5 on the rest | by play | fine but niche | 8 runs |

### Sorceress

| Skill | Option | Runs (share); of the skill's picks | Median tier (siblings; none) | Why listed | What it does | Ladder Hell / T4 × | Verdict | Suggested fix |
| -- | -- | -- | -- | -- | -- | --: | -- | -- |
| Chain Lightning | **Tether** | 815 of 10211 (8%); 38% of 2148 picks | 5 (Storm Chain 7, Fire Arc 6; none 2.5) | behind | 5 strikes on the nearest (not the toughest), each chaining 4, ×0.5; ends when it dies | 0.82 / 0.83 | bugged | Behind (tier 5 against 7): hold the toughest, move on when it dies |
| Chain Lightning | **Fire Arc** | 463 of 10211 (5%); 22% of 2148 picks | 6 (Storm Chain 7, Tether 5; none 2.5) | <5% | Half fire; her lightning pierce cuts it | 1.04 / 1.08 | fine | — |
| Teleport | **Arrival Nova** | 120 of 8858 (1%); 36% of 335 picks | 6 (Frost Step 6, Ride the Bolt 6; none 4) | <5% | A Nova where she lands, recharge ×1.3 | by play | fine | — |
| Teleport | **Frost Step** | 92 of 8858 (1%); 27% of 335 picks | 6 (Arrival Nova 6, Ride the Bolt 6; none 4) | <5% | Freezes "1 second" (0.25 s in Hell), recharge ×1.3 | by play | badly worded | Freeze after Hell's ÷4 in the text |
| Teleport | **Ride the Bolt** | 123 of 8858 (1%); 37% of 335 picks | 6 (Arrival Nova 6, Frost Step 6; none 4) | <5% | Lightning at Teleport's level along her path, recharge ×1.3 | by play | fine | — |
| Frozen Orb | **Hellfrost** | 300 of 8497 (4%); 21% of 1433 picks | 5 (Shatter 5.5, Return 6; none 3) | <5% | Half fire; her cold pierce cuts it | 0.95 / 1.00 | fine | — |
| Blizzard | **Mantle** | 38 of 7822 (<1%); 3% of 1394 picks | – (Hailstorm 6, Vortex 6; none 3) | <5% | The storm falls around her, ×0.93, but it casts whenever a pack is within 450 | 1.02 / 1.02 | bugged | 38 runs: cast only with a monster within 90 |
| Static Field | **Wider** | 189 of 7696 (2%); 20% of 955 picks | 9 (Bane 6, Static Ground 5; none 4) | <5% | Reach ×1.6, cut ×⅔ | by play | fine | — |
| Static Field | **Static Ground** | 136 of 7696 (2%); 14% of 955 picks | 5 (Wider 9, Bane 6; none 4) | <5%, behind | A 3 s field that cuts each new entrant, recharge ×1.5 | by play | weak | Behind (tier 5 against 6-9): Hell's 50% floor leaves only 1-2 cuts that count |
| Lightning | **Fork** | 310 of 7644 (4%); 32% of 980 picks | 6 (Thunderbolt 6, Firebrand 6; none 4) | <5% | ×0.8 plus two branches at 0.36 | 1.04 / 1.02 | fine | — |
| Lightning | **Firebrand** | 108 of 7644 (1%); 11% of 980 picks | 6 (Fork 6, Thunderbolt 6; none 4) | <5% | Half fire | 1.02 / 1.00 | fine but niche | — |
| Thunder Storm | **Wider** | 239 of 7155 (3%); 13% of 1779 picks | 7 (Wrath 5, Frost Storm 7; none 3.5) | <5% | Bursts twice as wide ×0.65 | 0.91 / 0.92 | fine but niche | — |
| Thunder Storm | **Wrath** | 1277 of 7155 (18%); 72% of 1779 picks | 5 (Wider 7, Frost Storm 7; none 3.5) | behind | First strike on the toughest; every burst 40 → 25 radius (39% area) ×1.4 | 0.93 / 0.97 | badly worded | Behind (tier 5 against 7): "burst tighter" hides a 61% smaller area; 0.97× at Terror 4 |
| Thunder Storm | **Frost Storm** | 263 of 7155 (4%); 15% of 1779 picks | 7 (Wider 7, Wrath 5; none 3.5) | <5% | Half cold | 0.93 / 0.96 | fine but niche | — |
| Frost Nova | **Echo** | 76 of 6539 (1%); 25% of 303 picks | 5 (Deep Freeze 7, Pulse 4.5; none 3) | <5% | A second ring at 0.6, recharge ×1.6: 1.0× | 1.02 / 1.02 | fine | — |
| Frost Nova | **Deep Freeze** | 147 of 6539 (2%); 49% of 303 picks | 7 (Echo 5, Pulse 4.5; none 3) | <5% | Freezes as long as it would chill, radius ×0.9 | 1.01 / 1.01 | fine | — |
| Frost Nova | **Pulse** | 80 of 6539 (1%); 26% of 303 picks | 4.5 (Echo 5, Deep Freeze 7; none 3) | <5% | ×1.7 as often at 0.55 = 0.94× | 0.92 / 0.92 | weak | A pure loss: 0.6 |
| Hydra | **Legion** | 171 of 5998 (3%); 18% of 941 picks | 8 (Champion 6, Tri Hydra 5; none 3) | <5% | 2 hydras a cast at half, up to 10 | 1.12 / 1.12 | fine but niche | — |
| Hydra | **Tri Hydra** | 276 of 5998 (5%); 29% of 941 picks | 5 (Legion 8, Champion 6; none 3) | <5% | Fire, cold and lightning heads, the last two ×1.65 | 0.99 / 0.97 | fine | — |
| Meteor | **Cold Meteor** | 181 of 5779 (3%); 12% of 1531 picks | 7 (Shower 6, Comet 6; none 2) | <5% | Half cold, its ground too | 1.24 / 1.13 | fine but niche | — |
| Chilling Armor | **Frost Barrage** | 171 of 4545 (4%); 33% of 513 picks | 5 (Duel 4, Last Stand 6; none 4) | <5% | 3 bolts ×0.45 each | – / – | fine | — |
| Chilling Armor | **Duel** | 190 of 4545 (4%); 37% of 513 picks | 4 (Frost Barrage 5, Last Stand 6; none 4) | <5% | 2.5× on elites, half on the rest | – / – | fine | — |
| Chilling Armor | **Last Stand** | 152 of 4545 (3%); 30% of 513 picks | 6 (Frost Barrage 5, Duel 4; none 4) | <5% | No miss above 35% life, 3× below | – / – | fine | — |
| Glacial Spike | **Hellfrost** | 61 of 4196 (1%); 11% of 555 picks | 7.5 (Avalanche 7, Icicle 5.5; none 2) | <5% | Half fire | 1.12 / 1.16 | fine but niche | 1.16× at Terror 4 |
| Fire Ball | **Cluster** | 177 of 4165 (4%); 35% of 505 picks | 6 (Great Ball 6, Frostfire 5; none 4) | <5% | Burst ×0.8 plus 3 bomblets at 0.45 | 1.01 / 1.03 | fine | — |
| Fire Ball | **Frostfire** | 83 of 4165 (2%); 16% of 505 picks | 5 (Cluster 6, Great Ball 6; none 4) | <5% | Half cold | 1.13 / 1.21 | fine but niche | 1.21× at Terror 4 |
| Fire Wall | **Frostfire** | 62 of 2834 (2%); 15% of 410 picks | 7 (Crossfire 6, Pyre 6; none 3) | <5% | Half cold | 1.03 / 1.06 | fine but niche | — |
| Fire Wall | **Crossfire** | 56 of 2834 (2%); 14% of 410 picks | 6 (Frostfire 7, Pyre 6; none 3) | <5% | Two walls at 0.5 | 1.00 / 1.00 | fine but niche | — |
| Charged Bolt | **Lance** | 107 of 2617 (4%); 35% of 305 picks | 7 (Split 5, Orbit –; none 4) | <5% | ×0.9, a straight line | 1.02 / 1.05 | fine | — |
| Charged Bolt | **Orbit** | 35 of 2617 (1%); 11% of 305 picks | – (Lance 7, Split 5; none 4) | <5% | Sparks circle 1.5 s, ×0.88 | 1.00 / 1.01 | weak | 35 runs: the circling adds no hits (sparks die on their first) |
| Ice Bolt | **Return** | 45 of 2451 (2%); 37% of 121 picks | 5 (Frost Lance –, Shatter 6; none 3) | <5% | ×0.35 a hit out and back; turns at 224 px though it aims to 450 | 1.01 / 1.01 | bugged | Turn at its target's distance |
| Ice Bolt | **Frost Lance** | 30 of 2451 (1%); 25% of 121 picks | – (Return 5, Shatter 6; none 3) | <5% | No pierce, ×1.1, freezes "0.6 s" (0.15 s in Hell) | 1.10 / 1.10 | fine | — |
| Ice Bolt | **Shatter** | 46 of 2451 (2%); 38% of 121 picks | 6 (Return 5, Frost Lance –; none 3) | <5% | ×0.9, 3 shards at 10% | 1.10 / 1.10 | fine | — |
| Nova | **Echo** | 56 of 2328 (2%); 24% of 237 picks | 6.5 (Cold Snap 5, Pulse 4; none 6) | <5% | A second ring at 0.6: 1.0× | 0.99 / 0.99 | fine | — |
| Nova | **Cold Snap** | 84 of 2328 (4%); 35% of 237 picks | 5 (Echo 6.5, Pulse 4; none 6) | <5% | Half cold: 0.94× on the Terror horde | 0.94 / 0.94 | fine but niche | — |
| Nova | **Pulse** | 97 of 2328 (4%); 41% of 237 picks | 4 (Echo 6.5, Cold Snap 5; none 6) | <5%, behind | ×1.7 as often at 0.55 = 0.94× | 0.93 / 0.93 | weak | Behind: a pure loss; 0.6 |
| Shiver Armor | **Reactive** | 26 of 1803 (1%); 45% of 58 picks | – (Duel –, Last Stand –; none –) | <5% | A frost nova at 20% instead of the blow back; misses halved | – / – | fine | — |
| Shiver Armor | **Duel** | 12 of 1803 (<1%); 21% of 58 picks | – (Reactive –, Last Stand –; none –) | <5% | 2.5× on elites, half on the rest | – / – | fine | — |
| Shiver Armor | **Last Stand** | 20 of 1803 (1%); 34% of 58 picks | – (Reactive –, Duel –; none –) | <5% | No miss above 35% life, 3× below | – / – | fine | — |
| Frozen Armor | **Reactive** | 25 of 1789 (1%); 38% of 65 picks | 8 (Last Stand –, Brittle –; none –) | <5% | A 0.5 s nova (0.125 s in Hell) every 3 s; misses halved | by play | weak | A bad trade in Terror |
| Frozen Armor | **Last Stand** | 16 of 1789 (<1%); 25% of 65 picks | – (Reactive 8, Brittle –; none –) | <5% | No miss above 35% life, 3× below | by play | weak | Zero above 35% |
| Frozen Armor | **Brittle** | 24 of 1789 (1%); 37% of 65 picks | – (Reactive 8, Last Stand –; none –) | <5% | +25% while frozen; freezes half as long | by play | fine but niche | — |
| Ice Blast | **Ricochet** | 20 of 1039 (2%); 27% of 75 picks | – (Glacier 8, Hellfrost –; none 2) | <5% | ×0.65, 2 bounces at half | 0.65 / 0.65 | fine but niche | — |
| Ice Blast | **Glacier** | 45 of 1039 (4%); 60% of 75 picks | 8 (Ricochet –, Hellfrost –; none 2) | <5% | One bolt ×1.15, freezes twice as long | 1.13 / 1.13 | fine | — |
| Ice Blast | **Hellfrost** | 10 of 1039 (<1%); 13% of 75 picks | – (Ricochet –, Glacier 8; none 2) | <5% | Half fire | 1.00 / 1.00 | fine but niche | — |
| Inferno | **Fan** | 25 of 1027 (2%); 42% of 59 picks | – (Napalm –, Frost Breath –; none 4) | <5% | An 85° cone | 1.01 / 1.00 | fine | — |
| Inferno | **Napalm** | 23 of 1027 (2%); 39% of 59 picks | – (Fan –, Frost Breath –; none 4) | <5% | ×0.8; fires where the flames end | 1.05 / 1.03 | fine | — |
| Inferno | **Frost Breath** | 11 of 1027 (1%); 19% of 59 picks | – (Fan –, Napalm –; none 4) | <5% | Half cold | 0.99 / 1.07 | fine | — |


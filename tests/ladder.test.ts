// The archetype power ladder's guard (HOR-1156, tools/balance/ladder.ts): a small, fast cut of it (Terror 1, its five
// acts, 8 s of horde each), so a change can't push one of D2's builds out of the band unseen. Every archetype's kills a
// second and boss damage a second sit within BAND (0.5-2×) of the cut's median, and its kills at least BAND[0] of the
// top archetypes' (TOP: the user's rule, 19 Oct, parity by raising the weak, never cutting the strong). Those out of it
// today are pinned in OPEN as `test.fails`, so the guard passes now and flips (fails, to be moved out of OPEN) once a
// fix brings one in. It needs the extracted catalog under public/d2 (classArena.ts); without it (CI) it skips.
// `npm run balance:ladder` plays the whole ladder.
import { describe, expect, test } from 'vitest';
import { extracted } from './classArena.ts';
import { ARCHETYPES, BAND, ladder, STAGES, TOP, type Row } from '../tools/balance/ladder.ts';
import { warlockInstalled } from '../src/game/classes/warlockInstalled.ts';

const CUT = STAGES.find((s) => s.id === 'terror1')!;

/**
 * Out of the band in the cut today, by measure (`${archetype}:kills`, `:boss` against the median, `:top` kills against
 * the top), as measured on HOR-1155's branch and moved out as HOR-1156's fixes bring each in. The Javazon's kills sat
 * over 2× the median: by the user's rule the others came up to her, and she left OPEN as they did (HOR-1173).
 * The Whirlwind Barbarian's boss damage went over 2× the median as Frenzy came up (HOR-1186, HOR-1191), and back
 * under it as the ranged builds' came up (HOR-1156's fourth round). The Lightning Sorceress's and the Summoner's rose
 * then too, but less than the median: under half of it, they are that round's open goal with the other ranged builds.
 * The Auradin (HOR-1138) came in under the band, and its lower median brought the Lightning Sorceress's boss damage
 * in and put the Whirlwind's just over. HOR-1029's elements took the Trapsin's sentries off what's immune to them.
 * HOR-1138's holy auras on his blows brought the Auradin's kills into the band; his boss damage went over it with the
 * Zealot's and the Smiter's (Conviction's -125% on Holy Shock's lightning), and the Trapsin's kills sat just under.
 * The batch after 20261020.2 (HOR-1259's melee, HOR-1138's auras, HOR-1272's cast rate) lifted the median boss damage
 * past the Lightning Sorceress's again: 0.43×, out (HOR-1374). Thunder Storm's two strikes on a lone boss brought her
 * to 0.45× (HOR-1374). She stays out: her lightning stands to Meteor and to D2 1.14 as skills.txt has it, Static Field
 * already takes 4 of each 10 she deals a boss, and only about twice her lightning shows in the band (HOR-1374's numbers).
 * HOR-1032's Holy Bolt doubled on every arena monster (castWorld's dummies are all of the fallback kind 'zombie') and
 * now on the undead alone, as in a run: the Hammerdin's boss damage came down to what a run deals, the median with
 * it, and the Whirlwind's went just over 2×. The top 3's kills rose with HOR-1033 (gear's +skills reach the mages),
 * and the Wind Druid fell just under half of them (0.49×): the next to come up.
 * HOR-1034's Corpse Explosion, half physical as D2's, lifted the three Necromancers' kills past the others (Hell's
 * fire-resistant packs took the whole blast as fire): the top 3 rose with them, and the Martial Arts Assassin, the Wind
 * Druid and the Fire Druid fell under half of it, the next to come up.
 * Concentration off the Paladin's other magic (HOR-1389: Holy Bolt, Fist of the Heavens' bolts, Exile's blast) lowered
 * the Paladins' boss damage and the median with it, and with HOR-1041 and HOR-1042 the Summoner's boss damage came into
 * the band.
 * HOR-2068's holy pulses with their Resist auras' and Salvation's synergies add the Auradin's horde damage in every act,
 * but the cut's Act IV now plays a stall: his Charge and Herald of Zakarum chase champions across the arena while the
 * horde walks after him (15 of its 20 s idle), and his kills fell to 0.46× the top 3's. Over six seeds an act his kills
 * are where they were (Terror 1 23.60 a second, 23.64 with it; Hell 22.09, 22.12): it's the seed, not the auras.
 * HOR-2253 put Heart of Wolverine's damage into the blow's pool, as D2 adds a skill's Enhanced Damage to Strength's,
 * and kept gear's +skills off Spirit Keeper and Ravenlore (D2 items): it had multiplied the Fury Werewolf's blows 7.85
 * times at Terror. His boss damage came down from 11.4× the median to 2.4× (still just over, with the Frenzy's and the
 * Whirlwind's), and his kills from 1.06× to 0.90× the median, 0.48× the top 3's in the cut: under half, with the Wind
 * and Fire Druids. Raising him is the user's rule, never a bug's multiplier back.
 * HOR-2253's second fix added Heart of Wolverine's damage to Summon Grizzly's on the pack (one damagepercent in D2),
 * where the two had multiplied: his Grizzly's blow fell to 0.42 of what it was, and his boss damage into the band
 * (1.81×); his kills stayed (0.90×, 0.48× the top 3's).
 * The Avenger (HOR-2288, Rusthandle) came in at 0.6× the median's kills and 1.6× its boss damage, but a third of the
 * top 3's kills: his auras are Conviction and the resist auras, not the physical ones the other melee Paladins stack.
 * HOR-2273 made the Druid's beasts strike as his wereforms do (the wolves' bites sweep, the Grizzly's swipe splashes)
 * and kept Grizzly's damage on the wolves whichever card raises them: the Fury Werewolf's pack lifted his kills from
 * 0.48× the top 3's to 0.60× (1.15× the median), and he left OPEN; his boss damage 1.78× → 1.88×.
 * HOR-2408 let every -% to an element break its immunity at a fifth, and made the Sorceress's three masteries -% to
 * Enemy Resistance of their element (a quarter of Cold Mastery's D2 curve: -29 at the fifth level), where they were
 * +% damage. The Meteor Sorceress's kills rose from 1.09× to 1.96× the median and the Lightning Sorceress's from 1.13×
 * to 1.54×, her boss damage 0.71× to 0.54× (+278% lightning damage was worth more on a boss of no resistance), and the
 * Meteor joined the top 3: the Bowazon's kills fell to 0.49× of theirs, the next to come up.
 * HOR-2843 gave Blessed Hammer and Zakarum's Hand D2's +50% against the undead and demons: the Hammerdin's boss damage
 * rose from 0.89× to 1.02× the median, and the Auradin's kills, his hammers among his skills, from 0.45× to 0.53× the top
 * 3's (in the band, out of OPEN). The cut's Zealot and Smiter, who also throw hammers, fell to 0.49× and 0.48× of them
 * (0.53× and 0.52×), and the Lightning Sorceress's boss damage to 0.48× the median as the Paladins' rose: no blow of
 * theirs is weaker (a hammer only gains), their seeded acts play out differently.
 * HOR-1267's army at D2's counts raised the Summoner's boss damage (0.50× → 0.60× the median), and the median with it:
 * the Whirlwind's came back under 2× (2.06× → 1.99×).
 * The Druid Summoner joined the ladder (HOR-2273: measured beside it since HOR-2253): his pack, sweeping as his forms
 * do, clears 0.79× the median and hits a boss 1.13×, but 0.41× the top 3's kills: under half, the next to come up.
 * HOR-2962 gave Chain Lightning a Lightning bolt's hit (D2's ratio between them, 2.9 times what it hit) and Lightning a
 * recharge a fifth shorter: the Lightning Sorceress's boss damage rose from 0.48× to 0.58× the median, and she left OPEN.
 * HOR-2964 fixed the Assassin's shadows (they hit no boss, and took none of her weapon) and Mind Blast (less than its
 * hammer), and gave her trap evolutions 1.5× D2's ratio: the Trapsin's kills rose into the band and left OPEN; her
 * boss damage and the Blade Fury's kills are still under it.
 * HOR-3040 had the Necromancer's curses go for the nearest monster without them (the boss still first): the Poison
 * Necromancer's kills in the cut, one of the top 3, came to 1.6% fewer as its seeded acts played out differently (over
 * 8 seeds, Normal Act V and Terror 1, the curse builds' kills moved within ±1.3%, both ways), and the Bowazon's and the
 * Zealot's kills, unchanged, rose from 0.493× to 0.501× the top 3's: in the band, out of OPEN, at its edge.
 * HOR-3151 let a Druid's forms gate nothing: the Fury Werewolf, who holds Maul too, now strikes with both forms at once
 * (the turns had kept his bear away) and holds both forms' bonuses, and his boss damage went over the band, 2.09× the
 * median: the owner's buff for the Druid.
 * HOR-3180 had a standing Paladin's Charge run at the nearest monster past CHARGE_MIN, not a lunge at one touching him
 * with no way home: in the cut, where the hero stands, the Hammerdin's kills rose 21.5 → 25.2 a second, the Zealot's
 * 20.3 → 21.3, the Smiter's 19.8 → 20.9 (0.488× → 0.514× the top 3's: in the band, out of OPEN); no boss damage moved.
 * HOR-3382 stopped Widowmaker's arrows after 9 monsters, where her Pierce sent them on at every hit: the user's
 * exception to raising the weak, for this one skill, from the live Terror boards (Widowmaker Amazons cleared tiers 1-15
 * in 2:18 against 3:08 for her Lightning Fury and 4:10-5:25 for every other class). The Bowazon's kills fell from
 * 0.501× to 0.45× the top 3's: out of the band in the cut, pinned in OPEN.
 * HOR-3411 had the skills that carry the hero to a monster (Charge, Herald of Zakarum, Leap, Leap Attack, Whirlwind,
 * Dragon Flight) go for the thickest pack in reach, not the nearest or the toughest one: the five Paladins' kills in the
 * cut rose 31-43% (the Hammerdin's 23.7 → 32.7 a second, the Smiter's 20.9 → 29.9), and the median, which they sat at,
 * from 21.4 to 27.5. The Martial Arts Assassin's kills, as they were (13.4 → 13.3), fell from 0.63× to 0.48× the median:
 * out of the band in the cut, pinned in OPEN, the next to come up.
 * HOR-3526 grew a spell's, trap's and summon's damage with gear's +skills along D2's curve, a gear level 2.5 of D2's:
 * the Wind, Fire and Summoner Druids' kills rose 15-23% and the Trapsin's 10-22% in the cut, into the band against the
 * top 3's (out of OPEN), and the median kills with them. The Martial Arts Assassin's, unchanged, fell from 0.5× to
 * 0.47× it: out of the band in the cut, pinned in OPEN.
 * HOR-4195 grew the Sorceress's, the Necromancer's, the Druid's and the Assassin's spells, traps and summons 4 of D2's
 * levels a gear level, and gave Lightning, Chain Lightning, Fury, the blades and Death Sentry's shots a pace past D2's:
 * the Sorceress's three builds became the cut's top 3 kills, and the Whirlwind Barbarian's kills, unchanged, fell from
 * the band to 0.49× theirs, the Trapsin's, which rose, to 0.50× (just under): both pinned in OPEN. The median boss
 * damage rose with them and the Frenzy Barbarian's, unchanged, came into the band: out of OPEN. With the bugs folded
 * into it (HOR-4136's synergies from an evolution, HOR-4044's Death Sentry blast) and Phoenix Strike's pace (HOR-3525),
 * the Trapsin's boss damage and the Martial Arts Assassin's kills came into the band (out of OPEN), and the Frenzy
 * Barbarian's kills, unchanged, and the Druid Summoner's, which rose, fell to 0.49× the top 3's: pinned in OPEN. Her
 * traps' D2 shots and flames from her other traps' hard points and their pace (TRAP_BOOST) brought the Trapsin's kills
 * back over half the top 3's: out of OPEN (0.53 with HOR-4161 in too).
 * HOR-4166 made the casters' cast rate cap soft, every haste at half past 200 up to 250: the Meteor and Blizzard Sorceresses'
 * kills in the cut rose to 39.8 and 39.1 a second, beside the Bone Necromancer's 40.0 as the top 3. The Trapsin's 19.1
 * fell to 0.48× theirs and the Wind Druid's 19.7 to 0.496×: out of the band in the cut, pinned in OPEN. The Martial Arts
 * Assassin's kills rose to 0.54× the median (in the band, out of OPEN).
 * HOR-4161 had a critical strike double a hit's physical part alone, as D2's (the owner's call, 28 Oct): the Trapsin's
 * Sentries' lightning crits no more, and her kills fell from 0.50× to 0.45× the top 3's: out of the band in the cut,
 * pinned in OPEN. The median kills fell with the Amazons' (Javazon 29.4 → 25.3, Bowazon 17.3 → 14.3), so the Martial
 * Arts Assassin's kills, 13.3 → 13.8, rose from 0.48× to 0.54× it, and the Fury Druid's boss damage from 2.19× to
 * 1.77× the median: both in the band, out of OPEN.
 * With every class branch merged (28 Oct, batch/next), the casters' cast rate (HOR-4166) lifted the top 3 again and
 * the Trapsin's kills read 0.45× theirs. Her traps' pace sized on the merged batch (HOR-4195, TRAP_BOOST ×1.2 → ×1.5)
 * took them to 0.52× (14th of 22 in the cut): out of OPEN.
 * HOR-4340 gave the four casters' skills learned again beside their own evolutions those evolutions' synergies, a
 * level each (Poison Dagger +10% from each of Poison Explosion and Poison Nova): no archetype left the band (the Meteor
 * Sorceress's boss damage 1.86× → 1.91× the median, the Wind Druid's kills 0.99× → 1.03×), and the median kills dipped,
 * so the Blade Fury Assassin's, unchanged, rose from 0.49× to 0.500× it: in the band, out of OPEN, at its edge.
 * HOR-4210 had Dragon Flight's kick explode in Dragon Tail's fire: the Martial Arts Assassin's kills rose from 15.7 to
 * 17.4 a second (0.57× → 0.63× the median, 0.32× → 0.35× the top 3's: still pinned in OPEN), her boss damage 0.97× →
 * 0.99×; no other archetype left the band or came into it.
 * HOR-4537 had gear's "+N to <skill>" give a hero her class's skill she hasn't learned: the Blade Fury Assassin's gear
 * (+1 Wake of Fire, +2 Inferno) lays those traps beside hers, only in free places (assassin.ts trapRoom). Her kills
 * fell from 13.9 to 13.4 a second (0.50× → 0.48× the median, about 2% over six seeds), out of the band she sat at the
 * edge of; the Martial Arts Assassin's, with the same gear, held within the seeds' spread. No other archetype moved.
 * HOR-5412 had each trap take only the place trapRoom makes it, counted after its displacement, with no second trap
 * retired on top, and Lightning Sentry rank with Death Sentry, so every sentry fires all its shots. The Trapsin's kills
 * rose 37.0 → 37.6 a second (her boss damage 0.97× → 0.90× the median, in the band); the Blade Fury Assassin's (three
 * sentries and her gear's traps beside her blades) fell from 16.0 to 15.2, 0.50× → 0.48× the median: out of the band in
 * the cut, pinned in OPEN; which of the two changes moves her wasn't isolated. In the depth test's bot runs she rose
 * (T60 0.23× → 0.26× the Martial Arts Assassin's kills). Poison Nova's ring at D2's 302 px raised the Poison
 * Necromancer's kills 49.6 → 50.7; no other archetype moved.
 * HOR-4794 added the Throw Barbarian, the live boards' most played (Double Throw and Lacerator beside Frenzy, Battle
 * Cry, Taunt and Grim Ward): his kills are in the band, his boss damage 2.16× the median, pinned in OPEN. No other
 * archetype left the band or came into it.
 * HOR-4502 had a crit double at least the blow a weapon's elements came on top of (strikes.ts critPart), where their
 * share of the whole hit had come off it: the Fury Werewolf's boss damage rose from 1.83× to 2.03× the median, over it,
 * pinned in OPEN; the Zealot's and the Smiter's rose too (2.54× → 2.93×, 2.71× → 3.17×, OPEN already). The Javazon's
 * kills went from 0.52× to 0.49× the top 3's, just under: nothing in it lowers a hit, the cut's crits only land
 * otherwise. Raise her, never the fix back (the user's rule).
 * HOR-5220's Inner Sight at D2's reach, 20 subtiles where it was 260, brought her kills back over half the top 3's.
 * HOR-5249 counted the casters' synergies at D2's points (Fire Ball takes Meteor's 20, 140%), put Claw Mastery, Iron
 * Maiden and Revive on D2's numbers and Sacrifice on Attack's pace: the Meteor Sorceress's kills and boss damage went
 * to 2.06× and 2.08× the median, over it, and with the top 3's kills risen the Javazon (0.46×), the Trapsin (0.47×) and
 * the Throw Barbarian (0.47×) fell under half of them, the Javazon's and the Bowazon's boss damage under half the
 * median (0.47×, 0.42×): pinned in OPEN, theirs to come up (HOR-5255). The Blade Fury Assassin's kills, the Throw
 * Barbarian's and the Fury Werewolf's boss damage came into the band and left OPEN.
 * HOR-5256 grew the Assassin's charge releases with gear's +skills by D2's own columns, as her traps grow, and gave
 * each of Phoenix Strike's missiles its own synergy: the Martial Arts Assassin's kills came over half the top 3's and
 * left OPEN.
 * HOR-4942 (HOR-5259, HOR-5407): Corpse Explosion as D2's (its blast and its reach), and Energy's spell damage by class,
 * the Necromancer's 1.5% a point and every other class's 1% (it was 2% for all, HOR-5342). The owner steers by the live
 * heroes' wall and the DPS test, where the Necromancer now sits in the band (872 kills a minute predicted, 0.75 of the
 * classes' middle at Terror 100), not by these fixed kits: so what left the band here is pinned, his to read, not to
 * steer by. The Bone and Poison Nova Necromancers' kills went over twice the median (2.04×, 2.11×), and with them in
 * the top 3 the Auradin (0.49×), the Martial Arts Assassin (0.48×) and the Fury Werewolf (0.44×) fell under half its
 * kills: pinned in OPEN. With the Sorceress back at 1%, the Meteor Sorceress's kills and boss damage came into the band
 * (they were 2.06× and 2.08×), and the Poison Nova Necromancer's boss damage with his Energy: all three left OPEN.
 * HOR-4942's bone kit wears the live bone heroes' resistances in Hell and Terror (Skin of the Vipermagi for Arkaine's
 * Valor, Wisp Projector for a Stone of Jordan), so the depth test's bone row reads survival as theirs does: at Terror
 * 100 it took 1.78 times the raw damage reaching it, 252 deaths over 4 seeds, where they take 0.15 times; now 88. The
 * cut measures no damage taken, and Vipermagi's skills and cast rate raise the Bone Necromancer's kills into the top
 * 3: the Zealot (0.49x), the Smiter (0.50x) and the Wind Druid (0.50x) fall just under half of them, pinned in OPEN.
 * HOR-4942's Venom: the Assassin's own leaves D2's dose, 435 a blow at level 5 (it was 80 over 2 s). The Martial Arts
 * Assassin's kills rose to 0.51× the top 3's (0.48×) and left OPEN, and with the median kills risen the Bone
 * Necromancer's came under twice it (2.04× → 1.96×) and left OPEN. The Blade Fury Assassin's, which rose a little too,
 * fell from 0.501× to 0.492× the median: pinned in OPEN.
 * HOR-5391's floor under a weapon blow's physical part (gear's and auras' elements no longer take it below the blow
 * without them on a monster resisting them, nor a crit's extra) raised the Blade Fury Assassin's kills from 0.47× to
 * 0.55× the median, and he left OPEN for them; the Javazon's from 0.38× to 0.43× the top 3's, still out.
 * HOR-5261's item skills at D2's level: the Summoner's Boneshade casts D2's level 2 Bone Spirit, where its line grew it
 * past a maxed one by the class's rate, and his boss damage, the median, fell ×0.94: the Meteor Sorceress's, unchanged,
 * went from 1.92× to 2.04× it, pinned in OPEN. The Javazon's Thunderstroke casts D2's one Lightning bolt (×0.90 kills),
 * and with them the top 3's kills moved: the Wind Druid's kills came to half of theirs and left OPEN.
 * HOR-5884, an item's skill at D2's own numbers: Azurewrath's Sanctuary, which the Paladins wield at Terror, is D2's
 * (its reach, a knockback step rather than a throw out past its edge, a pulse every 2 s), their kills ×0.90 to ×0.95;
 * and "+N is N", the Bone Necromancer's Boneshade lines on his Bone Spear and Bone Spirit N of D2's levels, 0.4 of his
 * (boss ×0.83). The median kills fell, and the Meteor Sorceress's (2.06×) and the Summoner's (2.13×), unchanged, went
 * just over twice it, pinned in OPEN. With "+N gives N" of this game's levels again and an item's casts at its class's
 * counts (the owner's later call, the same day), the Summoner's Boneshade Bone Spirit came back and the median boss
 * damage with it: the Meteor Sorceress's boss damage is under twice it again, out of OPEN.
 * HOR-6337, D2's weapon recipe for the physical part of the weapon skills (the elements gear and auras add as before)
 * and attack speed for weapon attacks: the weapon kits' kills and boss damage moved with their weapons. The Javazon's
 * boss damage came into the band, out of OPEN; the median kills moved and the Meteor Sorceress's and the Summoner's
 * kills, unchanged, came under twice it, out of OPEN; the median boss damage fell and the Meteor Sorceress's, unchanged,
 * went to 2.07× it, pinned in OPEN. The owner steers by the live heroes' wall, where every class sits at ×0.85 to ×1.12
 * of live code.
 * HOR-7085 (determinism on main: the world's own random numbers, cosmetic draws apart, fdlibm as the simulation's
 * math) changed no number, but the cut's seeded acts draw another stream: every archetype moved a few percent either
 * way (the median kills ×0.98), and the Martial Arts Assassin's kills most, 1.00× → 1.09× the median, 0.47× → 0.52×
 * the top 3's: in the band, out of OPEN. Its review's fixes moved them again (a recast carries what its step ran past the
 * recharge, so short recharges cast a little more often at the tick, and items' save ids draw from a stream of their
 * own): the Martial Arts Assassin's kills came back to 0.50× the top 3's, just under: pinned in OPEN again.
 * HOR-7534, the casters' scaling with deep gear (the owner, 9 Nov): gear's +% skill damage and the Sorceress's masteries'
 * new +% damage as D2's own pool, and Revive growing as Raise Skeleton does. The Meteor Sorceress's kills went from
 * 1.90× to 2.11× the median (her masteries at 1/40 of D2's curve), pinned in OPEN; the median boss damage rose with
 * the Summoner's Revive and the Sorceresses', and the Javazon's (0.53× → 0.45×) and Poison Nova's (0.58× → 0.49×),
 * unchanged, went under half of it, pinned in OPEN. These mid kits already had the casters on top while the deepest
 * live casters trail every attacker by ×3-4 in damage: the change is sized on max-Forge live heroes at Terror 400-600.
 * At the owner's 1/20 (10 Nov) the Meteor's kills are 2.32× and the Blizzard Sorceress's 2.05×, pinned in OPEN, and
 * the Wind Druid, unchanged, fell to 0.49× the top 3's kills as theirs rose, pinned too.
 * Past D2 (the owner, 10 Nov), the Assassin's traps and charge releases take her weapon's Attack Damage and her traps
 * her physical pool, and her shadows fight with her skills: her kills came into the band (Trapsin 0.96× → 1.49× the
 * median, Martial 1.00× → 1.23×, Blade Fury 0.59× → 1.07×), out of OPEN with the Blade Fury's boss damage, and the
 * median rose under the Blizzard's and Poison Nova's kills, out of OPEN too. Her boss damage went over twice the
 * median (Martial 2.54×, Trapsin 2.06×), pinned in OPEN with the melee Paladins': the change is sized on the max-Forge
 * live Assassin at Terror 250-600, where she killed a third of the other classes and now sits among them. Merged into
 * batch/next, the Blade Fury's kills came to half the top 3's, out of OPEN too.
 * The opening release's trial merge (online/next's HOR-7085 stream with HOR-7534): the Martial Assassin's top share and
 * the Trapsin's boss damage came into the band, out of OPEN; the Blizzard Sorceress's kills, 2.04× the median, went
 * just over, pinned in OPEN again.
 * HOR-8656 (plan C) made gear's fire, cold, lightning and magic on a weapon skill D2's flat average, where they rode the
 * skill's old blow and Attack Damage: the Avenger's kit, whose Vengeance weapon blow carried its gear's elements that
 * way, fell to 0.44× the median kills, out of the band, pinned in OPEN; the Zealot's and the Smiter's boss damage came
 * into the band, out of OPEN.
 * HOR-9040 measured what auras add against one base's damage (items.ts AURA_REFERENCE_AVERAGE), not the worn base's:
 * the Auradin's kills rose to the median and 0.487× → 0.500× the top 3's, in the band, out of OPEN, and with the median
 * risen the Blizzard Sorceress's kills (2.05× → 2.00×) and the Bone Necromancer's (2.02× → 1.97×), unchanged, came under
 * twice it, out of OPEN.
 * HOR-9182 made Cold Mastery and Lightning Mastery multiply their trees as Enchant does fire (8% a level, gear's
 * +skills in), for a second archetype at the deep tiers, where all 8 deepest live Sorceresses were fire. The cut's kit
 * holds both masteries at 21: the Blizzard Sorceress's kills went to 2.80× the median and her boss damage to 2.63×, the
 * Lightning Sorceress's to 2.68× and 2.89×, and as the top 3 rose with them the Auradin (0.37×), the Fire Druid (0.38×),
 * the Martial Assassin (0.49×) and the Blade Fury (0.50×), unchanged, fell under half their kills: all pinned in OPEN.
 * The owner, 6 Dec: "terror tier 1 is not relevant. whats relevant its the capability of push on TZ high tier levels".
 * HOR-9203 made Concentration multiply the Paladin's hammers and Fist of the Heavens as the Sorceress's masteries do
 * her trees (8% a level, gear's +skills in; the owner, 6 Dec: "yes, go with 8%"), for a second Paladin archetype at
 * the deep tiers, where all 8 deepest live Paladins were Zealots. With the cut's Concentration at 21 the Hammerdin's
 * kills went to 2.53× the median and his boss damage to 3.81×: pinned in OPEN, by the owner's line above.
 * HOR-9238 made Bone Wall and Lower Resist multiply the Necromancer's bone and poison spells as Skeleton Mastery does his
 * summons (20% a level, gear's +skills in; the owner, 8 Dec, on 20%: "then do that"), where his Poison and Bone walled
 * some 880 tiers before the Summoner. With both at the cut's 21 his kills went to 2.77× the median (Bone), 2.49×
 * (Poison) and 2.46× (the Summoner, whose cut kit casts bone spells), and Bone's boss damage to 2.50×, the Summoner's
 * to 2.03×. The median boss damage rose with them: the Avenger (0.32×), the Whirlwind (0.34×), the Frenzy (0.49×), the
 * Wind (0.44×) and Fire (0.44×) Druids, the Fury (0.47×) and the Druid Summoner (0.31×), unchanged, fell under half of
 * it, all pinned in OPEN by the owner's line above; the Blizzard, Lightning and Meteor Sorceresses', the Martial
 * Assassin's and Poison's boss damage came into the band, out of OPEN.
 * HOR-9425 gave her fire traps 20% more and her three blades synergies with each other (the owner, 14 Dec): the Blade
 * Fury Assassin's kills rose to 0.503× the top 3's, in the band at its edge, out of OPEN; the Trapsin's read 1.59× the
 * median, her boss damage 1.19×.
 */
const OPEN = new Set<string>([
  'auradin:boss',
  'avenger:kills',
  'avenger:top',
  'bowazon:top',
  'whirlwind:top',
  'frenzy:top',
  'druidSummoner:top',
  'javazon:top',
  'bowazon:boss',
  'throw:top',
  'fury:top',
  'zealot:top',
  'smiter:top',
  'meteor:kills',
  'javazon:boss',
  'wind:top',
  'blizzard:kills',
  'lightning:kills',
  'auradin:top',
  'fire:top',
  'martial:top',
  'hammerdin:kills',
  'hammerdin:boss',
  'bone:kills',
  'bone:boss',
  'summon:kills',
  'summon:boss',
  'poison:kills',
  'avenger:boss',
  'whirlwind:boss',
  'frenzy:boss',
  'wind:boss',
  'fire:boss',
  'fury:boss',
  'druidSummoner:boss',
  // The Warlock's (HOR-4429), with D2S_WARLOCK and his files extracted, measured against the seven classes' builds alone
  // (ladder.ts ladder): his Chaos and Fire builds clear 2.0-2.1 times the median's kills in the cut, as the Sorceress's
  // and the Necromancer's casters do (pinned above), while their horde damage sits in the band of the classes' bests from
  // Hell to Terror 700 (docs/balance/2026-12-15-warlock.md).
  ...(warlockInstalled ? ['chaos:kills', 'fireWarlock:kills'] : []),
]);

describe.skipIf(!extracted)('every D2 archetype within the band of the others (HOR-1156)', () => {
  let rows: Row[] | null = null;
  const cut = () => (rows ??= ladder(ARCHETYPES, [CUT], 8));
  const inBand = (x: number) => x >= BAND[0] && x <= BAND[1];
  const measures = {
    kills: (r: Row) => [r.killsX, inBand(r.killsX), 'the median'] as const,
    boss: (r: Row) => [r.bossX, inBand(r.bossX), 'the median'] as const,
    top: (r: Row) => [r.killsTop, r.killsTop >= BAND[0], `the top ${TOP}'s kills`] as const,
  };
  const cases = ARCHETYPES.flatMap((a) => (Object.keys(measures) as (keyof typeof measures)[]).map((m) => [`${a.id}:${m}`, a.id, m] as const));
  test('OPEN names only archetypes and measures the guard has', () => {
    for (const key of OPEN) expect(cases.some(([k]) => k === key), key).toBe(true);
  });
  for (const [key, id, m] of cases) {
    const check = () => {
      const [x, ok, of] = measures[m](cut().find((row) => row.archetype === id)!);
      expect(ok, `${key}: ${x.toFixed(2)}× ${of}`).toBe(true);
    };
    if (OPEN.has(key)) test.fails(`${key}: out of the band today (OPEN)`, { timeout: 120_000 }, check);
    else test(`${key}: in the band`, { timeout: 120_000 }, check);
  }
});

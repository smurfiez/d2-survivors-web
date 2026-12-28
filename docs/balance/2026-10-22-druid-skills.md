# The Druid's skills on the character screen (HOR-2253), 2026-10-22

A Discord player's level-46 Druid on live (20261022.2): Strength 96, Dexterity 80, Vitality 90, Energy 86, "Gear's +%
Damage and shrines: +200%", 2,016k damage a second. Shock Wave 218,381-399,943 a hit, 1,403k a second; Summon Grizzly
467,060 and 408k; Werewolf 48,417 and 203k; Poison Creeper 631 and 106. Others reported level-54 Druids at 3.1M and
"10M+". Measured with the screen's own code (`skillDamage.ts` `buildDamage`, `totalDamage`) in a scratch test, not kept.

## Reproduced

The +200% is a Combat Shrine (`shrines.ts` COMBAT), not gear. The build that gives his numbers: Shock Wave, Summon
Grizzly, Werewolf at 8, Poison Creeper at 8 and Heart of Wolverine; Lycanthropy, Ravenlore, Vitality, Spirit Keeper,
Fire Claws and Faster Cast Rate at 5; +3 to all skills, Summoning +2 and Shape Shifting +3 picks; a weapon of about
×3 Attack Damage (Stormlash's 3.09). A grid over the +skills, the passives and the weapon put every hit within 3%
whichever way the +skills split; Fire Claws is what lets the weapon be a real one (without it, ×10).

| Skill | Screenshot | Reproduced |
|---|--:|--:|
| Shock Wave, a hit | 218k-400k | 223k-408k |
| Shock Wave, a second | 1,403k | 1,590k |
| Summon Grizzly | 467k, 408k/s | 456k, 407k/s |
| Werewolf | 48.4k, 203k/s | 50.6k, 201k/s |
| Poison Creeper | 631, 106/s | 614, 1.8k/s |
| Total | 2,016k | 2,200k |

The Poison Creeper's second can't be under its hit on this screen (its creepers bite at its card's count, one at least),
so its 106 is a misread. The rest is within 13%.

## Live, batch/next and this fix

The same hero, with the Combat Shrine (and without it):

| Skill a second | Live | batch/next | + Grizzly's fix |
|---|--:|--:|--:|
| Shock Wave | 1,590k (596k) | 307k (163k) | 307k (163k) |
| Summon Grizzly | 407k (193k) | 218k (104k) | 98k (46k) |
| Werewolf | 201k (76k) | 39k (21k) | 39k (21k) |
| Poison Creeper | 1.8k | 1.3k | 1.3k |
| Total | 2,200k (866k) | 566k (288k) | 445k (230k) |

Every archetype the same way (level 46, Normal's six slots in the ladder's order, its Normal gear and weapons, 3:1
points, every tree's +3, the same +200%): the median build's screen total is 299k a second. The main skills a second:
Meteor 438k, Chain Lightning 312k, Blizzard 205k, Freezing Arrow 187k, Phoenix Strike 187k, Bone Spirit 156k, Bone
Spear 30k, Berserk 53k (Whirlwind 5k). A Werebear on that gear (Shock Wave, Summon Grizzly, Heart of Wolverine,
Werewolf, Poison Creeper, Raven):

| Werebear, ladder gear | Live | batch/next | + Grizzly's fix |
|---|--:|--:|--:|
| Shock Wave | 2,480k | 324k | 324k |
| Summon Grizzly | 1,290k | 462k | 193k |
| Total (× the median) | 4,110k (13.8×) | 852k (2.85×) | 583k (1.95×) |
| Fury Werewolf archetype | 764k (2.56×) | 465k (1.56×) | 346k (1.16×) |

On batch/next Shock Wave sits with the casters' best (Meteor's, Chain Lightning's); Summon Grizzly was the strongest
skill of any class (462k against Meteor's 438k), and a Werebear 2.85 times the median, over the band's 2.

## The cause, against D2 1.14

**Heart of Wolverine and Summon Grizzly's damage multiplied on the pack.** skills.txt: Summon Grizzly's passivestat1
(on the Grizzly) and Summon Spirit Wolf's passivestat3 (on the wolves, Grizzly's ln12) are damagepercent, and so is
Wolverine Aura's aurastat2: one stat on the beast, so they add. Here the beast's blow was (1 + Grizzly's) × (1 + the
spirit's), the same bug as the spirit on his own blows. At 20 points that is 3.15 × 2.53 = 7.97 where D2's is 4.68;
with the spirit's +skills and Spirit Keeper, 2.4 times D2's. They add now (`druid.ts` `beastHit`, `packMight`): the
blows of the Grizzly and the wolves he keeps change, the ravens' and a Dire Wolf pack's don't (no Grizzly damage on
them), and nothing changes without a spirit.

Shock Wave carries Maul's blow by design (HOR-1093: D2's 10-20 a point stomp cleared 0.70 of Maul's horde), so it
takes his weapon, Strength and +% damage as Maul's blows do; with the spirit in the pool (batch/next) it's in line.

The ladder's guard cut (Terror 1, 8 s): the Fury Werewolf's boss damage 2.4× the median → 1.81×, into the band
(`fury:boss` leaves OPEN); his kills 0.90×, 0.48× the top 3's, as they were; the Wind and Fire Druids unchanged.
`docs/balance/ladder.md` wasn't played again (the Mac's load).

What stays, every class's rule, for the user: summons take the hero's Strength, gear's +% Damage and a Combat Shrine
(`combat.ts` `power`), as the Valkyrie's, the skeletons' and the Shadow Warrior's do; D2's summons take none of them.
At +200% that's three times a Grizzly's blow.

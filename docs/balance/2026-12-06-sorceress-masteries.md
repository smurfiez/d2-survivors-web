# The Sorceress's second archetype: Cold and Lightning Mastery as their trees' multipliers (HOR-9182, 6 Dec 2026)

The owner, 6 Dec: "Build S1". Under the standing rule, 6 Dec: "no fake damage that scales around TZ levels." On the arena ladder's Terror 1 rows it moves past the band, 6 Dec: "terror tier 1 is not relevant. whats relevant its the capability of push on TZ high tier levels".

## Why
- **All 8 of the deepest live Sorceresses play Meteor/fire**, with Static Field half their damage.
- **The deepest one respecced, on her own gear:** her best Lightning skill dealt 1/27 of her Fire Ball on one monster, and her best Cold skill 1/60.
- **Gear explains a factor of 2-3 of that.** Her gear carries +737% to Fire Skill Damage.
- **The rest is Enchant** (`sorceress.ts` `firePower`): +8% to every fire skill a level, its level raised by +skills, ×20 at her 239 levels.
  - Cold and Lightning had only their masteries' +% damage, at 1/20 of D2's curve (MASTERY_DAMAGE_SHARE, the owner's 10 Nov choice).
  - In D2, Enchant puts fire on weapon attacks alone, and the masteries are each tree's multiplier.

## The change
Cold Mastery and Lightning Mastery multiply their own trees by 1 + 8% a level, gear's +skills in, as Enchant does fire (`coldPower`, `lightningPower`). Static Field takes a share of a monster's life and stays out. Nothing grows with the tier.

## How it was measured
- **Heroes:**
  - The 8 deepest live Sorceresses (the API's online boards, 6 Dec), unchanged.
  - The deepest one respecced to Lightning (Charged Bolt, Chain Lightning, Nova, Thunder Storm, Lightning, Static Field and four others) and to Cold (Ice Bolt, Frozen Orb, Ice Blast, Glacial Spike, Blizzard, Frost Nova, the armors, Static Field).
- **Gear:** each variant is played on her own fire gear and on tree gear, her fire lines turned line for line into the tree's.
  - The lines turned: +% skill damage, +tree skills, +element skills, -% resistance, the +3 Fire Bolt.
  - Tree gear gives the tree's pool 116 (cold) and 140 (lightning), against fire's 121 on her own gear.
  - One unique's +3 fire levels stay put.
- **Play:** `live-heroes.ts --play --god` at Terror 1300, Act I, seed 1, 12 minutes standing. Everything was also played on batch/next 9e9bdd4c6 without the change, and the 8 fire Sorceresses over 3 seeds on both.
  - The first Lightning runs included Teleport. Here it blinks her to wherever monsters are fewest, so standing she had nothing to hit (845 missiles aimed against about 5,500).
  - Its runs were played again with Ice Bolt in its place, and the numbers below are those.
- **The band:** the other classes' deepest heroes at T1300 on f7aadfaaa (the same game code for them; `class-lift-data/dps`): Necromancer 128.2 kills a second, Paladin 119.1, Barbarian 109.2, Amazon 107.2, Druid 86.3, Assassin 86.2. With the Sorceress's 104.2, the middle class is 107.2, and ±25% is 80-134.

## Numbers

### Kills a second at T1300

| Hero | Before | S1 | In the band (80-134)? |
|---|--:|--:|---|
| Cold, her fire gear | 24.2 | 72.0 | no (×0.67) |
| Cold, cold gear | 48.8 | 87.6 | yes (×0.82) |
| Lightning, her fire gear | 14.5 | 58.6 | no (×0.55) |
| Lightning, lightning gear | 27.7 | 99.7 | yes (×0.93) |
| Fire, the 8 deepest | – | 104.2, 87.7, 107.0, 92.5, 37.4, 92.3, 129.6, 86.6 | 7 of 8 |

- **Fire:** S1 doesn't touch the fire code. Played against batch/next 9e9bdd4c6 over 3 seeds (Acts I and III), the 8 kill ×1.03 a minute with S1 (24 runs, 95% range ×1.02-1.04), and none falls more than 1.3%.
  - On the screen every fire skill of theirs reads ×1.00. Their side skills (Blizzard, Chain Lightning, Lightning, Glacial Spike, Frost Nova: their masteries stand at 156-210 from gear's +skills) read ×13-17, so their whole damage is ×1.04-1.35, ×1.09 in the middle.
  - One seed's kills a second scatter more than that (deep8 107.3 on batch/next, 86.6 with S1, though its damage only rose): the 3 seeds are the read.
- **deep5's 37.4 is her own:** Static Field and Meteor are 83% of her damage.

### Andariel at T1300
- Cold on cold gear: 23 s.
- Fire: 24-84 s.
- The other variants didn't reach her in the 12 minutes.

### The screen read on one monster, with S1, damage a second

| Hero | Best skill | Second |
|---|---|---|
| Fire, her own gear | Fire Ball 3.23B | Meteor 3.12B |
| Cold, her fire gear | Blizzard 0.90B | Ice Blast 0.36B |
| Cold, cold gear | Blizzard 3.43B | Ice Blast 1.39B |
| Lightning, her fire gear | Chain Lightning 1.97B | Lightning 0.93B |
| Lightning, lightning gear | Chain Lightning 5.77B | Lightning 2.74B |

## What it shows
- **Cold becomes a second archetype.**
  - On cold gear it reads above Fire Ball on the screen and kills inside the band, beating Andariel faster than the fire Sorceresses do.
  - On her fire gear it's ×0.67 of the middle class, where it was ×0.23.
- **Lightning becomes one too.**
  - On lightning gear it kills ×3.6 what it did, inside the band; on her fire gear ×4.0, still under it.
  - On the screen Chain Lightning reads above Fire Ball on lightning gear. In play it's 4% of her damage, with Lightning's bolt at 30%: each bolt jumped 8 times at every level, so it reached few monsters. HOR-9192 gives it D2's count ([its record](2026-12-06-chain-lightning.md)).
- **Corrected the same day:** the first reading of the Lightning rows (20.0 → 63.1 and 10.2 → 40.9, in the commit and on the ticket) averaged in the Teleport runs, renamed but still read by `live-heroes.ts --dps` (it reads every file named after the hero). The rows above are the runs with Ice Bolt alone.
- **It takes the arena ladder's Terror 1 rows past the band** (`tests/ladder.test.ts`, HOR-1156: every archetype within 0.5-2× of the median, mid gear). On batch/next the guard passes, with Blizzard just under 2× the median.
  - The cut's kit holds both masteries at 21, so the multiplier lifts them there too:

    | Row | ×median or ×top 3 |
    |---|--:|
    | Blizzard kills | 2.80 |
    | Blizzard boss damage | 2.63 |
    | Lightning kills | 2.68 |
    | Lightning boss damage | 2.89 |
    | Auradin kills, ×top 3 | 0.37 |
    | Fire Druid kills, ×top 3 | 0.38 |
    | Martial Assassin kills, ×top 3 | 0.49 |
    | Blade Fury kills, ×top 3 | 0.50 |

  - The last four are unchanged: the top 3 rose with the two Sorceresses.
  - A smaller share didn't help: 1% a level still took Blizzard to 2.15×, 2% to 2.20× and 4% to 2.46×.
  - The owner, 6 Dec: "terror tier 1 is not relevant. whats relevant its the capability of push on TZ high tier levels". The eight rows are pinned in the test's OPEN list.

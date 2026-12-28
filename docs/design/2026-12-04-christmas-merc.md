# A Christmas hireling: the Frost Grump, a Frozen Horror in green (HOR-9085)

**Status:** approved by the owner on 4 Dec: the name Frost Grump, everything else as recommended (§10). No code yet.

The owner, 4 Dec: "a new merc, if thats possible. the grinch using this mob [Frozen Horror] but with a green taint.
design weapons, skills, etc." This doc answers whether it can be done and what he would be.

**Short answer: yes, and most of it is already built.**

- **The engine:** a hireling type is one module (`src/game/mercs/<type>.ts`) on the engine every type runs on (`merc.ts`).
- **The art:** the Frozen Horror's is already in every extraction, as a monster.
- **The breath:** the Druid's Arctic Blast is the Frozen Horror's own breath, and the game already has it.

The new work is the hiring, a portrait, his numbers, and the new type in the save, the server and the leaderboard.

## 1. The name: not "the Grinch"

The Grinch is Dr. Seuss Enterprises' character and trademark. Using the name, or a look that copies his, in a public game
is a legal risk, and it would be the one thing in the game that isn't Diablo's.

**We keep the idea:** a green, grumpy winter beast. **We give him a name of our own**, in D2's voice.

The owner chose **Frost Grump** (4 Dec: "this is better"), over Yule Horror and Hollow Heart.

Each hireling also gets a personal name, as Kashya's list shows (D2's string tables give each type a range). He would get
about 20 grumpy names of ours. Every player line goes into ko, zh and zh-TW as usual.

## 2. Who he is

**A cold brawler.** He's melee like the Barbarian, but where the Barbarian is a physical tank, he slows and freezes what
he fights. His breath clears what crowds the hero.

His fifth role sits beside the four we have (design 2026-10-21 §3.1):

| Type | Role |
|---|---|
| Rogue | Ranged, an element, crowd control |
| Desert Mercenary | One aura for the hero |
| Iron Wolf | A caster in every element |
| Barbarian | Melee, the most life, a tank |
| **Frost Grump** | **Melee with cold: chills, freezes, a breath that clears the crowd** |

### His body

- **Art:** D2's Frozen Horror (monstats `frozenhorror1`), from the player's own files, as every monster's.
- **Animations:** it has idle, walk, claw, breath, hit and death. They map onto a hireling's modes as follows: idle stays
  idle, walk plays as his run, claw is his attack, breath is his cast, death is his death.
- **Green:** D2's own colour shift, the kind D2 uses for unique monsters and item tints, tuned in the browser before you
  see it. A plain sprite tint is the fallback. Krampus already proved this route.
- **Size:** the Horror is a large monster. He's drawn at about 0.8 of a Horror's size so he doesn't hide the horde round
  the hero, still clearly bigger than the hero.
- **Sounds:** the Horror's own (`frozenhorror` attack, hit and idle). It has no death sound of its own, so his hit sound
  plays as he falls.
- **His class, for skills:** the Druid. A hireling's body casts one class's skills (the Rogue's are the Amazon's, the
  Iron Wolf's the Sorceress's). The Druid has the Horror's breath and the bear's blows.

## 3. His skills: two picks of six

As with every hireling, you choose his two skills in his panel (O). These are the Druid's own skills, cast from him at
his level, as the Iron Wolf casts the Sorceress's.

| Skill | What it does from him | Why it fits |
|---|---|---|
| **Arctic Blast** (template) | A cone of cold breath at what's in front of him, chilling it | The Horror's own breath in D2 |
| **Maul** (template) | His blows grow stronger with each hit, then reset | A beast's heavy claws |
| Shock Wave | Stuns everything in front of him | Crowd control, the brawler's |
| Hurricane | A storm of cold round him for a while, chilling and hurting what comes near | Winter round the hero |
| Cyclone Armor | Absorbs fire, cold and lightning damage on him | Keeps a melee merc standing |
| Feral Rage | Each hit makes him faster and heals him a little | The grump who gets angrier |

Maul, Shock Wave and Feral Rage are a Druid's in bear or wolf form. He casts them as he is, since his body is already
a beast; the build checks each one works without the form.

**A new hire has Arctic Blast and Maul.** Their levels follow a curve of ours (§4), as D2R 2.4's new skills took an
existing row's curve.

### Present Thief, our own passive (left out)

To keep the joke of the thief who steals Christmas: **his kills drop more gold** (for example +50% Extra Gold on the
monsters he kills). It isn't a D2 skill. Gold is a soft resource here, so it can't break balance. I'd leave it out unless
you want it.

## 4. His numbers

- **His rows are ours** (D2 has no such hireling), set between the Desert Mercenary's and the Barbarian's: less life than
  the Barbarian, more than the Desert Mercenary, a cold resistance of his own.

  | Level | Life | Defense | Damage | Resistances |
  |---|---|---|---|---|
  | 15 | ~200 | ~110 | ~10-16 | ~35%, cold ~60% |
  | 45 | ~700 | ~420 | ~28-35 | ~90%, cold max |
  | 78 | ~1,350 | ~1,050 | ~52-60 | ~140%, cold max |

- **The ladder sets the rest.** These are starting numbers, not the final ones. As every type was, he's measured on the
  ladder (`matrix.ts --merc`, design 2026-10-21 §3.4). His power knob (`MERC_POWER`) is set so he adds about the same
  share to a build as the other four. He must not become the one everyone takes.
- **Joins at level 15,** like the Iron Wolf, so a new hero in the event can have him early.
- **Price: 100 gold,** the Iron Wolf's.

## 5. His gear

He wears D2's items like every hireling, with stats only: no hireling's gear is drawn on his body here, and his look
stays the Horror's.

| Slot | Takes | Why |
|---|---|---|
| Weapon | **Axes and maces/clubs**, one- or two-handed | A beast's swing; a Druid's body uses them |
| Head | **Any helm, and the Druid's pelts** | Pelts are animal heads, fitting a beast |
| Body | Any body armor | As every hireling |
| Shield | **None** | His hands are claws, and no hireling blocks anyway |
| Amulet, 2 rings | As every hireling | Since HOR-8679 |

Requirements are read against his own Strength, Dexterity and level, as for the others. **Krampus's Horns** is a helm, so
he can wear it too. That's a nice pairing for the event.

## 6. Hiring him

**Recommended: Kashya hires him only during the event (20 Dec to 6 Jan); a class that hires him keeps him for good.**

- **Kashya's list** shows "Frost Grump" while the event runs, open to every save. A line under him says he leaves the list
  after 6 Jan.
- **Once hired he stays.** The save keeps him like any type, past the event, through deaths and START OVER.
- **Next Christmas** he's on the list again for classes that never hired him.

The alternative is the tree hiring him, as a second reward. That's simpler for the story but splits hiring across two
places. I'd keep it at Kashya.

## 7. The portrait

Every hireling has D2's portrait in the top left corner. D2 has no portrait for a Horror, so we **make one from his own
art as the game loads it**: a crop of his idle frame's head, in D2's frame, with the green. It's made on the player's
machine from their own files, never committed: no Blizzard file goes in the repo (`tests/noGameFiles.test.ts`).

## 8. What else changes, under the hood

- **The save:** a fifth type in `MercType`, read by `hire.ts` `readMercs`. An old save reads as it is.
- **Online:** the server's checks for hiring and his picks know the fifth type (`actionCheck.ts`, `runPatch.ts`).
- **The leaderboard:** runs record the merc type, so the leaderboard service must be **redeployed with the release**. The
  board's merc columns gain a fifth.
- **The harness:** `matrix.ts --merc frostGrump` measures him, and the parity check covers him.
- **The wiki:** his page beside the four, and the changelog line.
- **Docs:** `mercenaries.md` gains his section.

## 9. Size and timing

- **About two working sessions:** one for his body, skills, hiring and save; one for the portrait, the ladder's balancing,
  the wiki and the browser check on every class.
- **It fits the 18 Dec release** if started after the present a day (HOR-9090). If time runs short, he can come in a
  second Christmas release before the 20th; the event start doesn't depend on him.

## 10. The owner's decisions (4 Dec)

1. **His name:** Frost Grump (type id `frostGrump`).
2. **How he's hired:** at Kashya during the event, kept for good (§6).
3. **His skills:** the six above, Arctic Blast and Maul for a new hire (§3).
4. **Present Thief:** out.
5. **His weapons:** axes and maces/clubs, no shield (§5).

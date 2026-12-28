# Sockets and jewels (plan, 29 Oct)

The owner, 29 Oct: "add sockets to non-runeword items + jewels. mostly follow d2 rules but the item to 'create socket' drops similar to poe and this item can be held in the inventory and stash and stacks. right click to use."

This plan reverses one part of the owner's 28 Oct runeword design (HOR-180, [items.md](../reference/items.md#runewords)): "no rune, socket or white base is ever an item". Sockets become real on the owner's word. Runewords still drop finished, and runes and white bases stay out.

Players have asked for sockets since 18 Oct: HOR-761, HOR-1198, HOR-1513, HOR-2451, HOR-3892, HOR-3958, HOR-4318, HOR-4544. Each was closed as a duplicate or as designed.

## What D2 1.14d does

Read from D2's tables (the owner's classic install) and from the two code reconstructions in the main checkout's reference/ folder. D2's code is described here, not copied.

- **Most sockets** an item can hold is the smallest of these:
  - its base's gemsockets (armor.txt, weapons.txt);
  - its item type's MaxSock1, MaxSock25 or MaxSock40 at its own item level (1-25, 26-40, 41 on);
  - its cells (width × height);
  - 6.

  Body armour takes 3/4/6, shields 3/3/4, helms 2/2/3, circlets 1/2/3, most weapons 3/4/6, axes 4/5/6, staves 5/6/6, knives 2/3/3 and wands 2/2/2. Rings, amulets, charms, quivers, throwing weapons and jewels take 0. The game already reads this for runeword bases (`itemStats.ts` `socketsAt`).
- **Larzuk** (the Act V socket quest) socketing an item:
  - a normal or superior item gets its most sockets;
  - a magic item gets 1 or 2 at random (never more than its most);
  - a rare, set or unique item gets exactly 1.

  He refuses an item already socketed (a runeword, or a unique with sockets of its own), an item whose most is 0, and quest items. He accepts an ethereal item.
- **Socketed drops:**
  - Only normal and superior items roll sockets on the floor.
  - A magic item gets them from magicprefix.txt group 122: Mechanist's 1-2, Artificer's 3 and Jeweler's 4 (their levels are 10, 33 and 55).
  - A unique or set item gets them from its own `item_numsockets` property. Sixteen uniques have one in the game's itemstats.json today, such as Crown of Ages (1-2), Rune Master (3-5) and Head Hunter's Glory (1-3). Their "Socketed (n)" line shows today, but nothing goes in.
- **Putting a filler in:**
  - The filler is held and put down on the item. It goes in the first empty socket.
  - A jewel's own stats apply whatever it is socketed in. Gems and runes are different: they go by gems.txt's weapon, helm or shield row.
  - The item's Required Level becomes its fillers' highest, if that is higher.
  - Nothing comes out again except the Horadric Cube's Hel + Town Portal recipe, which destroys the fillers.
- **Jewels** (misc.txt `jew`, 1×1):
  - A magic jewel has 1 prefix, 1 suffix, or both.
  - A rare jewel has 3 or 4 affixes, at most 3 of a side.
  - 39 prefix rows and 33 suffix rows roll on jewels (itype `jewl`). 33 and 29 of them can roll on a rare.
  - There are six pictures (invjw1-6), picked from the item's seed.
  - The Jewelry treasure classes pick a ring 8, an amulet 4, a jewel 2, and each charm size 2.
  - The Rainbow Facets are eight unique jewels at level 85. Each is one of four elements, with +% to its skill damage and -% to enemy resistance. Four cast a spell when the hero dies (Chain Lightning, Blizzard, Meteor, Poison Nova). The other four cast one when the hero levels up (Nova, Frost Nova, Blaze, Venom).
- **The item box** ends with "Socketed (n)", the socket count, filled or not. It comes after "Ethereal" when the item has both. The inventory draws `Panel\GemSocket` (gemsocket.dc6), very faint, with each filler's picture on top. This is drawn only on the item under the mouse, at positions from a table by the item's width, height and socket count.
- **Stacks** (keys 12, tomes 20, arrows up to 350):
  - A pickup joins a stack that has room.
  - The count is a stat that the box shows ("Quantity: n"). Nothing is drawn on the icon.
  - D2 has no way to split a stack.
  - Using a tome: right-click turns the cursor into the scroll, a left-click on an item uses it, and a right-click or Esc cancels.

## The plan

### The socketing item: a drop that does Larzuk's work

- **What it does:** right-click it, and the cursor becomes it, as D2's tome turns into a scroll. Click an item and it gets Larzuk's sockets: 1 or 2 on a magic item, 1 on a rare, set or unique item. One is used up from the stack. Right-click or Esc puts it back.
- **Where it works:** an item in the inventory, the open stash tab, the Uniques tab, the paper doll and the mercenary's gear.
- **What it refuses**, with the hero's "I can't" and one line saying why:
  - an item already socketed: a runeword, a unique with sockets of its own, or an item this item already socketed;
  - an item whose most is 0: a ring, an amulet, a charm, a jewel or a throwing weapon;
  - a quest item.
- **Each item takes it once, as D2's Larzuk.** A unique ends with one jewel, a magic item with two at most, so the power added stays small. The chase is in the jewels.
- **Name and picture:** D2 has no such item. The name is Larzuk's, the smith who sockets in D2, such as "Larzuk's Chisel", with Korean in D2R's words. The picture is a 1×1 picture from D2's own files that no other item in the game uses: phase 1 lists the candidates from misc.txt and picks one. A rune's or a gem's picture is out, as those would read as runes or gems coming.
- **How it drops, as Path of Exile's currency drops:**
  - Its own roll on any kill, beside the gear's roll. It never takes a gear drop's place.
  - Magic Find doesn't raise it.
  - Elites, champions and bosses raise it, as they raise the gear's drop count.
  - It drops from Normal's first act on.
  - Target: about 1 a Hell run, a few times the jewels' rate, so a socket is waiting when a jewel drops without piling up into junk. The balance record sets the number and measures it.
  - Charsi buys it for a small price and sells none.
- **Stacks:**
  - A stack holds up to 20 (D2's tome).
  - A pickup joins a stack in the inventory with room first. A stack put down on another stack joins it, and so does Ctrl-click into the stash.
  - There is no split, as in D2.
  - Its box says "Quantity: n" in D2's words.
  - It departs from D2 by drawing the count small in the icon's corner. Path of Exile and D2R's shared stash both do, and a stack's count matters while picking a target.

### Jewels

- **The base:** a new item type, `jewel`, with one base, Jewel (`jew`, 1×1). A jewel is magic, rare or unique, and never normal.
- **Affixes:** D2's `jewl` rows, written into `items.ts` as the charms' were (HOR-1367), with a test that holds them to the extracted rows (as `tests/charmAffixes.test.ts` does). A row whose stat has no counterpart in the game is left out, as with charms. Example: -% Requirements, since the game asks for none.
- **Rolls:**
  - A magic jewel has 1 prefix and/or 1 suffix.
  - A rare jewel has 3 or 4 affixes, at most 3 of a side.
  - Its Required Level is its affixes' highest, shown and not asked.
- **Casters' rows** (the owner, 29 Oct: casters lag behind, and jewels are a chance to lift them). This departs from D2: D2's jewel rows carry nothing a caster wants. Two new families are added, on D2's own lines, "+N% to Fire Skill Damage" and "-N% to Enemy Fire Resistance" (`fireMastery` … `poisonMastery`, `firePierce` … `poisonPierce`), which the Rainbow Facets and Griffon's Eye carry:
  - prefixes, +% to an element's Skill Damage: 20-25% from item level 30, rare jewels too; 40-50% from item level 66, magic only (the owner, 29 Oct: "casters still need bigger buffs");
  - prefixes, +% to Magic Skill Damage at the same numbers: a new line and a new gear stat on the hero's existing magic mastery, for the Bone Necromancer and the Hammerdin;
  - suffixes, -% to an element's Enemy Resistance: 2-4% from item level 40, rare jewels too; 5-8% from item level 66, magic only.

  Phase 0 measured the first draft (5% and 10% Skill Damage): it lifted casters a third as much as the physical rows lift physical builds, and the magic casters not at all ([the record](../balance/2026-10-29-jewels.md)). Its second round sized them: four perfect ones lift a Sorceress about 1.4-1.5 on the boss and four rare ones about 1.25, twice what four jewels give a physical build. They're measured again in phase 3. Their names come from D2's own affix name strings.
- **Picture:** one of invjw1-6, picked by its id, as a ring's look is.
- **Drop rate, very rare** (the owner, 29 Oct): about one jewel every four Hell runs, and a rare jewel about one in forty. That is under D2's own ratio to charms (a weight of 0.02, about 0.4 a Hell run). D2's weights make the top rolls near impossible on their own:
  - Ruby is 4 of about 134 prefix weight at item level 66 and over, and of Fervor 4 of about 104 suffix weight.
  - A magic jewel has both a prefix and a suffix about a quarter of the time.
  - So about 1 magic jewel in 3,500 is a Ruby of Fervor, and 1 in 35,000 has the full 40%: hundreds of thousands of Hell runs at this rate.

  The balance record measures the real numbers. Qualities roll by itemratio.txt, as other drops do. The balance record ([charms' record](../balance/2026-10-25-charms.md) as its model) fixes the number.
- **Loot filter:** a JEWELS kind line, at KEEP until the player sets it, and one for the socketing item. The note in `lootFilter.ts` that there are no jewels goes.
- **Rainbow Facets** (phase 5): all eight, since every unique goes in (HOR-866). They need two new gear-skill triggers, on the hero's death and on a level-up. A level-up comes often in a run, so a Facet's Nova on each one is a large part of what it does. The Uniques tab gets a Jewels category, and its count goes from 369 uniques to 377.

### Putting jewels in

- **How:** hold a jewel and put it down on an item with an empty socket, and it goes into the first one, as in D2. On an item with no empty socket, the hand works as it does today: the two swap.
- **Where:** wherever the socketing item works. Charsi's and Gheed's wares are excluded.
- **No way out**, as in D2 1.14 (the Hel recipe destroys the fillers, and the game has no Cube). The box of a jewel in hand over a socket says nothing more, as D2's says nothing.
- **Stats:**
  - A jewel's mods count wherever it sits, in any item, as D2's do.
  - The container's own `mods` never take them in. The jewels are summed at wear time, as set bonuses are (`items.ts` `gearTotals` → `withSetBonuses`): a `withSocketed` beside it gives every reader of worn gear (the totals, mana, gear skills, poison) the same view.
  - A weapon's +% Enhanced Damage from a jewel follows whatever the game does today for a runeword's or a unique's Enhanced Damage on armour. Phase 4 checks the rule, using Fortitude as the case.
- **The box:**
  - The fillers' stats are summed into the item's own lines, as D2's box sums them.
  - A summed line shows no range, which the box already does for a stat that two sources add up.
  - The Required Level shown is the highest of the item and its jewels.
  - "Socketed (n)" stays last.
- **The picture:** D2's gemsocket.dc6 and each jewel's picture over the item under the mouse, in the grids and on the paper doll. The positions follow D2's per-size layout, written fresh from what D2 draws.
- **Selling** a socketed item sells its jewels with it, for the item's price plus theirs.

### A unique's own sockets (phase 4)

A unique's or set item's own `item_numsockets`, which it already rolls into `Item.stats`, becomes its real `sockets` in phase 4. Its "Socketed (n)" line already shows. Nothing new is rolled, so ROLL_VERSION stays. The socketing item refuses these items, as D2's Larzuk does. Without this, a Crown of Ages would hold no jewel at all while a plain unique holds one. Sixteen uniques and nine set items have one. Seven rows (Blade of Ali Baba, Hone Sundan, Witchwild String, Spirit Forge, Black Hades, Moser's Blessed Circle, Griswold's Honor) read min and max 0: their fixed count is the row's `par`, which itemstats.json already carries. As D2's property function 14 does, the count is no more than the base's most at the item's level.

### Natural sockets on magic items (phase 6, after the rest has shipped)

A magic item can roll Mechanist's, Artificer's and Jeweler's. This changes what a seed rolls, so it raises ROLL_VERSION, and it comes last for that reason.

### Saves, the rule checks and the leaderboard

- **New `Item` fields:**
  - `sockets?: number`, how many it has;
  - `socketed?: Item[]`, its jewels in order;
  - `count?: number`, a stack's size.

  `readItem` checks each of them.
- **The container's roll is never touched** by sockets or jewels, so `rollMatches` still holds it as rolled.
- **Each jewel is an item of its own**, with its own roll stamp. `saveCheck.ts` `saveItems` takes in every socketed jewel, so a jewel gets every rule check any item gets.
- **New rules:**
  - `sockets` is no more than Larzuk's for its rarity, or its own property's, and never more than its most;
  - `socketed` holds jewels alone, no more of them than `sockets`;
  - `count` is 1-20.
- **Leaderboard records:**
  - `src/leaderboard/pack.ts` packs `k` (sockets) and `j` (the packed jewels), and the server's `rolls.ts` checks them the same way.
  - The website's item box (`src/landing/lbItems.ts`) shows them.
  - The fields are optional, so an old record still reads.
  - The leaderboard service runs batch/next, so its change goes out with the batch.
- **The roll fingerprint:** jewel affixes roll only on the jewel base, so no other base's seed should roll differently. `tests/itemSeeds.test.ts` proves it. If it moves, ROLL_VERSION goes up.
- **How far a jewel can be trusted** (the owner, 29 Oct: jewels need a signature):
  - A jewel gets what every item has. The save's seal (`saveSeal.ts`, an HMAC over the save) stops a save editor.
  - Its roll stamp (`rollMatches`) proves its seed rolls exactly its affixes and numbers, so an edited 39% made into 40% fails.
  - The range checks hold each affix to D2's row.
  - The gap: the seal's key is in the game's code, and a seed can be searched offline for one that rolls a perfect jewel. Uniques have the same gap today. No signature made in the client can close it, because a real one needs a key the player doesn't hold.
  - The step that narrows it is the leaderboard's: a run record lists each jewel and socketing item that dropped in it (id and seed). The server accepts a worn rare or top-row jewel only if one of that hero's submitted runs reported it dropping. Jewels are rare enough that this list stays short.
  - It goes with phase 2, and the leaderboard service ships it with the batch.
- **The Uniques tab** keeps a kept item with its sockets and jewels. Its better-twin check (`uniquesTab.ts` `rollsBetter`) leaves them out.

### Extraction

`tools/extract-items.ts` and `tools/item-stats.ts` add these, re-extracting the Items part alone (no change in `tools/casc/tables.ts`, which would re-extract everything):

- the jewel's six pictures and its floor animation;
- the socketing item's picture;
- `Panel\GemSocket`;
- the `jewl` affix rows (`jewelAffixes`, read by the test alone);
- the Rainbow Facets' rows.

An extraction without them plays on: no jewel or socketing item drops (`hasJewels`, as `hasRunewords`). `tools/extract-check.ts` makes sure the site's hosted tables have them.

## Phases

1. **Extraction** (tools only): what the list above names, and the socketing item's picture picked.
2. **The item model:** the three fields, `readItem`, the save checks, pack/unpack, the server's checks and the stacks in the grids (join, Ctrl-click, the count drawn).
3. **Jewels drop:** the base, affixes, rolls, pictures, the box, the loot filter line and the balance record of the rate.
4. **Sockets:** the socketing item's drop, right-click and cursor, refusals, a unique's own sockets made real, putting jewels in, `withSocketed`, the box's summed lines and the socket picture.
5. **Rainbow Facets:** the two triggers and the Uniques tab's Jewels category.
6. **Natural sockets on magic items** (above), its own ticket, later.

Phase 1 runs beside phase 2. Phases 2 to 4 all change `items.ts`, `Game.ts` and `character.ts`, so one session takes them in order on one branch. Each phase is a commit with its docs ([items.md](../reference/items.md) gets a "Sockets and jewels" section, working.md's departures list gets the socketing item, the count on the icon and the reversed runeword line), its Korean, the wiki's items page and code-map lines for new files (`sockets.ts`, `jewels.ts`, `stacks.ts`). The changelog fragment carries no balance tag unless the owner says so.

## Balance

Jewels and sockets add power to every class. Most of it goes to physical attackers. The owner asked on 29 Oct whether it gets too strong.

**What D2's own tables already limit:**
- The strongest jewel rows roll on magic jewels only, since their `rare` column is empty: Ruby (31-40% Enhanced Damage), of Fervor (15% Increased Attack Speed), of Carnage (+11-15 maximum damage), Scintillating (+11-15 all resistances) and of Hope (+9-20 life). So a magic jewel holds two strong stats at most. A rare jewel's best are Realgar (21-30% Enhanced Damage) and of Wrath (+6-9 maximum damage).
- Jewels carry no +skills, Faster Cast Rate, life leech or Crushing Blow, so a caster gains resistances, mana and a little Strength or Dexterity.
- Resistances stop at 75% (`combat.ts` `resisted`), so all-resistance jewels stop paying once a hero's resistances are full.

**The ceiling:**
- A best-in-slot unique kit takes the socketing item on four items: 4 jewels, at most 160% Enhanced Damage and 60% Increased Attack Speed from four Ruby of Fervor.
- A kit of uniques with sockets of their own takes 13 or so: Rune Master 5, Head Hunter's Glory 3, Black Hades 3 and Crown of Ages 2. Those uniques are weaker without them, which is why D2 gave them sockets.

**Measured before the code (phase 0, [the record](../balance/2026-10-29-jewels.md)):** in the archetype ladder's arena at Hell and Terror 4, on the boss:
- 4 rare jewels add a physical build about 12%, and 4 perfect Ruby of Fervor about 21-25%.
- 13 perfect ones on a best-in-slot kit, an upper bound no hero reaches, add 63-75%.

So no per-hero cap at the planned rarity; it stays the lever if live play says otherwise. The first draft of the caster rows added a caster 8-9% and the magic casters nothing; the second round sized them so casters gain about twice what physical builds do. Jewels start very rare (about one every four Hell runs): a rate is cheaper to raise later than a stat is to cut, once players hold the items. The changelog fragment carries no balance tag unless the owner says so.

## Balance

Jewels and sockets add power to every class. Most of it goes to physical attackers. The owner asked on 29 Oct whether it gets too strong.

**What D2's own tables already limit:**
- The strongest jewel rows roll on magic jewels only, since their `rare` column is empty: Ruby (31-40% Enhanced Damage), of Fervor (15% Increased Attack Speed), of Carnage (+11-15 maximum damage), Scintillating (+11-15 all resistances) and of Hope (+9-20 life). So a magic jewel holds two strong stats at most. A rare jewel's best are Realgar (21-30% Enhanced Damage) and of Wrath (+6-9 maximum damage).
- Jewels carry no +skills, Faster Cast Rate, life leech or Crushing Blow, so a caster gains resistances, mana and a little Strength or Dexterity.
- Resistances stop at 75% (`combat.ts` `resisted`), so all-resistance jewels stop paying once a hero's resistances are full.

**The ceiling:**
- A best-in-slot unique kit takes the socketing item on four items: 4 jewels, at most 160% Enhanced Damage and 60% Increased Attack Speed from four Ruby of Fervor.
- A kit of uniques with sockets of their own takes 13 or so: Rune Master 5, Head Hunter's Glory 3, Black Hades 3 and Crown of Ages 2. Those uniques are weaker without them, which is why D2 gave them sockets.

**Measured before the code (phase 0):** the Node harness plays a Terror physical attacker and a caster with jewels' mods added to their worn gear, with no jewel code needed. It plays three kits: none, 4 Ruby of Fervor on their best-in-slot kit, and 13 on the socketed uniques' kit. It reports kills a minute and deaths per tier. If the 13-jewel kit beats the best-in-slot kit by more than a Terror tier's step, the lever is a cap on the jewels that count per hero (D2 has none). The cap is set from the numbers, rather than by trimming D2's rows. The caster's kits carry the new rows, so the measure also says whether they lift casters enough. Jewels start very rare (about one every four Hell runs): a rate is cheaper to raise later than a stat is to cut, once players hold the items. The changelog fragment carries no balance tag unless the owner says so.

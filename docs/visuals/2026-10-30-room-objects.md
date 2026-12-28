# Preset rooms' objects, Act V's odd objects and the Cairn Stones' room (HOR-4956), 2026-10-30

The field line's first step in [the world record's second audit](../design/2026-10-30-world.md) (The field), following
[HOR-221's terrain record](2026-10-15-terrain.md#left-for-later) ("Rooms' objects"). Our preset rooms laid their floors,
walls and roofs and none of their objects: the Fallen camps had no torches, the burning cottage didn't burn, and the
Cairn Stones' room was left out for want of its stones.

## What D2 does

Read from the owner's 1.14d tables and the two reconstructions in the main checkout's reference/ folder.

- **A room names its objects by index.** A DS1's object list gives each a type (1 a monster, 2 an object), an index
  and a subtile. For an object, D2 looks the index up in a table in its own code, five acts of 150 entries (D2R ships it
  as objpreset.txt): the act is the level's. An index of 150 or more skips the table and is objects.txt's row 150 below
  it. Some of the table's entries name rows past objects.txt's last; D2 lays nothing for those.
- **What our rooms place**, by that table: the Fallen camps' three to five Torch1 Tiki (TO) and, in one, flies (FL);
  the burning cottage (Cott7) five FireSmall, six FireMedium and four FireLarge; the cottages' beds and the forest
  cottage's chest; the rogue camp's two torches; the desert ruins' urns, jugs and four kinds of chest; Kurast's jungle
  torches (JT), fire braziers (FB), a standing brazier (V2), baskets, a hollow log, a skeleton, a corpse, a stash and a
  chest; the mesa's braziers (he, qe), fire pits (e4, e5) and the Chaos halls' twelve unseen glows (ss, Draw 0); Act V's
  house fires, tiki torches (2p), a burning wreck (2w), swinging heads (6L), a pole (5k), jars, a barrel, chests, the
  Barbarian's body and an exploding chest. The gold place holder (1g) draws nothing.
- **How each stands.** InitFn 8 (the torches) and 22 (the fires) light an object as it's laid: it stands in ON. The rest
  stand in NU; some of those glow in NU (Act IV's and Act V's braziers and torches, Lit0). An object blocks walking in a
  mode whose HasCollision is set, over its SizeX × SizeY subtiles: the torches 1×1, the fires none.
- **Act V's odd objects.** objgroup.txt's group 102 ("oddobject": the animated skull pile, the flag, the swinging
  heads, the pole, the pile of skulls) rolls in 25% of the Bloody Foothills' and both Barricades' 8×8-tile rooms, and
  one of its five comes. The flag's PopulateFn is 0, so D2 never scatters it.
- **The Cairn Stones' room.** lvlprest.txt's "Act 1 - Cairn Stones" (Def 160) is one DS1, `cairn2.ds1`: a ring of
  cairn floor round five stones (StoneAlpha to StoneLambda, about 130 px either way across and 90 up and down), the
  sixth, StoneTheta, off to the west, and Rakanishu's spot among them.
- **The rooms' monsters** are DS1 type 1, by another table: the Director's here, as before.

## What changed

- **The extraction.** `tools/room-objects.ts` holds the table's entries our rooms use, written by hand, as
  `extract-tristram.ts` writes Tristram's (the Cairn Stones' too), never read from the player's Game.exe. Each room's
  objects are drawn in their mode on the room's own pages, with the floor circle they block and a container's opening
  (`scenery.json` sets' `presets.rooms[].objects`). An index the table lacks is reported and left out; there are none.
- **Their light.** A room lights with each object's own light, objects.txt's Lit halved as every field light is, up to
  four; past four, one light at their middle reaching over the farthest (`roomLights`). The burning cottage (15 fires),
  a Fallen camp of five torches, Kurast's city rooms (5-6 torches) and the Chaos hall (12 glows) merge; the other Fallen
  camps keep a light at each torch.
- **The field.** A room's objects stand among its walls (`roomPlacements`): animated as the scattered objects are,
  drawn see-through over the hero as a sprite is, and a container among them is kicked open as a scattered one is.
  Their lights join the field's (`fieldLights`) while the room is fully in.
- **Act V's odd objects** are a scattered kind of the Siege's and snowfields' sets, the swinging heads and the pole,
  at weight 2.2 of about 66: one about every ten 8×8-tile rooms, as D2's 25% of a room times the two in five of its
  members that come. The skull piles were a kind already.
- **The Cairn Stones** rise on their room: its floor drawn under them, each stone at the room's spot from the middle of
  the five (`quest.room`, `Scenery.questRoom`, `CairnStones` with a layout). Without the room, on the old ring.

## Measures

By the extraction (`scenery.json`), the rooms that carry objects and what they carry:

| Set | Rooms with objects | Objects a room | Containers a room | Lights a room |
| --- | --- | --- | --- | --- |
| Blood Moor, Cold Plains | 10 of 10 | 1-15 | 0-1 | 0-4 (the burning cottage's 15 fires: 1) |
| Stony Field | 6 of 6 | 1-5 | 0 | 0-4 |
| Tamoe Highland | 6 of 7 | 1-3 | 0-1 | 0-3 |
| Dark Wood | 3 of 4 | 1 | 0-1 | 0-1 |
| Black Marsh | 1 of 3 (flies) | 1 | 0 | 0 |
| Rocky Waste, Dry Hills | 2 of 12 | 2-3 | 2 | 0-1 |
| Lost City | 4 of 8 | 2-6 | 2-3 | 0-3 |
| Far Oasis | 0 of 4 | - | - | - |
| Kurast | 6 of 6 | 3-8 | 0-4 | 1-4 |
| The mesa | 6 of 6 | 1-2 | 0 | 1-2 |
| Bloody Foothills | 6 of 6 | 1-11 | 0-6 | 0-4 |
| The snowfields | 5 of 8 | 3-7 | 0-4 | 0-4 |

Screenshots, before and after (`node tools/terrain-shots.ts`, each area's nearest room): the main checkout's
`tools/harness/reports/hor-4956-objects/`.

## Left for later

- **The rooms' monsters**, type 1 objects in the DS1s (the Fallen camps' Fallen, Rakanishu at the stones): the
  Director's spawns are the run's.
- **The exploding chest** (6t, OperateFn 30) and **Kurast's stash** (ju, OperateFn 51) stand as scenery: neither is a
  container D2 opens for loot as `CONTAINER_FNS` has them.
- **Kurast's chest** (L2) has no OP mode in objects.txt, so it has no opening to play and stays shut.

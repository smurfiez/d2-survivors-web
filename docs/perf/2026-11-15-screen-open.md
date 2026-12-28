# Opening the inventory and the NPC windows (HOR-7961, 15 Nov)

Two beta reports on the website with hosted game files, Windows Chrome: the inventory opens unevenly (a level 24 Sorceress in Normal Act I, an RX 7900 XTX at 357 fps, no stalls in play) and the inventory and the camp's windows sometimes open late (a level 34 Assassin in Normal Act II, an Intel UHD laptop at 60 fps). Play's frames were clean in both: the hitch is in the open, which pauses the run.

## Short answer

- **The pictures came late.** Every open built each item's picture as an `<img>`. One the page hadn't loaded yet (every item, on a run's first open; a pickup's, on the next; Charsi's whole stock, on her first window) started loading only then, from the network on the website, so the panel came up with its tiles empty and filled them in. That's the "loading lags", and the "sometimes" is whenever there's something new.
- **The first open checked every item.** saveCheck.ts `itemFault` (the not-legit red border) works an item's rolls out once and keeps the answer: about 1 ms an item here, 24 ms for a level 24 hero's 24 items on the first open.
- **Each open drew its text again.** The stats panel, a store's panel and the stash's tabs are built afresh each open: 40 to 60 canvases of D2's font, each a getContext, an ImageData and a putImageData, though nearly all show what they showed. That was most of a repeated open.
- **Fixed:** the pictures load, decode and are held as the hero comes by the item, and the checks run in idle time (`itemWarm.ts`); a panel's unchanged lines keep their canvases (`textRecycle.ts`). The panels are pixel for pixel the same.

## How it was measured

The dev build in one headless Chrome (chrome-headless-shell, SwiftShader) at 1920×1080 on the cloud VM (4 Xeon cores at 2.3 GHz), with `npm run fetch-d2`'s files. A level 24 Sorceress, gear on every slot and about a dozen items picked up through the game's own pickup (`Game.carry`), her stock rolled, her first input and the inventory's hint long past. Each open is called in the page (the I key's event, `openSmith('charsi')`, `openCampTrade('store')`, `openAkaraTrade()`) and timed from the call to its return (the main thread's work), ten opens a window, Esc between; a Chrome trace splits the frame after it and a CPU profile names the functions. The VM's frames take about 200 ms of SwiftShader compositing whatever the page does, so frame times say nothing here; the main thread's work is the number. A fast desktop does the same work in a third of the time or less.

| ms of main-thread work | first open, before | first, after | repeat (median of 9), before | repeat, after | pictures not loaded at the first open, before / after |
|---|---|---|---|---|---|
| Inventory, in a run | 35.9 | 26.4 | 8.5 | 4.1 | 23 / 0 |
| Charsi's window at the act's portal | 24.4 | 18.8 | 17.2 | 9.8 | 5 / 0 |
| Inventory, in the camp | 42.0 | 20.4 | 8.3 | 5.2 | 25 / 0 |
| Charsi's window, in the camp | 25.1 | 25.7 | 15.1 | 8.5 | 21 / 0 |
| Akara's window | 12.1 | 9.4 | 9.8 | 5.4 | 4 / 0 |

Style, layout and paint stay 4-8 ms an open either way; the work cut is the page's own. Text canvases made on a repeat open: 42 to 0 for the inventory, 60 to 18 at a smith's, 73 to 31 at Charsi's, 47 to 4 at Akara's (what's still drawn is a line that changed: the hover box, the gold).

Charsi's first window in the camp costs as much as before: her stock's and her ranks' text is drawn the first time either way, and her stock is checked as it's rolled. What changed there is that her 21 wares' pictures are in its first frame.

## Where the time went (before)

- First inventory open in a run (59 ms with the profiler on): `characterView` 31 (`itemFault` 24, of it `wornFaults` for the standing line 18), `renderCharacter` 24 (the stats panel 12, its canvases 7, the grid's tiles 8).
- A repeated inventory open (8.5 ms): the stats panel 5 (its canvases 4), the rest the tiles and the doll.
- A repeated smith's window (17 ms): `renderCharacter` 11 (the stats panel 7), the store's panel 2.4, the stash's tabs 1.6; canvases 9 of it.
- The first opens also showed one-off costs a played hero has paid long before: audio's unlock on the page's first input (25 ms) and the inventory's hint saved (3.5 ms). The numbers above leave them out.

## What changed

- `itemWarm.ts` `itemWarmer`: an item's pictures (its own and its sockets', `iconsOf`) loaded with `new Image()`, decoded, and held, the latest 400; its `itemFault` worked out in `requestIdleCallback` time, a slice of 4 ms at most when the page is never idle (on this VM, idle time alone checked one item every 2 s). Game.ts `warmHero` asks it of the hero's worn and carried items, her weapon set put away, her charms, her mercenary's gear, her wares at Charsi's, Gheed's and Akara's, Charsi's upgrades' pictures and the interface's potions, as a run starts and as the camp is laid (her stash's tabs too there); `carry` asks it of each item picked up. A held picture is in Chrome's memory cache, so the screen's `<img>` of it is complete as it's made.
- `textRecycle.ts` `TextRecycler`, through d2hud.ts `recycleTexts`: the stats panel, the stash's tabs and a store's panel each keep the canvases of their last draw, and a draw printing the same line (font, colour, options, language, the pad's prompts) takes its canvas back. Each canvas goes to one place a draw, and one moved out of the panel is left alone.

Only the work moved, never an answer: the screen still asks `itemIcon` and `itemFault` as it opens, so an item moved, sold, socketed or upgraded shows as it is now (`tests/screenWarm.test.ts`). In the page, an inventory item's preview under the mouse redrew the reused panel with its numbers (Defense 6 to 61, and four other boxes), and the panel came back pixel for pixel as it was.

## Not done

- The panels are still built afresh as DOM each open (some 130 to 270 elements). Reusing the tiles would save a few more ms an open but ties each tile's handlers to the actions of the open it was made for.
- The first open's stats panel is drawn the first time (8 ms here). Drawing it ahead, hidden, would move that too, but the hero's numbers change by then.

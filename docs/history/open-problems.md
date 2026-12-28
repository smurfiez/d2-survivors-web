# Open problems

What was known and not fixed on 24 December 2026, by area. "Closed" means the ticket was closed without a fix that these sources can show, so check the game before you trust it. Nothing here is confirmed beyond what its ticket says. Things wanted but never broken are in [ideas](ideas.md).

**Online play on the original server closes on 31 December 2026.** Entries marked *(online)* stop mattering there on that day. They matter again to anyone who runs [a server of their own](../../deploy/selfhost.md).

## Closing online play

- **What was left on 24 December** *(online)*: a practice run of the closing, a last backup kept off the server with a tested restore, and cancelling the server, its backups and its paid services. The closed and gone screens had only been seen against a simulated shut (HOR-9749, HOR-9770).
- **Undecided** *(online)*: the hour of closing, whether any of about 183,000 waiting checks matter, whether the website's pages about online and boards are frozen or removed, and when personal data and backups are deleted (HOR-9749).
- **Large saves have no copy on the player's computer.** Above 1.5 million characters none is kept and the player isn't told, so once the server goes that save is gone (HOR-9749).
- **Hardcore heroes locked while a run is checked** *(online)*. What their offline copy holds wasn't verified (HOR-9749).
- **The small website has no privacy page** (HOR-9421). Before you open an online server to anyone, publish one: `privacy/index.html` has a text to start from, but it describes November's setup, when Cloudflare ran the server: rewrite it for yours.

## Game

- **Collision between two rules at a tier's last wave.** It may gain elites faster than they fall, so the boss never comes. Not reproduced (HOR-5581). Elites that only Static Field can hurt may do the same (HOR-5790). Ghostly champions can stall a physical Barbarian; not measured (HOR-4617).
- **After a Resurrect the hero stands at half life in the same pack,** which causes most repeat deaths. A short invulnerability or full life were offered; undecided (HOR-5141).
- **The end portal can be entered by accident** with no way back (HOR-8233). Portals were changed later (HOR-8738); check whether this is still true.
- **The mercenary's Life Tap heals the hero** instead of the one who strikes (HOR-7667).
- **The Siege's gate fall loses the loot on the floor,** as a death does (HOR-9027), and what The Siege should pay against Terror isn't settled (HOR-9031).
- **Small endgame defects:** handicaps that repeat do nothing, essences can't be sold, and others (HOR-8626, HOR-9043).
- **Feedback themes nobody has closed:** crafting, The Siege, Terror tiers, the Forge and item explanations (HOR-9002 to HOR-9006), and a list of design calls gathered from the class channels (HOR-8989).
- **Uber rules that waited for the owner:** keys spent on a failed uber (HOR-6520), an uber's clear that jumps three tiers (HOR-6510), and Herald charging at a lone elite (HOR-4804).
- **Shrines aren't checked for reach** (HOR-1504), and a respecced skill's banked levels can be lost (HOR-1376). Closed.
- **A monster's position turned into no number at all,** source never found. A `finite:` line in the diagnostics should name it (HOR-1515). Closed.
- **The Cairn, portals and big trees:** a dark rectangle near a large tree in Nightmare's Act I on a Mac; outcome unclear (HOR-481).

## Classes

- **The class rework** of all eight classes was in progress on a branch with design documents. Nothing of it shipped (HOR-9465).
- **Amazon, Barbarian and Paladin synergies count a fifth of D2's.** Changing that reverses an earlier call (HOR-5255).
- **Assassin:** with a real claw two kick evolutions read weaker than what they replace (HOR-6430); kicks use the claw's damage where D2 uses the boots', which isn't extracted (HOR-7541); an evolved trap replaces its base, so Lightning and Death Sentries can't run together (HOR-7542); Mind Blast never converts (HOR-5216); Cloak of Shadows' curse was to weaken past level 20 (HOR-8037).
- **Barbarian:** Lure can't move stunned monsters (HOR-9466); three of Increased Stamina's five levels add nothing (HOR-9467); Whirlwind trails Frenzy, a two-hander against two axes (HOR-5151). Life at Hell and Terror was measured at several times the casters', never diagnosed (HOR-2165, HOR-2272).
- **Druid:** Shock Wave carries Maul's whole blow and dominates the damage; trimming it needs the elemental skills raised with it (HOR-5257).
- **Necromancer:** Corpse Explosion is left out of the Damage hover on purpose, which misleads (HOR-3181).
- **Paladin:** the Avenger and the Hammerdin sit under other builds, and Passion carries 41 to 49% of a deep Zealot's damage (HOR-8101); Sanctuary's pulse isn't D2's, and fixing it may be a nerf (HOR-8102); a melee Paladin blocks far less than D2's, because automatic points skip Dexterity (HOR-5146); Blessed Hammer takes all of Concentration where D2 gives half (HOR-1495).
- **Sorceress:** Frost Armor shows a dodge chance over 100%; a cap would be a nerf (HOR-8993). In October's audit Cold Mastery was damage where D2 pierces resistance (HOR-1014); masteries have changed twice since (HOR-2408, HOR-9182).
- **Warlock:** Blade Warp teleports the hero whatever the steering (HOR-9468).
- **Skills fire with any weapon,** so a bow skill with an axe uses the axe's procs. D2's restrictions were put off (HOR-3469). Attack also ignores a worn bow for other classes than the Amazon (HOR-7589), and weapon speed was never read in the first audit (HOR-1066).
- **Melee heroes may stop using skills against many ranged monsters.** Not reproduced (HOR-2100).
- **Which classes are too slow at depth** waited on the owner (HOR-5654).

## Fidelity to D2

These came from the audits of [monsters](../audits/2026-10-24-d2-monsters.md) and [hero damage](../audits/2026-10-24-d2-hero-damage.md), and their tickets were cancelled.

- **Monsters weaker than D2's:** magic and random-element attacks deal nothing, poison lengths are cut, Spectral Hit adds no damage, Act V's levels are low on Nightmare and Hell, and one Poison Strike is flat (HOR-2829, HOR-2831, HOR-2832, HOR-2836, HOR-2837). No reason is given; fixing them makes the game harder.
- **Heroes stronger than D2's:** gear damage counted twice, synergies and masteries stacking, Thorns, Crushing Blow with curses, Static Field, poison overwriting and more (HOR-2840, HOR-2841, HOR-2844 to HOR-2851). Probably left by the no-nerfs rule, though the tickets don't say. Some may have changed with November's weapon formula.
- **Inferno from Megademons is off D2's** (HOR-1554).

## Items

- **The old Attack Damage number still drives mercenaries and some casters' weapon attacks,** so ethereal and enhanced damage hardly matter there (HOR-8605).
- **Crafted items may be too strong, too easy and all alike,** because lines have fixed values. The advice was to roll ranges (HOR-9020).
- **A ring that vanished** (Bul-Kathos', HOR-6144) and **damage charms that lower damage** (HOR-5391) were never reproduced. Diagnostics don't record recent pickups, so "picked up, then gone" stays unexplained (HOR-6565).
- **Sunder Charms:** their order with curses (HOR-9498) and resistances that stay after one comes off (HOR-9540) were open; 20261217.2 fixed one case (HOR-9507).
- **The Uniques tab keeps one two-hand runeword only** (HOR-6866), and **the Horadric Malus can't be dropped** (HOR-7544).
- **Own Battle Command overwrites Call to Arms' longer one** (HOR-6558).
- **Changing the loot filter while loot still flies** can show a name at the old place (HOR-8006).

## Interface

- **Missing cues:** when everything is immune (HOR-5978), gear's Chilling Armor (HOR-5988), summons' and mercenary's auras (HOR-5829, before December's buff icons), passives cast from charges (HOR-5734), and a saved mute (HOR-5022; a run now says so, but check the menus).
- **Wording and small things waiting for a call:** the wave's "left" (HOR-6117), SHOW ITEMS OFF (HOR-6387), Enigma's waiting look (HOR-5986), Hydra's re-summoning (HOR-6166), the dark box behind item names (HOR-4304), Find Item's real numbers (HOR-4320), Shift-click selling with the stash open (HOR-6143), and a blurred panel with the stash open (HOR-6512).
- **Unverified drawing bugs:** a garbled crafting title and an overlapping hint in headless Chrome (HOR-8969, HOR-8970), passive procs missing from "From your gear" (HOR-9578), an odd split of a Hellforged temper (HOR-8791).
- **Controllers:** gaps in placing and swapping items, the Uniques tab and skill tree descriptions (HOR-3214). Later builds changed much of this.
- **Black silhouettes for monsters on one AMD desktop** (HOR-1086), and **a mouse's side button reloading the app** (HOR-1464). Closed.

## Desktop, extraction and performance

- **Setup fails on incomplete, modified or old installs.** About 50 reports by 23 December, most from unfinished D2R downloads (HOR-6035). 20261224.1 carries a fix for one D2R setup problem.
- **Pressing Extract within two seconds of Cancel** on Windows sticks; a branch for leftover files was unfinished (HOR-8574). 20261219.1 waits for them.
- **A cancelled, stalled update download** logs an unhandled error (HOR-9434).
- **Progress lost on the desktop.** Reports of a save going back after a restart or hours later were not explained in these sources (HOR-6705, HOR-9462).
- **About one-second stalls on Windows** were never traced to a cause; reports were gathered on HOR-711.
- **Monster movement and grid queries** take about a fifth of a replay's processor time (HOR-8014).
- **Website only, no longer supported:** growing graphics memory on Windows browsers (HOR-849), a TLS error for one visitor (HOR-482), a black strip and small input fields on real iPhones (HOR-135, HOR-2445), full runs on real phones never verified (HOR-93), and a 4 GB Android run that stopped getting waves (HOR-2470).

## Replays *(online)*

- **One floor item more or less** than the player's game, mid-act, on the latest builds. Cause not found (HOR-9620).
- **Runs of 20261125.1** were still refused from the backlog; a related fix shipped on 22 December (HOR-9536).
- **A Burning Essence stack above what the replay made** refuses honest runs. A read-only view was proposed to find out why (HOR-9537).
- **A press on a gear screen the replay never opened,** about 690 runs in six days (HOR-9300), and **a level-up screen the replay stood on** while the game ticked, in Tools of the Trade (HOR-9034). 20261211.1 shipped diagnostics for both.
- **Smaller mismatches:** a tiny drift in a Barbarian's state (HOR-8540), gold short at the end of Act II, probably an auto-sell (HOR-8711), Charsi's ranks past maximum differing between acts (HOR-8734), gloves worn mid-run (HOR-8790), and a curses test that differs only under load (HOR-8785).
- **One old build's kit parted on most of its runs,** in a loop that offered disagreed jobs again (HOR-9092, HOR-9131).
- **About 105,000 launch-week runs no app can take,** because of their data version. A built and tested fix was never merged (HOR-9308).
- **Old jobs can go ahead of new top places** (HOR-8742), and putting back an older simulation asks again for runs it had refused (HOR-8302).
- **Loot filter changes in the camp** send the whole filter and can be refused as too large (HOR-9445).

## Tests, tools and release

- **Dependencies with known vulnerabilities.** On 28 December 2026 Electron, Vite, Wrangler and the packaging tools were updated, which left no critical one. `npm audit` still names 7, all in electron-builder and what it brings: it packages the app on your own computer, and none of it ships to players. A fix needs electron-builder's next major version. Pixi, TypeScript and Vitest were left as they were, with nothing known against them. After an Electron update, play a run and check that it still replays. A new major version also needs [the server told](../setup/README.md#1-the-settings-projectjson).
- **The hero damage tool reads about half the game's damage,** and its parity check fails (HOR-8295).
- **Two tools are broken:** the replay case for a forged door tests nothing (HOR-8607), and the stage's history scenario crashes on tables without row ids (HOR-8611).
- **A loot ladder test fails under load,** its margin is thin (HOR-7550). Two input harness tools failed in October; closed (HOR-3041).
- **Checkouts without game files** fail some craft and online tests; cause not established (HOR-9503).
- **Raising the oldest accepted build** is still a step to remember, not one the runbook does (HOR-9064). So is staging's simulation before the modes gate (HOR-9216).
- **The follow-ups of 5 December's review:** a gate that loads real saves, craft ranges pinned for every item type, an update that clears its own notice, one emergency script. Whether each was built isn't recorded here ([the review](../audits/2026-12-05-release-lessons.md)).
- **After the takedown:** anyone who hosts anything of this project answers for it themselves (HOR-8360). Read [the takedown page](../takedown.md) and [the legal notice](../../LEGAL.md) first.

# Writing

How every line of English in the project reads: docs, tickets, changelog lines, code comments, test names, commit messages, the game's own text and prompts for an AI assistant. Korean and Chinese follow [Languages](reference/languages.md). The rule under all of it: **the plainest concrete sentence that states the exact fact.**

## The rules

- **Say the fact first.** Start with what changed, what is true or what was found. "Charsi's store opens on her Ranks tab", not "We made some improvements to how Charsi's store is organised."
- **Name the actual thing.** Use the name the code, the game or D2 uses: Charsi, the Blood Moor, `meta.ts` `resetHero`, Terror tier 12. Not "it", "the system", "the feature" or "this part".
- **One name per thing.** Use D2's word where D2 has one (mercenary, waypoint, Horadric Cube, -% to Enemy Resistance), the project's word where it has one (a run, the camp, a tier, the batch), and keep it. Don't rotate synonyms for variety: a reader takes a new word for a new thing.
- **Literal words.** No metaphors standing in for a technical fact ("the merc's brain", "plumbing", "wire up", "swallow an error"). Say what happens: "the merc picks his target", "the error is logged and the run goes on".
- **Plain verbs.** Check vague verbs and say what they mean: "handles", "supports", "manages", "keeps", "takes care of". "The save keeps the hero" → "the save stores the hero's level, gear and build".
- **One claim per sentence.** Split a sentence that carries two facts. Use a list when the reader compares or checks items, not to break up prose.
- **Cut before you reword.** Delete what repeats the code, an earlier sentence or a rule written elsewhere (link it instead). A shorter text is usually the fix.
- **Keep the exact facts when simplifying.** Numbers, conditions, timing and exceptions stay: "once per run", "at level 30 or higher", "except act bosses", "21 s once, converting an old file".
- **No coaching and no praise.** No "simply", "just", "obviously", "note that", "it's worth mentioning". No "elegant", "robust", "seamless", "powerful". State the fact and stop.

## Where each reads differently

- **Living docs:** what is true now, in the present tense ([Writing a living doc](README.md#writing-a-living-doc)).
- **Linear:** a ticket's title is the defect or the change, specific enough to find months later. A comment leads with the outcome (merged, shipped, measured), then the numbers and what's left.
- **The game's own text** (skills, passives, skill options, items, ranks, menus, notices) is simple, concise and easy to understand at a glance (the owner, 24 Oct). One short plain sentence saying what it does, with its number: "Fire Ball also bursts round each corpse it makes, for half its damage." Never a chain of fragments, never a word the game doesn't define. D2's own text where D2 has the thing.
- **Changelog lines** (`changes/<ticket>.json`) are for players, on the NEWS page and in Discord: what they'll see or feel, in a sentence they get at a glance (the owner, 24 Oct: "changelog is so hard to understand"). The checklist below.
- **Code comments** say why and what must stay true, never what the next line does. The ticket ref goes in parentheses (HOR-2537).
- **Test names** state the condition and the result: "a click counts only where its press began".
- **Commit messages:** the subject is the change, then why in a sentence or two, then the commit hook's `Docs:` lines.
- **Prompts for other sessions** give the goal, what's known and ruled out, the files to read and what to report, in the same plain words: an agent follows exactly what it's told.

### Game text checklist

For a skill's, a passive's or a skill modifier's line, a card, a notice or a menu hint (HOR-2870). `tests/gameTextStyle.test.ts` holds the first three for every skill, passive and option.

1. **No colon or semicolon joining fragments.** "No corpses: a stack a second standing still" becomes "Each second you stand still speeds recharge 6%". D2's own `Label: value` lines (a stat, "Points free: 3 of 10") stay.
2. **Short.** An option's line is at most 120 characters; a skill's or passive's at most 180. It also wraps to no more rows on a level-up card than the card has room for (`tests/cards.test.ts`).
3. **Only words the game defines.** Not "meal", "haste", "stacks", "proc", "tick" (a second's share of a fire), "DoT", "AoE", "crit" (D2 says critical strike), "cooldown" (the game says recharge).
4. **Write it from the code.** Say what triggers it, what it does, how much, for how long and up to what limit. A number has its unit ("for 3 seconds", "30%"), and a distance is relative ("50% farther") unless the skill's own line gives it.
5. **A subject in every sentence.** Use the skill's thing ("Each bolt", "The storm") or "It". Address the hero as "you".
6. **Never "her" or "she" for the hero.** A hero is any class, played by anyone (the owner, 27 Oct, HOR-3905). Write "you", "this hero", "your Sorceress" or the hero's name. Code comments may keep "her", and D2's women keep theirs (Akara, Andariel, the Rogue). `tests/heroWords.test.ts` holds this for every line of the game, `tests/leaderboardWords.test.ts` for the leaderboard's on the website too.
7. **A notice that something failed says what the player can do.** Say what happened in the player's terms, then the fix, or that nothing undoes it for this hero: "A run started offline or with Send my runs off, so the leaderboard missed it", then "This hero can never rank again, but a new Hardcore hero can".
8. **D2's text first, where D2 has the thing.** Start from D2's description of the skill and change only what the game does differently.
9. **Korean and Chinese for every line,** in D2R's words ([Languages](reference/languages.md)).

### Changelog checklist

For every line in `changes/<ticket>.json`. `node tools/changelog.ts check` (`lineStyle`) holds 2, 3 and 7: the merge and the release fail on a line that breaks them.

1. **What the player meets first,** then what changed for them: the skill, the potion, the screen, the monster. Not the mechanism, the table or the formula.
2. **One change, one sentence, at most 140 characters.** Two changes are two lines. Drop the detail a player doesn't need to notice the change.
3. **No colon or semicolon joining fragments,** and no second sentence.
4. **Numbers a player can feel:** "twice as much", "for 3 seconds", "+25% Magic Find". Not "D2's share", "its row" or "a hundredth of a point".
5. **A fix says what was wrong, plainly:** "Fanatic champions no longer attack 1.6 times as fast".
6. **"As in Diablo II" only where it's the reason,** once, at the end. Not on every line.
7. **Only words the game shows:** no code names, files, ticket numbers or jargon (proc, tick, crit, cooldown, DoT).
8. **"Your hero", never "her" or "she",** as in the game's text.
9. **Korean and Chinese for every line,** in D2R's words (ko.json, zh.json, zh-TW.json).

Before and after, from build 20261024.2:

- "Healing potions heal Diablo II's share: twice what they did for the Sorceress, the Necromancer and the Druid, three times for…" → "Healing potions heal 2 to 4 times as much as before, by class, as in Diablo II"
- "The death screen no longer counts hits from several monsters landing at once as one blow: it names the blow that killed you…" → "The death screen names the blow that killed you, with your last second's damage beside it"
- "A Sand Maggot's spit no longer hits for 6-12 where Diablo II's deals a hundredth of a point…" → "Sand Maggots' spit no longer hits for 6-12, as in Diablo II, where it does almost nothing"

## Before sending

1. Does the first sentence say the fact?
2. Is every thing named by its real name, the same name each time?
3. Is there a vague verb, a metaphor or a coaching word left?
4. Can a sentence or a list go without losing a fact?
5. Are the numbers, conditions and exceptions still there?

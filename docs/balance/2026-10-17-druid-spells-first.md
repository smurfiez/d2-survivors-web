# Spells first: a Druid's wereform no longer takes his spells (HOR-498)

2026-10-17. From a player's report on Reddit: a Druid with powered-up elemental skills who takes a late
point in Werewolf or Werebear stays in the form, can't cast, and loses his damage.

## Why

As built for HOR-206, a form ran its D2 length (40 s here) and turned back early only when nothing had come near for
2 s (`FORM_IDLE`). He then stayed himself for `HUMAN_GAP` (4 s) and shifted again. In a survivors horde something
is always near, so a Druid holding a wereform spent about 90% of his time shifted. Shifted, he casts no spells (D2's
rule). A dense field in `tests/druidSpellsFirst.test.ts`, 60 s, four spells at level 8:

| Build | Arctic Blast | Firestorm | Fissure | Twister |
|---|---|---|---|---|
| Spells alone | 71 casts | 66 | 32 | 63 |
| The same + Werewolf or Werebear, on main | 6 (gaps of 40 s) | 6 | 4 | 6 |
| The same + Werewolf or Werebear, now | 71 | 66 | 32 | 63 |

## The rule (the issue's option 1, plus option 3's red text)

- **Which spells come first.** A spell he holds and isn't resting (HOR-373) comes first if he has put more levels in
  it than in his furthest wereform. An evolution counts as its base maxed (8), and a tie goes to the form. A late
  wereform point (level 1 to a few) never holds back the spells he has built on. A Shapeshifter's spells, no further
  on than his forms (the harness Shapeshifter's starting Firestorm, even evolved to Molten Boulder), wait for his
  forms as before.
- **When he shifts.** Only when none of those spells will want casting within 2 s (`SPELL_WAIT`). A spell that's
  recharged but found nothing to cast at doesn't count: a full pack, a spirit already up, nothing in its range.
- **When he turns back.** As soon as one of those spells is ready and has something to cast at. He stays himself 0.5 s
  (`SPELL_GAP`) to cast it, then shifts again once they're all recharging. A form running out or idling keeps
  `HUMAN_GAP`.
- **Asking only with a target.** Each spell now asks whether he's shifted after it has found a target, not before. So
  one with nothing in range can't turn him back, and he doesn't flap between forms. Arctic Blast and Werewolf with the
  horde at 185 yards (outside Arctic Blast's 170, inside the 200 he shifts at) flapped 114 times a minute without this.
  Now he shifts at most 12 times.
- **What the wereform sees.** `updateSkills` hands the held skills to the world (`world.held`), with their recharge,
  so the form knows which spells are due.
- **Spells with short recharges.** If every spell that comes first recharges in under 2 s (Tornado's 1.2 s), he never
  shifts. His spells are exactly what they were without the wereform, but the wereform adds nothing until he levels it
  past them. Long recharges (Armageddon, Hurricane) leave room for the form between casts: Armageddon with Werewolf 7
  casts 7 times a minute (2 on main) and swings 129 times (125).
- **The cards.** Werewolf, Werebear, Fury, Maul and Shock Wave say "No spells" in red (`SkillDef.caveat`; Korean
  주문 불가): on the card after its text, as one line of words (cards stand no taller), and under the description in
  the skill hover. The harness reads the caveat with the text, so its ranged plans still pass the wereforms by.

## Measured

Kiting Normal runs of 15 minutes each, 8 a build, the branch against main (`node tools/harness/matrix.ts --classes
druid --builds wind,shapeshift,windwolf --modes kite --runs 8 --minutes 15`). Main's game code was checked out into the
same checkout for its runs, with the branch's harness build list. Wind + Werewolf (`windwolf`) is new: the Wind plan
with Werewolf after its other cards, the reported player.

| Build | Kills, median [range] | Level | Act at 15 min | Deaths | Damage a minute, median | Wereforms' share |
|---|---|---|---|---|---|---|
| Wind + Werewolf, main | 624 [297-1027] | 24 | II in all 8 | 0 | 16,969 | 8% |
| Wind + Werewolf, now | 2928 [427-3796] | 31 | III in 7 of 8 | 0 | 74,572 | 0% |
| Shapeshifter, main | 1407 [692-2075] | 29.5 | III in 3 | 0 | 32,859 | 90% |
| Shapeshifter, now | 1300 [860-1915] | 29 | III in 4 | 0 | 31,716 | 90% |
| Wind, main | 3060 [2502-3897] | 31.5 | III in 7 | 0 | 81,525 | - |
| Wind, now | 2599 [1214-4538] | 31 | III in 6 | 0 | 74,998 | - |

- **Wind + Werewolf** plays as a Wind Druid again: about Wind's kills and damage, where main left it at a fifth of
  them. It levels its Werewolf less than its spells, so the form rarely comes in. That's the rule working as meant.
- **Shapeshifter** is unchanged within run-to-run noise: the same share from his forms and no deaths. A first
  version put every spell first. Its Molten Boulder outranked his Werewolf, his forms dealt nothing, and he died in 4
  of 8 runs. That's why a spell now needs more levels than the form.
- **Wind** holds no wereform, so its code path is unchanged (the spells' target-then-form order behaves the same with
  no form). The gap between its medians is run-to-run variance; the ranges overlap almost entirely.

The pace review's quick check (`npm run balance:pacing -- --quick`, one fresh Normal run a class, kiting and wearing
what she finds) on the branch, and on main's game code in the same checkout. Its Druid is the smart build, which took
no wereform on either:

| Smart Druid | End | Act minutes (I-V) | Level out of each act | Kills | Deaths |
|---|---|---|---|---|---|
| main | Baal killed at 31:48 | 6.5, 6.6, 6.3, 6.2, 6.2 | 21, 31, 37, 48, 61 | 12,464 | 0 |
| now | Baal killed at 31:54 | 6.5, 6.4, 6.3, 6.2, 6.3 | 22, 31, 37, 47, 59 | 12,761 | 0 |

The other six classes don't run the Druid's code. Main's check gives 5 PASS and 10 FAIL against the committed
baseline, and the branch's 4 and 11. The one verdict that differs is the last evolution's act, a median of the seven
classes' single runs: Act IV on main, Act III now. Run-to-run noise moves it, and the Druid's own run is alike on both.

## Also seen

- **Nature's Peace and Oak Sage (on main too):** a Druid with Oak Sage wearing Nature's Peace has his Oak Sage's life
  taken back for his first second (165, then 248). The ring's charge recasts the spirit at its own level until his own
  Oak Sage's next cast. `tests/naturesPeace.test.ts`'s werebear case dodged it by shifting on the first frame. It
  now starts at the second second, and the alternation it checks is unchanged. Not fixed here.
- **Changelog:** the branch's entry is "PENDING", so `tests/whatsNew.test.ts` fails until the merge numbers it, as
  the test means it to.

// HOR-8999: players rerolled Charged Essences for a line the craft could no longer deal, as the item's lines had already
// blocked it (craft.ts takes: All Resistances and a single resistance, an affix and the unique line of its stat). The
// pick screen now says, under the item, which lines can't come any more (craft.ts closedLines, craftView.ts closedLine).
import { existsSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, test } from "vitest";
import {
  closedLines,
  craftBases,
  craftLines,
  newCraft,
  openLines,
  resetCraftLines,
} from "../src/game/craft.ts";
import { useItemStats, type ItemStatData } from "../src/game/itemStats.ts";
import ko from "../src/game/lang/ko.json";
import zh from "../src/game/lang/zh.json";
import zhTW from "../src/game/lang/zh-TW.json";
import {
  untranslated,
  untranslatedChinese,
} from "../src/game/lang/coverage.ts";
import { Translator } from "../src/game/lang/translate.ts";
import { installEnv } from "../tools/harness/headless/env.ts";
import type {
  CraftPickActions,
  CraftPickView,
  CraftPrinter,
} from "../src/game/craftView.ts";

const TABLES = "public/d2/itemstats.json";
const tables = existsSync(TABLES)
  ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData)
  : null;

let craft: typeof import("../src/game/craftView.ts");
beforeAll(async () => {
  installEnv({ root: process.cwd(), url: "http://localhost/" });
  craft = await import("../src/game/craftView.ts");
});

/** A craft on `base` for `cls` with `lines` picked, each at Unique. */
function crafting(
  cls: Parameters<typeof newCraft>[0],
  base: string,
  lines: string[],
) {
  const state = newCraft(cls, 7, 0);
  state.picks.push(
    { line: base, tier: 0, handicap: null },
    ...lines.map((line) => ({ line, tier: 3 as const, handicap: null })),
  );
  return state;
}

describe("the lines the item has closed (HOR-8999, craft.ts closedLines)", () => {
  test("none before a line is picked", () => {
    expect(closedLines(newCraft("sorceress", 7, 0))).toEqual([]);
    expect(closedLines(crafting("sorceress", "Defender", []))).toEqual([]);
  });

  test("All Resistances closes the four single ones, and a single one All Resistances; never the line picked", () => {
    expect(
      closedLines(crafting("sorceress", "Defender", ["a:g116:fireResist"])).map(
        (l) => l.key,
      ),
    ).toEqual([
      "a:g117:coldResist",
      "a:g118:fireResist",
      "a:g119:lightningResist",
      "a:g120:poisonResist",
    ]);
    expect(
      closedLines(crafting("sorceress", "Defender", ["a:g118:fireResist"])).map(
        (l) => l.key,
      ),
    ).toEqual(["a:g116:fireResist"]);
  });

  test("every base, every line: the closed lines are what the deal no longer offers, less the lines picked", () => {
    for (const cls of [
      "amazon",
      "assassin",
      "barbarian",
      "druid",
      "necromancer",
      "paladin",
      "sorceress",
    ] as const) {
      for (const base of craftBases(cls)) {
        const lines = craftLines(base, cls);
        for (const a of lines) {
          const state = crafting(cls, base, [a.key]);
          const open = new Set(openLines(state).map((l) => l.key));
          const closed = closedLines(state).map((l) => l.key);
          expect(closed, `${cls} ${base} ${a.key}`).toEqual(
            lines
              .filter((l) => l.key !== a.key && !open.has(l.key))
              .map((l) => l.key),
          );
        }
      }
    }
  }, 60_000);

  test.skipIf(!tables)(
    "an affix closes the uniques' line of its stat, and that line the affix: Mana stolen on gloves",
    () => {
      useItemStats(tables);
      resetCraftLines();
      expect(
        closedLines(
          crafting("assassin", "Demonhide Gloves", ["a:g28:manaLeech"]),
        ).map((l) => l.key),
      ).toContain("u:manadrainmindam|");
      expect(
        closedLines(
          crafting("assassin", "Demonhide Gloves", ["u:manadrainmindam|"]),
        ).map((l) => l.key),
      ).toContain("a:g28:manaLeech");
      useItemStats(null);
      resetCraftLines();
    },
  );
});

describe("the pick screen's line (craftView.ts closedLine)", () => {
  test("the closed lines once each, none the item already shows; nothing when none is closed", () => {
    expect(craft.closedLine([])).toBeNull();
    expect(
      craft.closedLine([
        "Cold Resist +30%",
        "Fire Resist +30%",
        "Cold Resist +30%",
      ]),
    ).toBe("Can't come any more: Cold Resist +30% · Fire Resist +30%");
    expect(
      craft.closedLine(
        ["+3 to Combat Skills (Barbarian Only)"],
        ["+3 to Combat Skills (Barbarian Only)"],
      ),
    ).toBeNull();
  });

  test("it reads in Korean and both Chinese", () => {
    const line = craft.closedLine(["Cold Resist +30%", "All Resistances +30"])!;
    const single = craft.closedLine(["Fire Resist +30%"])!;
    for (const text of [line, single]) {
      expect(
        untranslated(new Translator([ko as Record<string, string>]), text),
      ).toBeNull();
      expect(
        untranslatedChinese(
          new Translator([zh as Record<string, string>]),
          text,
        ),
      ).toBeNull();
      expect(
        untranslatedChinese(
          new Translator([zhTW as Record<string, string>]),
          text,
        ),
      ).toBeNull();
    }
  });

  const actions: CraftPickActions = {
    pick: () => {},
    reroll: () => {},
    raise: () => {},
    leave: () => {},
  };
  const view: CraftPickView = {
    title: "Wave 3 of 7",
    subtitle: "Pick a line for your item",
    item: [
      { text: "Ghoul Gyre", color: "orange" },
      { text: "Defender", color: "orange" },
      { text: "All Resistances +30", color: "blue" },
      { text: "Next wave: Terror 200", color: "grey" },
    ],
    handicaps: ["-10% Faster Run/Walk"],
    cards: [
      {
        tier: "Magic",
        tone: "magic",
        lines: [{ text: "+20 to Life", color: "blue" }],
        icon: null,
        handicap: "-20% Faster Cast Rate",
        raise: true,
        cost: 2,
      },
    ],
    hatred: 3,
    destruction: 1,
    reroll: true,
    leave: true,
  };
  const printed: { text: string; color: string | null }[] = [];
  const print: CraftPrinter = (text, _font, color) => {
    printed.push({ text, color });
    const node = document.createElement("canvas");
    node.dataset.text = text;
    return node;
  };
  const all = (node: any): any[] => [
    node,
    ...(node.children ?? []).flatMap(all),
  ];
  const root = () =>
    [...(document.body as any).children]
      .reverse()
      .find((n: any) => String(n.className).split(" ").includes("craft-pick"));
  const texts = (node = root()) =>
    all(node).flatMap((n) =>
      n.dataset?.text !== undefined ? [n.dataset.text as string] : [],
    );
  const byClass = (cls: string) =>
    all(root()).filter((n) =>
      String(n.className ?? "")
        .split(" ")
        .includes(cls),
    );

  test("under the item, out of its box, in grey, before the handicaps", () => {
    const picks = new craft.CraftPicks();
    printed.length = 0;
    picks.show(
      { ...view, closed: ["Cold Resist +30%", "Fire Resist +30%"] },
      actions,
      print,
    );
    const words = "Can't come any more: Cold Resist +30% · Fire Resist +30%";
    const shown = texts();
    expect(shown).toContain(words);
    expect(printed.find((p) => p.text === words)?.color).toBe("grey");
    expect(texts(byClass("craft-item")[0])).not.toContain(words);
    expect(shown.indexOf(words)).toBeGreaterThan(
      shown.indexOf("Next wave: Terror 200"),
    );
    expect(shown.indexOf(words)).toBeLessThan(
      shown.indexOf(craft.CRAFT_HANDICAP_HINT),
    );
    picks.hide();
  });

  test("no line when nothing is closed", () => {
    const picks = new craft.CraftPicks();
    picks.show(view, actions, print);
    expect(texts().filter((t) => t.startsWith("Can't come"))).toEqual([]);
    picks.show({ ...view, closed: [] }, actions, print);
    expect(texts().filter((t) => t.startsWith("Can't come"))).toEqual([]);
    picks.hide();
  });
});

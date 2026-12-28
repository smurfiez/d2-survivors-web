import test from "node:test";
import assert from "node:assert/strict";
import { planSweep } from "../plan.mjs";
import { CLASSES } from "../diff.mjs";

function tierObj(tier, runs, classes, overrides = {}) {
  return {
    tier,
    runs,
    players: 10,
    best: { time: 100, name: "Alice", class: "amazon" },
    classes,
    ...overrides,
  };
}

function tiersObj(...tiers) {
  const highest = tiers.reduce((max, t) => Math.max(max, t.tier), 0);
  return { highest, tiers };
}

function baselineFixtures() {
  return {
    tiersByMode: {
      sc: tiersObj(
        tierObj(1, 50, ["amazon", "druid"]),
        tierObj(101, 500, ["amazon", "barbarian"]),
      ),
      hc: tiersObj(tierObj(1, 200, ["amazon"])),
    },
  };
}

const LADDER_KEYS = ["hc-ladder:all", ...CLASSES.map((c) => `hc-ladder:${c}`)];
const TOP_KEYS = ["top:sc", "top:hc"];

function keysOfKind(tasks, kind) {
  return tasks.filter((t) => t.kind === kind).map((t) => t.key);
}

test("baseline plans all-class and per-class boards for listed tiers plus ladder and top", () => {
  const { tiersByMode } = baselineFixtures();
  const { observations, tasks } = planSweep({
    kind: "baseline",
    tiersByMode,
    prevSummary: [],
  });

  assert.deepEqual(keysOfKind(tasks, "board"), [
    "sc:tier-1",
    "sc:tier-101",
    "sc:tier-101:amazon",
    "sc:tier-101:barbarian",
    "hc:tier-1",
    "hc:tier-1:amazon",
  ]);
  assert.equal(tasks.length, 17);
  assert.deepEqual(keysOfKind(tasks, "ladder"), LADDER_KEYS);
  assert.deepEqual(keysOfKind(tasks, "top"), TOP_KEYS);

  assert.equal(observations.length, 3);
  assert.deepEqual(observations[0], {
    mode: "sc",
    tier: 1,
    runs: 50,
    players: 10,
    bestTime: 100,
    bestName: "Alice",
    bestClass: "amazon",
    classes: ["amazon", "druid"],
  });
  assert.deepEqual(
    observations.map((o) => [o.mode, o.tier]),
    [
      ["sc", 1],
      ["sc", 101],
      ["hc", 1],
    ],
  );
});

test("full ignores prevSummary and matches the baseline task set", () => {
  const { tiersByMode } = baselineFixtures();
  const baseline = planSweep({ kind: "baseline", tiersByMode, prevSummary: [] });
  const prevSummary = baseline.observations.map((o) => ({ ...o }));
  const full = planSweep({ kind: "full", tiersByMode, prevSummary });
  assert.deepEqual(full.tasks, baseline.tasks);
  assert.deepEqual(full.observations, baseline.observations);
});

test("incremental with identical summary plans only ladder and top tasks", () => {
  const { tiersByMode } = baselineFixtures();
  const baseline = planSweep({ kind: "baseline", tiersByMode, prevSummary: [] });
  const { observations, tasks } = planSweep({
    kind: "incremental",
    tiersByMode,
    prevSummary: baseline.observations,
  });
  assert.equal(keysOfKind(tasks, "board").length, 0);
  assert.equal(tasks.length, 11);
  assert.equal(observations.length, 3);
  assert.deepEqual(tasks, baseline.tasks.filter((t) => t.kind !== "board"));
});

test("incremental changed tier plans only that tier's boards", () => {
  const { tiersByMode } = baselineFixtures();
  const baseline = planSweep({ kind: "baseline", tiersByMode, prevSummary: [] });
  tiersByMode.sc.tiers[1].runs = 501;
  const { tasks } = planSweep({
    kind: "incremental",
    tiersByMode,
    prevSummary: baseline.observations,
  });
  assert.deepEqual(keysOfKind(tasks, "board"), [
    "sc:tier-101",
    "sc:tier-101:amazon",
    "sc:tier-101:barbarian",
  ]);
});

test("best.time, best.name, best.class, players, and classes changes each trigger the tier", () => {
  const mutations = [
    (t) => { t.best.time = 95; },
    (t) => { t.best.name = "Bob"; },
    (t) => { t.best.class = "druid"; },
    (t) => { t.players = 11; },
    (t) => { t.classes = ["amazon", "druid"]; },
  ];
  for (const mutate of mutations) {
    const { tiersByMode } = baselineFixtures();
    const baseline = planSweep({ kind: "baseline", tiersByMode, prevSummary: [] });
    mutate(tiersByMode.sc.tiers[1]);
    const { tasks } = planSweep({
      kind: "incremental",
      tiersByMode,
      prevSummary: baseline.observations,
    });
    const boards = keysOfKind(tasks, "board");
    assert.ok(boards.includes("sc:tier-101"), "expected sc:tier-101 board");
    assert.ok(boards.every((key) => key.startsWith("sc:tier-101")), `unexpected board ${boards}`);
  }
});

test("classes set change uses the union of old and new classes for the class boards", () => {
  const { tiersByMode } = baselineFixtures();
  const baseline = planSweep({ kind: "baseline", tiersByMode, prevSummary: [] });
  tiersByMode.sc.tiers[1].classes = ["amazon", "druid"];
  const { tasks } = planSweep({
    kind: "incremental",
    tiersByMode,
    prevSummary: baseline.observations,
  });
  assert.deepEqual(keysOfKind(tasks, "board"), [
    "sc:tier-101",
    "sc:tier-101:amazon",
    "sc:tier-101:barbarian",
    "sc:tier-101:druid",
  ]);
});

test("vanished tier is planned from its stored summary and emits no observation", () => {
  const { tiersByMode } = baselineFixtures();
  const baseline = planSweep({ kind: "baseline", tiersByMode, prevSummary: [] });
  const prevSummary = [
    ...baseline.observations,
    {
      mode: "hc",
      tier: 5,
      runs: 150,
      players: 30,
      bestTime: 80,
      bestName: "Carol",
      bestClass: "paladin",
      classes: ["paladin", "warlock"],
    },
    {
      mode: "hc",
      tier: 6,
      runs: 50,
      players: 10,
      bestTime: 70,
      bestName: "Dan",
      bestClass: "warlock",
      classes: ["warlock"],
    },
  ];
  const { observations, tasks } = planSweep({
    kind: "incremental",
    tiersByMode,
    prevSummary,
  });
  assert.deepEqual(keysOfKind(tasks, "board"), [
    "hc:tier-5",
    "hc:tier-5:paladin",
    "hc:tier-5:warlock",
    "hc:tier-6",
  ]);
  assert.equal(observations.length, 3);
  assert.equal(
    observations.some((o) => o.mode === "hc" && (o.tier === 5 || o.tier === 6)),
    false,
  );
});

test("crossing the 100-run gate either way plans class boards from the union of classes", () => {
  // Crossing down: old runs > 100 keeps old-only classes.
  {
    const prevSummary = [
      {
        mode: "sc",
        tier: 7,
        runs: 120,
        players: 20,
        bestTime: 90,
        bestName: "Alice",
        bestClass: "amazon",
        classes: ["amazon", "barbarian"],
      },
    ];
    const tiersByMode = {
      sc: tiersObj(
        tierObj(7, 80, ["amazon"], {
          players: 20,
          best: { time: 90, name: "Alice", class: "amazon" },
        }),
      ),
      hc: tiersObj(),
    };
    const { tasks } = planSweep({ kind: "incremental", tiersByMode, prevSummary });
    assert.deepEqual(keysOfKind(tasks, "board"), [
      "sc:tier-7",
      "sc:tier-7:amazon",
      "sc:tier-7:barbarian",
    ]);
  }
  // Crossing up: new runs > 100 includes new-only classes.
  {
    const prevSummary = [
      {
        mode: "sc",
        tier: 7,
        runs: 80,
        players: 20,
        bestTime: 90,
        bestName: "Alice",
        bestClass: "amazon",
        classes: ["amazon"],
      },
    ];
    const tiersByMode = {
      sc: tiersObj(
        tierObj(7, 120, ["amazon", "sorceress"], {
          players: 20,
          best: { time: 90, name: "Alice", class: "amazon" },
        }),
      ),
      hc: tiersObj(),
    };
    const { tasks } = planSweep({ kind: "incremental", tiersByMode, prevSummary });
    assert.deepEqual(keysOfKind(tasks, "board"), [
      "sc:tier-7",
      "sc:tier-7:amazon",
      "sc:tier-7:sorceress",
    ]);
  }
});

test("same-count same-best swap is not detected by incremental planning", () => {
  const prevSummary = [
    {
      mode: "sc",
      tier: 3,
      runs: 250,
      players: 40,
      bestTime: 77,
      bestName: "Alice",
      bestClass: "amazon",
      classes: ["amazon", "druid"],
    },
  ];
  const tiersByMode = {
    sc: tiersObj(
      tierObj(3, 250, ["amazon", "druid"], {
        players: 40,
        best: { time: 77, name: "Alice", class: "amazon" },
      }),
    ),
    hc: tiersObj(),
  };
  const { tasks } = planSweep({ kind: "incremental", tiersByMode, prevSummary });
  assert.equal(keysOfKind(tasks, "board").length, 0);
});

test("duplicate class entries never emit duplicate task keys", () => {
  const tiersByMode = {
    sc: tiersObj(tierObj(9, 500, ["amazon", "amazon", "druid"])),
    hc: tiersObj(),
  };
  const { tasks } = planSweep({ kind: "baseline", tiersByMode, prevSummary: [] });
  assert.deepEqual(keysOfKind(tasks, "board"), [
    "sc:tier-9",
    "sc:tier-9:amazon",
    "sc:tier-9:druid",
  ]);
  const pairs = tasks.map((t) => `${t.kind}\0${t.key}`);
  assert.equal(new Set(pairs).size, tasks.length);
});

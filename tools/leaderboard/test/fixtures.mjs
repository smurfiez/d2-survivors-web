import { CLASSES } from "../diff.mjs";

export function tiersResponse(mode, tiers) {
  void mode;
  const highest = tiers.reduce((max, t) => Math.max(max, t.tier), 0);
  return { highest, tiers };
}

export function boardResponse(boardKey, rows, checking = []) {
  return {
    board: boardKey,
    total: rows.length + checking.length,
    rows,
    checking,
  };
}

export function ladderResponse(rows) {
  return { total: rows.length, rows };
}

export function topResponse(mode, payload = {}) {
  return {
    mode: mode === "hc" ? "hardcore" : "softcore",
    computed: payload.computed ?? "2026-12-28T15:00:00Z",
    most: payload.most ?? { runs: [] },
    classes: payload.classes ?? {},
  };
}

export function boardRow(rank, id, cls = "amazon", overrides = {}) {
  return {
    rank,
    id,
    player: `player_${id}`,
    name: `Runner ${id}`,
    class: cls,
    level: 40,
    time: 100 + rank,
    endedAt: "2026-12-28T00:00:00Z",
    flags: [],
    continued: false,
    glow: true,
    replay: false,
    act: 5,
    build: [{ skill: "jab", rank: 5 }],
    ...overrides,
  };
}

export function ladderRow(rank, cls, suffix = cls) {
  return {
    rank,
    player: `player_ladder_${suffix}_${rank}`,
    name: `Ladder ${suffix} ${rank}`,
    class: cls,
    level: 50,
    xp: 1000 + rank,
    deep: 10 + rank,
    run: `run_ladder_${suffix}_${rank}`,
  };
}

export function smallWorld() {
  const topClasses = () => ({
    amazon: { runs: [1], skills: [2], items: [3], passives: [4] },
  });

  const boards = new Map([
    [
      "/boards/tier-1",
      boardResponse(
        "tier-1",
        [boardRow(1, "r_sc_1", "amazon"), boardRow(2, "r_sc_2", "druid")],
        [boardRow(0, "p_sc_1", "amazon")],
      ),
    ],
    [
      "/boards/tier-101",
      boardResponse("tier-101", [
        boardRow(1, "r_sc_101_1", "amazon"),
        boardRow(2, "r_sc_101_2", "barbarian"),
      ]),
    ],
    [
      "/boards/tier-101?class=amazon",
      boardResponse(
        "tier-101",
        [boardRow(1, "r_sc_101_1", "amazon"), boardRow(2, "r_sc_101_3", "amazon")],
        [boardRow(0, "p_sc_101_1", "amazon")],
      ),
    ],
    [
      "/boards/tier-101?class=barbarian",
      boardResponse("tier-101", [
        boardRow(1, "r_sc_101_2", "barbarian"),
        boardRow(2, "r_sc_101_4", "barbarian"),
      ]),
    ],
    [
      "/boards/hc-tier-1",
      boardResponse("hc-tier-1", [
        boardRow(1, "r_hc_1", "amazon"),
        boardRow(2, "r_hc_2", "amazon"),
      ]),
    ],
  ]);

  const ladders = new Map();
  ladders.set(
    "/hc/ladder",
    ladderResponse([ladderRow(1, "amazon", "all"), ladderRow(2, "druid", "all")]),
  );
  for (const cls of CLASSES) {
    ladders.set(`/hc/ladder?class=${cls}`, ladderResponse([ladderRow(1, cls, cls)]));
  }

  const tops = new Map([
    ["/top", topResponse("sc", { classes: topClasses() })],
    ["/top?mode=hc", topResponse("hc", { classes: topClasses() })],
  ]);

  const details = new Map();
  for (const board of boards.values()) {
    for (const row of [...board.rows, ...board.checking]) {
      if (details.has(`/runs/${row.id}`)) continue;
      details.set(`/runs/${row.id}`, {
        v: 6,
        runId: `internal_${row.id}`,
        player: row.player,
        name: row.name,
        build: "20261224.1 ·b9cdbd537",
        platform: "desktop",
        lang: "en",
        endedAt: row.endedAt,
        board: { kind: "tier", tier: 1 },
        time: row.time,
        continued: row.continued,
        act: row.act,
        replay: row.replay,
        affixes: ["Extra Fast"],
        hero: {
          class: row.class,
          level: row.level,
          xp: 1000,
          skills: [{ id: "jab", name: "Jab", level: 8 }],
          passives: [],
          trees: [0, 0, 0],
          attributes: { strength: 100 },
          stats: [{ label: "Life", value: "1,000 / 1,000" }],
        },
        merc: { name: "Emilio", level: 40, typeName: "Desert Mercenary" },
        notes: [],
      });
    }
  }

  return {
    details,
    tiers: {
      sc: tiersResponse("sc", [
        {
          tier: 1,
          runs: 50,
          players: 20,
          best: { time: 300, name: "Runner r_sc_1", class: "amazon" },
          classes: ["amazon", "druid"],
        },
        {
          tier: 101,
          runs: 150,
          players: 80,
          best: { time: 200, name: "Runner r_sc_101_1", class: "amazon" },
          classes: ["amazon", "barbarian"],
        },
      ]),
      hc: tiersResponse("hc", [
        {
          tier: 1,
          runs: 60,
          players: 30,
          best: { time: 250, name: "Runner r_hc_1", class: "amazon" },
          classes: ["amazon"],
        },
      ]),
    },
    boards,
    ladders,
    tops,
  };
}

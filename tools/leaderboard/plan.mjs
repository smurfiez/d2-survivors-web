import { CLASSES, boardKey } from "./diff.mjs";

const MODES = ["sc", "hc"];
const SWEEP_KINDS = new Set(["baseline", "incremental", "full"]);

function sameClassSet(a, b) {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size !== setB.size) return false;
  for (const cls of setA) {
    if (!setB.has(cls)) return false;
  }
  return true;
}

function observationFor(mode, tier) {
  return {
    mode,
    tier: tier.tier,
    runs: tier.runs,
    players: tier.players,
    bestTime: tier.best?.time ?? null,
    bestName: tier.best?.name ?? null,
    bestClass: tier.best?.class ?? null,
    classes: [...tier.classes],
  };
}

function tierChanged(oldSummary, next) {
  return (
    oldSummary.runs !== next.runs ||
    oldSummary.players !== next.players ||
    oldSummary.bestTime !== next.bestTime ||
    oldSummary.bestName !== next.bestName ||
    oldSummary.bestClass !== next.bestClass ||
    !sameClassSet(oldSummary.classes, next.classes)
  );
}

function unionClasses(a, b) {
  return [...new Set([...(a ?? []), ...(b ?? [])])];
}

export function planSweep({ kind, tiersByMode, prevSummary = [] }) {
  if (!SWEEP_KINDS.has(kind)) throw new TypeError(`invalid sweep kind: ${kind}`);
  if (!tiersByMode || !tiersByMode.sc || !tiersByMode.hc) {
    throw new TypeError("tiersByMode must include sc and hc responses");
  }
  if (!Array.isArray(prevSummary)) throw new TypeError("prevSummary must be an array");

  const observations = [];
  for (const mode of MODES) {
    for (const tier of tiersByMode[mode].tiers) {
      observations.push(observationFor(mode, tier));
    }
  }

  const tasks = [];
  const seen = new Set();
  const add = (taskKind, key) => {
    const pair = `${taskKind}\0${key}`;
    if (seen.has(pair)) return;
    seen.add(pair);
    tasks.push({ kind: taskKind, key });
  };
  const addBoardAndClasses = (mode, tier, classes, includeClasses) => {
    add("board", boardKey(mode, tier));
    if (includeClasses) {
      for (const cls of classes) add("board", boardKey(mode, tier, cls));
    }
  };

  if (kind === "baseline" || kind === "full") {
    for (const obs of observations) {
      addBoardAndClasses(obs.mode, obs.tier, obs.classes, obs.runs > 100);
    }
  } else {
    const prevMap = new Map();
    for (const entry of prevSummary) {
      prevMap.set(`${entry.mode}:${entry.tier}`, entry);
    }
    const listedKeys = new Set();
    const listedMap = new Map();
    for (const obs of observations) {
      const mapKey = `${obs.mode}:${obs.tier}`;
      listedKeys.add(mapKey);
      listedMap.set(mapKey, obs);
    }

    for (const [mapKey, obs] of listedMap) {
      const old = prevMap.get(mapKey);
      const mode = obs.mode;
      const tier = obs.tier;
      if (!old) {
        addBoardAndClasses(mode, tier, obs.classes, obs.runs > 100);
        continue;
      }
      if (!tierChanged(old, obs)) continue;
      const gate = old.runs > 100 || obs.runs > 100;
      addBoardAndClasses(mode, tier, unionClasses(old.classes, obs.classes), gate);
    }

    for (const old of prevSummary) {
      const mapKey = `${old.mode}:${old.tier}`;
      if (listedKeys.has(mapKey)) continue;
      addBoardAndClasses(old.mode, old.tier, old.classes, old.runs > 100);
    }
  }

  add("ladder", "hc-ladder:all");
  for (const cls of CLASSES) add("ladder", `hc-ladder:${cls}`);
  add("top", "top:sc");
  add("top", "top:hc");

  return { observations, tasks };
}

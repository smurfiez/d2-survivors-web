// Anchor-checked in-memory lane seam for the source-built extractor bundle.
// The file on disk (/extract-worker.cjs, from work/dist/extract-worker.cjs) is
// never edited; applyLaneSeam() patches its source for browser lanes and fails
// loudly if any anchor moves.

function replaceOnce(source, name, anchor, replacement) {
  const count = source.split(anchor).length - 1;
  if (count === 0) throw new Error(`extract-worker.cjs lane seam: ${name} anchor not found`);
  if (count > 1) throw new Error(`extract-worker.cjs lane seam: ${name} anchor matched ${count} times`);
  const index = source.indexOf(anchor);
  return source.slice(0, index) + replacement + source.slice(index + anchor.length);
}

export function applyLaneSeam(source) {
  if (typeof source !== "string") throw new TypeError("applyLaneSeam: source must be a string");
  let out = source;

  out = replaceOnce(
    out,
    "png-pool",
    "  const count = Math.floor((0, import_node_os2.availableParallelism)() / 2) - 1;",
    "  const count = 0;",
  );

  out = replaceOnce(
    out,
    "write-manifest-share",
    "      exchange?.wrote(name);",
    "      exchange?.wrote(name, data);",
  );

  out = replaceOnce(
    out,
    "lane-wrote-share",
    '      wrote: (name) => post({ type: "share", name, data: void 0 })',
    '      wrote: (name, data) => post({ type: "share", name, data })',
  );

  out = replaceOnce(
    out,
    "warlock-lane",
    '  { name: "Warlock", run: extractWarlock, weight: 10, reads: ["Heroes", "Interface", "Items", "Missiles", "Title and menus"], manifests: ["warlock"] }',
    '  { name: "Warlock", run: extractWarlock, weight: 10, reads: ["Heroes", "Interface", "Items", "Missiles", "Title and menus"], manifests: ["warlock"], laneOf: "Missiles" }',
  );

  out = replaceOnce(
    out,
    "next-step-signature",
    `function nextStep(steps2, started, finished, freeLanes) {
  let next;
  let best = -Infinity;
  for (const step of steps2) {
    if (started.has(step.name)) continue;`,
    `function nextStep(steps2, started, finished, freeLanes, lane2, ranOn) {
  let next;
  let best = -Infinity;
  for (const step of steps2) {
    if (started.has(step.name)) continue;
    if (step.laneOf && steps2.some((s) => s.name === step.laneOf) && ranOn.get(step.laneOf) !== lane2) continue;`,
  );

  out = replaceOnce(
    out,
    "schedule-lane-map",
    `    const unlisten = onPngWorkerStop((error) => stopped("A PNG worker", error));
    const assign = () => {`,
    `    const unlisten = onPngWorkerStop((error) => stopped("A PNG worker", error));
    const ranOn = new Map();
    const assign = () => {`,
  );

  out = replaceOnce(
    out,
    "schedule-assignment",
    `        const step = nextStep(steps2, started, finished, lanes.length - busy.size);
        if (!step) break;
        started.add(step.name);
        busy.set(lane2, step.name);`,
    `        const step = nextStep(steps2, started, finished, lanes.length - busy.size, lane2, ranOn);
        if (!step) continue;
        started.add(step.name);
        ranOn.set(step.name, lane2);
        busy.set(lane2, step.name);`,
  );

  out = replaceOnce(
    out,
    "lane-stop-reject",
    "      resolve2({ timings: timings(), left });",
    "      reject(error);",
  );

  return out;
}

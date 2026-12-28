// The extractor in its own process (Electron's utilityProcess), so the setup screen keeps drawing while it works.
// The build bundles this with tools/ into desktop/dist/extract-worker.cjs; main.ts runs it with
//   all <Diablo II folder> <output folder>         every area, for the game
//   front-end <Diablo II folder> <output folder>   only the fonts and title art, for the setup screen (seconds)
//   parts <Diablo II folder> <output folder> <step>…   only these steps (by name), over a whole extraction: an
//                                                  update's (HOR-219), the other steps' files kept as they are
// and D2_COMPRESSION=fast. It posts every step's state each time one starts or finishes, each file a step reads (at), then done
// (or error, with its code and file). The
// same file also runs as the threads of the steps run side by side (tools/lanes.ts) and of the PNG workers
// (tools/png-workers.ts), whose own code only runs there.
import { isMainThread } from 'node:worker_threads';
import { audioEncoder } from '../tools/encode.ts';
import { extractAll, FRONT_END_STEPS, STEPS } from '../tools/extract-all.ts';
import { errorDetail } from '../tools/read-retry.ts';

const port = process.parentPort;
const [mode, installDir, out, ...names] = process.argv.slice(2);
const steps = mode === 'front-end' ? FRONT_END_STEPS : mode === 'parts' ? STEPS.filter((step) => names.includes(step.name)) : STEPS;

async function main() {
  try {
    const unknown = names.filter((name) => !STEPS.some((step) => step.name === name));
    if (mode === 'parts' && (unknown.length || !steps.length)) throw new Error(`No such steps: ${unknown.join(', ') || '(none given)'}`);
    // The player's Exocet goes in after, from main.ts: it can be picked while this runs.
    const timings = await extractAll(installDir, out, {
      steps,
      fresh: mode !== 'parts',
      onProgress: (states) => {
        port.postMessage({ type: 'progress', steps: states });
        const running = states.filter((s) => s.state === 'running').map((s) => s.name);
        if (running.length) console.log(`${running.join(', ')}…`);
      },
      // Each file a step reads, as it does: a crash in native code ends this process with no error to send, and the
      // app's report then names the file each step was on (HOR-1897).
      onRead: (step, file) => port.postMessage({ type: 'at', step, file }),
    });
    port.postMessage({ type: 'done', audio: audioEncoder()?.name ?? 'wav', steps: timings });
  } catch (error) {
    // The code, file and call as fields of their own (HOR-820): the setup screen says what to do by the code.
    port.postMessage({ type: 'error', ...errorDetail(error) });
  }
}

if (isMainThread) void main();

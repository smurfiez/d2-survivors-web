---
description: Play live browser runs against an isolated local d2-private-server and verify clean recording, replay verdicts, and zero anti-cheat false flags
---

Run the live browser playtest harness from `/Users/smurf/games/d2-survivors-web`:

```sh
node tools/browser/playtest/run-recording.mjs $ARGUMENTS
```

Do not pass `--keep-artifacts` unless you are debugging a failure (it keeps the temp `work/playtest-*` directories); the harness otherwise cleans them up. Useful flags:

- `--scenarios standard,pause-visibility,continue-midrun` — comma-separated scenario list.
- `--headed` — show the browser window (useful for eyeballing stalls).
- `--fresh-profile` — start from a clean browser profile.
- `--play-seconds <n>` — override per-scenario play duration.
- `--keep-artifacts` — keep `work/playtest-*/d2s.db` and screenshots for triage.

The harness launches an isolated local `d2-private-server`, plays the scenarios in a browser, records runs, and prints a final JSON summary line to stdout. Parse that final JSON summary.

## Report

Output a concise table with one row per scenario and these columns:

`scenario`, `runId`, `ticks`, `epochs`, `measuredHz`, `serverPauseMs`, `verifiedStopMs`, `tamperSignals`, `serverFlags`, `rankedEligible`, `softFlagScore`, `verdictOutcome`, `ok`

## All pass

If every scenario has `ok: true`, confirm that runs were recorded properly, adjudicated `pass`, and triggered zero anti-cheat flags.

## Any failure triage

If any scenario has `ok: false`, do not weaken test assertions. Pinpoint the root cause:

1. **Read the summary fields.** Identify which field diverged:
   - `ok: false` with low `ticks` / `measuredHz` → browser/WS stall, recording didn't advance, or server rejected the session.
   - `tamperSignals` non-empty → client-side tamper detector fired (inspect the signal name, timestamp, and which module emitted it).
   - `serverFlags` non-empty → server anti-cheat flagged the run; note the exact flag code.
   - `rankedEligible: false` or `softFlagScore` above threshold → eligibility gating or soft-flag threshold tripped.
   - `verdictOutcome` not `pass` → replay adjudication mismatch (see step 3).
   - `verifiedStopMs` / `serverPauseMs` anomalies → pause/visibility timing invariant fault.
2. **Inspect the saved DB snapshot.** Re-run with `--keep-artifacts` if needed, then:

   ```sh
   bun tools/browser/playtest/db-helper.ts inspect --db work/playtest-*/d2s.db --account <accountId> [--run <runId>]
   ```

   Look at the run row, recorded event/input log, server flags, tamper signals, and verdict table. Confirm the DB's stored `verdictOutcome`, `serverFlags`, and timestamps match the summary.
3. **Re-adjudicate locally.**

   ```sh
   D2S_D2_DIR="/Users/smurf/Library/Application Support/D2 Survivors/d2" bun tools/browser/playtest/db-helper.ts adjudicate --db work/playtest-*/d2s.db --run <runId>
   ```

   Compare the local verdict against the recorded `verdictOutcome` to isolate replay determinism mismatches from server-side flag logic.
4. **Inspect screenshots.** Open `work/playtest-*/*.png` for the failing scenario (error screens, stalled canvas, pause overlay, or hidden-tab state).
5. **Trace to the responsible code.** Identify the exact anti-cheat check, tamper signal, invariant fault, or replay mismatch and name the file/line in `d2-survivors-web`, `d2-private-server`, or `d2-replay` that produced it (use the signal/flag identifier from the DB and grep for its emitter). Report the failing field, the responsible file/line, and the minimal fix without relaxing the assertion.

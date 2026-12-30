import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PACE_MAX_HZ,
  DEFAULT_PACE_MIN_HZ,
  assertCleanRun,
  evaluateCleanRun,
} from "../playtest/assert-run.mjs";

function makeCleanSnapshot(overrides = {}) {
  const run = {
    id: "run-123",
    status: "ended",
    end_reason: "quit",
    ticks: 900,
    act: 2,
    start_save_version: 1,
    end_save_version: 2,
    items_at_end: JSON.stringify({ items: ["sword"], gold: 42 }),
    tamper_signals_json: null,
    server_flags_json: null,
    ranked_eligible: 1,
    force_server_verify: 0,
    invalidated_by: null,
    invalidated_reason: null,
    measured_hz: 25.5,
    verdict_outcome: "pass",
    verdict_accepted_at: "2026-12-30T00:00:00Z",
    ...overrides.run,
  };
  const epochs = overrides.epochs ?? [
    { epoch_idx: 0, tick_start: 0, tick_end: 300, turns_hash_verified: 1 },
    { epoch_idx: 1, tick_start: 300, tick_end: 600, turns_hash_verified: 1 },
    { epoch_idx: 2, tick_start: 600, tick_end: 900, turns_hash_verified: 1 },
  ];
  const acts = overrides.acts ?? [
    { act: 1 },
    { act: 2 },
  ];
  const accountSignals = overrides.accountSignals ?? {
    soft_flag_score: 0,
    shadow_flagged_at: null,
    hc_disconnects_30d: 0,
    confirmed_cheats: 0,
  };
  const adjudication = overrides.adjudication ?? { result: "pass", error: null };
  const auditLog = overrides.auditLog ?? [];
  const consoleErrors = overrides.consoleErrors ?? [];
  const uncaughtErrors = overrides.uncaughtErrors ?? [];
  const snap = {
    run,
    epochs,
    acts,
    accountSignals,
    adjudication,
    auditLog,
    consoleErrors,
    uncaughtErrors,
  };
  if (overrides.account) snap.account = overrides.account;
  return snap;
}

test("default pace constants are 21..33 Hz", () => {
  assert.equal(DEFAULT_PACE_MIN_HZ, 21);
  assert.equal(DEFAULT_PACE_MAX_HZ, 33);
});

test("clean run passes and returns metrics", () => {
  const snap = makeCleanSnapshot();
  assert.equal(assertCleanRun(snap), true);
  const res = evaluateCleanRun(snap);
  assert.equal(res.ok, true);
  assert.deepEqual(res.failures, []);
  assert.equal(res.metrics.scenario, "standard");
  assert.equal(res.metrics.runId, "run-123");
  assert.equal(res.metrics.ticks, 900);
  assert.equal(res.metrics.epochs, 3);
  assert.equal(res.metrics.endReason, "quit");
  assert.equal(res.metrics.measuredHz, 25.5);
  assert.equal(res.metrics.rankedEligible, 1);
  assert.equal(res.metrics.forceServerVerify, 0);
  assert.equal(res.metrics.softFlagScore, 0);
  assert.equal(res.metrics.verdictOutcome, "pass");
});

test("pause/visibility run passes with scenario expectations", () => {
  const snap = makeCleanSnapshot({
    run: {
      server_pause_ms: 420,
      verified_stop_ms: 180,
      parent_run_id: "run-parent",
      seq: 2,
      end_reason: "quit",
    },
    account: { confirmed_cheats: 0 },
  });
  const res = evaluateCleanRun(snap, {
    requireServerPauseMs: true,
    requireVerifiedStopMs: true,
    expectedParentRunId: "run-parent",
    expectedSeq: 2,
  });
  assert.equal(res.ok, true, res.failures.join("\n"));
  assert.equal(res.metrics.serverPauseMs, 420);
  assert.equal(res.metrics.verifiedStopMs, 180);
  assert.equal(assertCleanRun(snap, { requireServerPauseMs: true, requireVerifiedStopMs: true, expectedParentRunId: "run-parent", expectedSeq: 2 }), true);
});

test("fails on tamper_signals_json (hard and soft)", () => {
  for (const sig of [JSON.stringify({ foreignScripts: ["x"] }), JSON.stringify({ patched: true }), "patched"]) {
    const snap = makeCleanSnapshot({ run: { tamper_signals_json: sig } });
    const res = evaluateCleanRun(snap);
    assert.equal(res.ok, false);
    assert.match(res.failures.join("\n"), /tamper_signals_json/);
    assert.ok(res.failures.join("\n").includes(JSON.stringify(sig)));
    assert.throws(() => assertCleanRun(snap), /tamper_signals_json/);
  }
});

test("fails on server_flags_json", () => {
  for (const flag of ["pace_violation", "pause_budget_exceeded", "write_fault"]) {
    const raw = JSON.stringify({ flags: [flag] });
    const snap = makeCleanSnapshot({ run: { server_flags_json: raw } });
    const res = evaluateCleanRun(snap);
    assert.equal(res.ok, false);
    assert.match(res.failures.join("\n"), /server_flags_json/);
    assert.ok(res.failures.join("\n").includes(JSON.stringify(raw)));
    assert.throws(() => assertCleanRun(snap), /server_flags_json/);
  }
});

test("fails on measured_hz out of range", () => {
  for (const hz of [18.5, 35.2]) {
    const snap = makeCleanSnapshot({ run: { measured_hz: hz } });
    const res = evaluateCleanRun(snap);
    assert.equal(res.ok, false);
    assert.match(res.failures.join("\n"), /measured_hz/);
    assert.throws(() => assertCleanRun(snap), /measured_hz/);
  }
});

test("fails on ranked_eligible 0 or force_server_verify 1", () => {
  {
    const snap = makeCleanSnapshot({ run: { ranked_eligible: 0 } });
    const res = evaluateCleanRun(snap);
    assert.equal(res.ok, false);
    assert.match(res.failures.join("\n"), /ranked_eligible/);
  }
  {
    const snap = makeCleanSnapshot({ run: { force_server_verify: 1 } });
    const res = evaluateCleanRun(snap);
    assert.equal(res.ok, false);
    assert.match(res.failures.join("\n"), /force_server_verify/);
  }
});

test("fails on invalidated_by / invalidated_reason", () => {
  const snap = makeCleanSnapshot({ run: { invalidated_by: "admin-1", invalidated_reason: "cheat" } });
  const res = evaluateCleanRun(snap);
  assert.equal(res.ok, false);
  assert.match(res.failures.join("\n"), /invalidated_by/);
  assert.match(res.failures.join("\n"), /invalidated_reason/);
});

test("fails on account signals soft_flag_score / shadow_flagged_at", () => {
  {
    const snap = makeCleanSnapshot({ accountSignals: { soft_flag_score: 1, shadow_flagged_at: null, hc_disconnects_30d: 0, confirmed_cheats: 0 } });
    const res = evaluateCleanRun(snap);
    assert.equal(res.ok, false);
    assert.match(res.failures.join("\n"), /soft_flag_score/);
  }
  {
    const snap = makeCleanSnapshot({ accountSignals: { soft_flag_score: 0, shadow_flagged_at: "2026-12-30T00:00:00Z", hc_disconnects_30d: 0, confirmed_cheats: 0 } });
    const res = evaluateCleanRun(snap);
    assert.equal(res.ok, false);
    assert.match(res.failures.join("\n"), /shadow_flagged_at/);
  }
});

test("fails on verdict_outcome fail or adjudication.result non-pass", () => {
  {
    const snap = makeCleanSnapshot({ run: { verdict_outcome: "fail" } });
    const res = evaluateCleanRun(snap);
    assert.equal(res.ok, false);
    assert.match(res.failures.join("\n"), /verdict_outcome/);
  }
  {
    const snap = makeCleanSnapshot({ adjudication: { result: "fail", error: null } });
    const res = evaluateCleanRun(snap);
    assert.equal(res.ok, false);
    assert.match(res.failures.join("\n"), /adjudication\.result/);
  }
});

test("fails on rollback entry in auditLog targeting run.id", () => {
  const snap = makeCleanSnapshot({
    auditLog: [
      { action: "noop", target_id: "other" },
      { action: "rollback_run", target_id: "run-123" },
    ],
  });
  const res = evaluateCleanRun(snap);
  assert.equal(res.ok, false);
  assert.match(res.failures.join("\n"), /rollback_run/);
  assert.match(res.failures.join("\n"), /auditLog/);
  assert.throws(() => assertCleanRun(snap), /rollback_run/);
});

test("fails on non-contiguous epochs or unverified turns hash", () => {
  {
    const snap = makeCleanSnapshot({
      epochs: [
        { epoch_idx: 0, tick_start: 0, tick_end: 300, turns_hash_verified: 1 },
        { epoch_idx: 1, tick_start: 301, tick_end: 600, turns_hash_verified: 1 },
        { epoch_idx: 2, tick_start: 600, tick_end: 900, turns_hash_verified: 1 },
      ],
    });
    const res = evaluateCleanRun(snap);
    assert.equal(res.ok, false);
    assert.match(res.failures.join("\n"), /tick_start/);
  }
  {
    const snap = makeCleanSnapshot({
      epochs: [
        { epoch_idx: 0, tick_start: 0, tick_end: 300, turns_hash_verified: 1 },
        { epoch_idx: 1, tick_start: 300, tick_end: 600, turns_hash_verified: 0 },
        { epoch_idx: 2, tick_start: 600, tick_end: 900, turns_hash_verified: 1 },
      ],
    });
    const res = evaluateCleanRun(snap);
    assert.equal(res.ok, false);
    assert.match(res.failures.join("\n"), /turns_hash_verified/);
  }
});

test("fails on missing server_pause_ms / verified_stop_ms when required", () => {
  {
    const snap = makeCleanSnapshot();
    const res = evaluateCleanRun(snap, { requireServerPauseMs: true });
    assert.equal(res.ok, false);
    assert.match(res.failures.join("\n"), /server_pause_ms/);
  }
  {
    const snap = makeCleanSnapshot();
    const res = evaluateCleanRun(snap, { requireVerifiedStopMs: true });
    assert.equal(res.ok, false);
    assert.match(res.failures.join("\n"), /verified_stop_ms/);
  }
});

test("fails on uncaught browser exception or console error", () => {
  {
    const snap = makeCleanSnapshot({ uncaughtErrors: ["TypeError: boom"] });
    const res = evaluateCleanRun(snap);
    assert.equal(res.ok, false);
    assert.match(res.failures.join("\n"), /uncaughtErrors/);
  }
  {
    const snap = makeCleanSnapshot({ consoleErrors: ["Failed to load resource"] });
    const res = evaluateCleanRun(snap);
    assert.equal(res.ok, false);
    assert.match(res.failures.join("\n"), /consoleErrors/);
  }
});

test("reports multiple simultaneous violations, not stop-at-first", () => {
  const snap = makeCleanSnapshot({
    run: {
      tamper_signals_json: JSON.stringify({ patched: true }),
      server_flags_json: JSON.stringify({ flags: ["write_fault"] }),
      measured_hz: 18.5,
      ranked_eligible: 0,
      force_server_verify: 1,
      invalidated_by: "admin-1",
      verdict_outcome: "fail",
    },
    adjudication: { result: "fail", error: "mismatch" },
    accountSignals: { soft_flag_score: 1, shadow_flagged_at: "2026-12-30T00:00:00Z", hc_disconnects_30d: 0, confirmed_cheats: 0 },
    auditLog: [{ action: "rollback_run", target_id: "run-123" }],
    consoleErrors: ["console boom"],
    uncaughtErrors: ["uncaught boom"],
  });
  const res = evaluateCleanRun(snap, {
    requireServerPauseMs: true,
    requireVerifiedStopMs: true,
    expectedParentRunId: "parent-x",
    expectedSeq: 4,
  });
  assert.equal(res.ok, false);
  const all = res.failures.join("\n");
  for (const term of [
    "tamper_signals_json",
    "server_flags_json",
    "measured_hz",
    "ranked_eligible",
    "force_server_verify",
    "invalidated_by",
    "verdict_outcome",
    "adjudication.result",
    "adjudication.error",
    "soft_flag_score",
    "shadow_flagged_at",
    "rollback_run",
    "server_pause_ms",
    "verified_stop_ms",
    "parent_run_id",
    "seq",
    "consoleErrors",
    "uncaughtErrors",
  ]) {
    assert.ok(all.includes(term), `expected failure mentioning ${term}:\n${all}`);
  }
  assert.ok(res.failures.length >= 15);
  let thrown;
  try {
    assertCleanRun(snap, { requireServerPauseMs: true });
  } catch (err) {
    thrown = err;
  }
  assert.ok(thrown instanceof Error);
  for (const term of ["tamper_signals_json", "server_flags_json", "measured_hz", "consoleErrors"]) {
    assert.ok(thrown.message.includes(term));
  }
});

test("handles empty epochs without crashing and records failure", () => {
  const snap = makeCleanSnapshot({ epochs: [] });
  const res = evaluateCleanRun(snap);
  assert.equal(res.ok, false);
  const all = res.failures.join("\n");
  assert.match(all, /epochs/);
  assert.throws(() => assertCleanRun(snap), /epochs/);
});

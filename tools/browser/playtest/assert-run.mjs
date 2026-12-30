export const DEFAULT_PACE_MIN_HZ = 21;
export const DEFAULT_PACE_MAX_HZ = 33;

const DEFAULT_EXPECTATIONS = {
  scenario: "standard",
  allowedEndReasons: ["quit", "death", "won"],
  minEpochs: 3,
  minTicks: 600,
  paceMinHz: DEFAULT_PACE_MIN_HZ,
  paceMaxHz: DEFAULT_PACE_MAX_HZ,
  requireServerPauseMs: false,
  requireVerifiedStopMs: false,
  expectedParentRunId: undefined,
  expectedSeq: undefined,
  requireVerdictPass: true,
  requireLineageVerified: undefined,
  allowZeroTicks: false,
};

const TAMPER_ACTION_RE = /rollback|invalidate|ban|strike/i;
const DISALLOWED_FAULT_CODES = [
  "forged_gold_delta",
  "forged_essence_delta",
  "item_claim",
  "offer_seed_mismatch",
];

function isPresent(value) {
  return value != null && value !== "";
}

function serializedText(value) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function isJsonObjectString(value) {
  if (typeof value !== "string") return false;
  try {
    const parsed = JSON.parse(value);
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed);
  } catch {
    return false;
  }
}

export function evaluateCleanRun(snapshot, expectations = {}) {
  const exp = { ...DEFAULT_EXPECTATIONS, ...expectations };
  if (exp.requireLineageVerified == null) {
    exp.requireLineageVerified = exp.requireVerdictPass === true && Number(exp.minTicks) > 0;
  }
  if (exp.allowZeroTicks == null) exp.allowZeroTicks = false;
  const failures = [];

  const snap = snapshot && typeof snapshot === "object" ? snapshot : {};
  const run = snap.run;
  const epochs = snap.epochs;
  const acts = snap.acts;
  const accountSignals = snap.accountSignals;
  const account = snap.account;
  const adjudication = snap.adjudication;
  const auditLog = snap.auditLog;
  const consoleErrors = snap.consoleErrors;
  const uncaughtErrors = snap.uncaughtErrors;

  // 1. Run exists and ended with an allowed reason.
  if (!run || typeof run !== "object") {
    failures.push("run: missing snapshot.run object");
  } else {
    if (run.status !== "ended") {
      failures.push(`run.status: expected "ended", got ${JSON.stringify(run.status)}`);
    }
    if (!Array.isArray(exp.allowedEndReasons) || !exp.allowedEndReasons.includes(run.end_reason)) {
      failures.push(
        `run.end_reason: expected one of ${JSON.stringify(exp.allowedEndReasons)}, got ${JSON.stringify(run.end_reason)}`,
      );
    }
  }

  // 2. Ticks and epochs.
  const ticks = Number(run?.ticks ?? 0);
  if (exp.allowZeroTicks) {
    if (!Number.isFinite(ticks) || ticks < 0) {
      failures.push(`run.ticks: expected finite number >= 0 (allowZeroTicks), got ${JSON.stringify(run?.ticks)}`);
    }
  } else if (!Number.isFinite(ticks) || ticks < exp.minTicks) {
    failures.push(`run.ticks: expected >= ${exp.minTicks}, got ${JSON.stringify(run?.ticks)}`);
  }
  if (!Array.isArray(epochs)) {
    failures.push("epochs: expected array");
  } else {
    if (epochs.length < exp.minEpochs) {
      failures.push(`epochs.length: expected >= ${exp.minEpochs}, got ${epochs.length}`);
    }
    for (let i = 0; i < epochs.length; i += 1) {
      const e = epochs[i];
      if (!e || typeof e !== "object") {
        failures.push(`epochs[${i}]: expected object, got ${JSON.stringify(e)}`);
        continue;
      }
      if (Number(e.epoch_idx) !== i) {
        failures.push(`epochs[${i}].epoch_idx: expected ${i}, got ${JSON.stringify(e.epoch_idx)}`);
      }
      const expectedStart = i === 0 ? 0 : Number(epochs[i - 1]?.tick_end);
      const start = Number(e.tick_start);
      const end = Number(e.tick_end);
      if (!Number.isFinite(start) || start !== expectedStart) {
        failures.push(
          `epochs[${i}].tick_start: expected ${expectedStart} (contiguous with previous epoch), got ${JSON.stringify(e.tick_start)}`,
        );
      }
      if (!Number.isFinite(end) || !Number.isFinite(start) || end < start) {
        failures.push(
          `epochs[${i}].tick_end: expected >= tick_start (${JSON.stringify(e.tick_start)}), got ${JSON.stringify(e.tick_end)}`,
        );
      }
      if (Number(e.turns_hash_verified) !== 1) {
        failures.push(
          `epochs[${i}].turns_hash_verified: expected 1, got ${JSON.stringify(e.turns_hash_verified)}`,
        );
      }
    }
    if (epochs.length > 0) {
      const last = epochs[epochs.length - 1];
      if (Number(last?.tick_end) !== ticks) {
        failures.push(
          `epochs[${epochs.length - 1}].tick_end: expected run.ticks (${ticks}), got ${JSON.stringify(last?.tick_end)}`,
        );
      }
    } else if (!exp.allowZeroTicks) {
      failures.push("epochs: empty; cannot verify final tick_end against run.ticks");
    }
  }

  // 3. Acts.
  if (!Array.isArray(acts) || acts.length < 1) {
    failures.push("acts: expected non-empty array");
  } else {
    for (let i = 0; i < acts.length; i += 1) {
      if (Number(acts[i]?.act) !== i + 1) {
        failures.push(
          `acts[${i}].act: expected ${i + 1}, got ${JSON.stringify(acts[i]?.act)}`,
        );
      }
    }
    if (acts.length < Number(run?.act ?? 1)) {
      failures.push(
        `acts.length: expected >= run.act (${Number(run?.act ?? 1)}), got ${acts.length}`,
      );
    }
  }

  // 4. Save and item capture.
  const endSave = Number(run?.end_save_version);
  const startSave = Number(run?.start_save_version ?? 0);
  if (!Number.isFinite(endSave) || !Number.isFinite(startSave) || endSave < startSave) {
    failures.push(
      `run.end_save_version: expected >= run.start_save_version (${startSave}), got ${JSON.stringify(run?.end_save_version)}`,
    );
  }
  if (typeof run?.items_at_end !== "string" || run.items_at_end.length < 2) {
    failures.push(
      `run.items_at_end: expected JSON string of length >= 2, got ${JSON.stringify(run?.items_at_end)}`,
    );
  } else if (!isJsonObjectString(run.items_at_end)) {
    failures.push(
      `run.items_at_end: expected valid JSON object, got ${JSON.stringify(run.items_at_end)}`,
    );
  }

  // 5. Zero tamper signals.
  if (isPresent(run?.tamper_signals_json)) {
    failures.push(
      `run.tamper_signals_json: expected null/empty (zero tamper signals), got ${JSON.stringify(run.tamper_signals_json)}`,
    );
  }

  // 6. Zero server flags and disallowed adjudication fault codes.
  if (isPresent(run?.server_flags_json)) {
    failures.push(
      `run.server_flags_json: expected null/empty (zero server flags), got ${JSON.stringify(run.server_flags_json)}`,
    );
  }
  const serverFlagsText = serializedText(run?.server_flags_json);
  const adjudicationDetailsText = serializedText(adjudication?.details_json);
  for (const code of DISALLOWED_FAULT_CODES) {
    if (adjudicationDetailsText.includes(code)) {
      failures.push(
        `adjudication.details_json: disallowed fault code ${JSON.stringify(code)} in ${JSON.stringify(adjudication?.details_json)}`,
      );
    }
    if (serverFlagsText.includes(code)) {
      failures.push(
        `run.server_flags_json: disallowed fault code ${JSON.stringify(code)} in ${JSON.stringify(run?.server_flags_json)}`,
      );
    }
  }

  // 7. Eligibility.
  if (Number(run?.ranked_eligible) !== 1) {
    failures.push(
      `run.ranked_eligible: expected 1, got ${JSON.stringify(run?.ranked_eligible)}`,
    );
  }
  if (Number(run?.force_server_verify ?? 0) !== 0) {
    failures.push(
      `run.force_server_verify: expected 0, got ${JSON.stringify(run?.force_server_verify)}`,
    );
  }
  if (run?.invalidated_by != null) {
    failures.push(
      `run.invalidated_by: expected null, got ${JSON.stringify(run.invalidated_by)}`,
    );
  }
  if (run?.invalidated_reason != null) {
    failures.push(
      `run.invalidated_reason: expected null, got ${JSON.stringify(run.invalidated_reason)}`,
    );
  }
  if (exp.requireLineageVerified && Number(run?.lineage_verified) !== 1) {
    failures.push(
      `run.lineage_verified: expected 1, got ${JSON.stringify(run?.lineage_verified)}`,
    );
  }

  // 8. Measured pace.
  if (!exp.allowZeroTicks) {
    const measuredHz = Number(run?.measured_hz);
    if (!Number.isFinite(measuredHz)) {
      failures.push(
        `run.measured_hz: expected finite number, got ${JSON.stringify(run?.measured_hz)}`,
      );
    } else if (measuredHz < exp.paceMinHz || measuredHz > exp.paceMaxHz) {
      failures.push(
        `run.measured_hz: expected within [${exp.paceMinHz}, ${exp.paceMaxHz}] Hz, got ${JSON.stringify(run?.measured_hz)}`,
      );
    }
  }

  // 9. Account signals.
  if (accountSignals && typeof accountSignals === "object") {
    const softFlagScore = Number(accountSignals.soft_flag_score ?? 0);
    if (softFlagScore !== 0) {
      failures.push(
        `accountSignals.soft_flag_score: expected 0, got ${JSON.stringify(accountSignals.soft_flag_score)}`,
      );
    }
    if (accountSignals.shadow_flagged_at != null) {
      failures.push(
        `accountSignals.shadow_flagged_at: expected null, got ${JSON.stringify(accountSignals.shadow_flagged_at)}`,
      );
    }
    const hcDisconnects = Number(accountSignals.hc_disconnects_30d ?? 0);
    if (hcDisconnects !== 0) {
      failures.push(
        `accountSignals.hc_disconnects_30d: expected 0, got ${JSON.stringify(accountSignals.hc_disconnects_30d)}`,
      );
    }
    const confirmedCheats = Number(
      accountSignals.confirmed_cheats ?? account?.confirmed_cheats ?? 0,
    );
    if (confirmedCheats !== 0) {
      failures.push(
        `accountSignals.confirmed_cheats: expected 0, got ${JSON.stringify(confirmedCheats)}`,
      );
    }
  }

  // 9b. Account standing and confirmed cheats.
  if (account?.standing !== "ok") {
    failures.push(
      `account.standing: expected "ok", got ${JSON.stringify(account?.standing)}`,
    );
  }
  const accountConfirmedCheats = Number(account?.confirmed_cheats ?? 0);
  if (!Number.isFinite(accountConfirmedCheats) || accountConfirmedCheats !== 0) {
    failures.push(
      `account.confirmed_cheats: expected 0, got ${JSON.stringify(account?.confirmed_cheats)}`,
    );
  }

  // 10. Replay verdict and audit log.
  if (exp.requireVerdictPass) {
    if (adjudication?.error != null) {
      failures.push(
        `adjudication.error: expected null, got ${JSON.stringify(adjudication.error)}`,
      );
    }
    const adjudicationResult = adjudication?.result ?? adjudication?.outcome;
    if (adjudicationResult !== "pass") {
      failures.push(
        `adjudication.result: expected "pass", got ${JSON.stringify(adjudicationResult)}`,
      );
    }
    if (run?.verdict_outcome !== "pass") {
      failures.push(
        `run.verdict_outcome: expected "pass", got ${JSON.stringify(run?.verdict_outcome)}`,
      );
    }
    if (run?.verdict_accepted_at == null) {
      failures.push(
        `run.verdict_accepted_at: expected non-null, got ${JSON.stringify(run?.verdict_accepted_at)}`,
      );
    }
  }
  if (Array.isArray(auditLog)) {
    for (let i = 0; i < auditLog.length; i += 1) {
      const row = auditLog[i];
      if (!row || typeof row !== "object") continue;
      const action = String(row.action ?? "");
      if (!TAMPER_ACTION_RE.test(action)) continue;
      const targetsRun = run?.id != null && row.target_id === run.id;
      const untargetedWithNoRun = run?.id == null && row.target_id == null;
      if (targetsRun || untargetedWithNoRun) {
        failures.push(
          `auditLog[${i}]: disallowed action ${JSON.stringify(action)} targeting run.id ${JSON.stringify(run?.id)}`,
        );
      }
    }
  }

  // 11. Scenario checks.
  if (exp.requireServerPauseMs && !(Number(run?.server_pause_ms ?? 0) > 0)) {
    failures.push(
      `run.server_pause_ms: expected > 0, got ${JSON.stringify(run?.server_pause_ms)}`,
    );
  }
  if (exp.requireVerifiedStopMs && !(Number(run?.verified_stop_ms ?? 0) > 0)) {
    failures.push(
      `run.verified_stop_ms: expected > 0, got ${JSON.stringify(run?.verified_stop_ms)}`,
    );
  }
  if (exp.expectedParentRunId !== undefined && run?.parent_run_id !== exp.expectedParentRunId) {
    failures.push(
      `run.parent_run_id: expected ${JSON.stringify(exp.expectedParentRunId)}, got ${JSON.stringify(run?.parent_run_id)}`,
    );
  }
  if (exp.expectedSeq !== undefined && Number(run?.seq) !== exp.expectedSeq) {
    failures.push(
      `run.seq: expected ${exp.expectedSeq}, got ${JSON.stringify(run?.seq)}`,
    );
  }

  // 12. Browser cleanliness.
  const uncaught = Array.isArray(uncaughtErrors) ? uncaughtErrors : uncaughtErrors == null ? [] : [uncaughtErrors];
  if (uncaught.length !== 0) {
    failures.push(
      `uncaughtErrors: expected none, got ${uncaught.length}: ${JSON.stringify(uncaught)}`,
    );
  }
  const consoleErr = Array.isArray(consoleErrors) ? consoleErrors : consoleErrors == null ? [] : [consoleErrors];
  if (consoleErr.length !== 0) {
    failures.push(
      `consoleErrors: expected none, got ${consoleErr.length}: ${JSON.stringify(consoleErr)}`,
    );
  }

  const metrics = {
    scenario: exp.scenario,
    runId: run?.id ?? null,
    ticks: Number(run?.ticks ?? 0),
    epochs: Array.isArray(epochs) ? epochs.length : 0,
    endReason: run?.end_reason ?? null,
    measuredHz: run?.measured_hz ?? null,
    serverPauseMs: run?.server_pause_ms ?? null,
    verifiedStopMs: run?.verified_stop_ms ?? null,
    tamperSignals: run?.tamper_signals_json ?? null,
    serverFlags: run?.server_flags_json ?? null,
    rankedEligible: run?.ranked_eligible ?? null,
    forceServerVerify: run?.force_server_verify ?? null,
    lineageVerified: run?.lineage_verified ?? null,
    accountStanding: account?.standing ?? null,
    confirmedCheats: account?.confirmed_cheats ?? null,
    softFlagScore: accountSignals?.soft_flag_score ?? null,
    verdictOutcome: run?.verdict_outcome ?? null,
  };

  return { ok: failures.length === 0, failures, metrics };
}

export function assertCleanRun(snapshot, expectations = {}) {
  const { ok, failures } = evaluateCleanRun(snapshot, expectations);
  if (!ok) {
    throw new Error(`Clean run assertion failed (${failures.length} failure(s)):\n${failures.join("\n")}`);
  }
  return true;
}

// Legacy character claim page client for the d2s web build.
//
// Wires the /claim/ page (sign-in buttons, account panel, pending challenge,
// legacy lookup/claim flow, resync) against the private server's legacy claim
// API. All network calls go through `fetch` and can be injected for tests.

import { createIdbBackend } from "./idb.js";
import { createMirror } from "./storage.js";
import {
  parseSignInHash,
  exchangeCode,
  createVerifier,
  challenge,
  storePendingSignIn,
  takePendingSignIn,
  clearPendingSignIn,
  sessionToken,
} from "./online.js";

export const PENDING_CHALLENGE_KEY = "d2s:legacy-claim-challenge";

const SESSION_KEY = "session";
const LANG_KEY = "d2s:lang";
const LOOKUP_MODES = new Set(["auto", "softcore", "hardcore"]);
const SIGN_IN_PROVIDERS = new Set(["google", "discord", "passkey"]);

function normalizeBase(base) {
  return String(base ?? "").replace(/\/+$/, "");
}

function resolveApiBase(base) {
  if (typeof base === "string") return normalizeBase(base);
  try {
    return normalizeBase(globalThis.__d2ApiBase ?? "");
  } catch {
    return "";
  }
}

function resolveHeaderValue(injected, globalKeys) {
  if (typeof injected === "string" && injected.trim()) return injected.trim();
  if (typeof injected === "function") {
    try {
      const value = injected();
      if (typeof value === "string" && value.trim()) return value.trim();
    } catch {
      // Fall through to globals.
    }
  }
  try {
    for (const key of globalKeys) {
      const value = globalThis[key];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
  } catch {
    // No globals available.
  }
  return null;
}

function resolveBuild(injected) {
  return resolveHeaderValue(injected, ["__d2Build"]);
}

function resolveKit(injected) {
  return resolveHeaderValue(injected, ["__d2LockId", "__d2KitId"]);
}

function resolveStorage(storage) {
  if (storage !== undefined) return storage;
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

function expiresAtMs(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const numeric = Number(trimmed);
      return Number.isFinite(numeric) ? numeric : null;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function savePendingChallenge(challengeData, storage) {
  const store = resolveStorage(storage);
  if (!store || !challengeData || typeof challengeData !== "object") return false;
  const payload = {
    challengeId: challengeData.challengeId,
    nonce: challengeData.nonce,
    expiresAt: challengeData.expiresAt,
    legacyPlayerId: challengeData.legacyPlayerId,
    originalName: challengeData.originalName,
    searchMode: challengeData.searchMode,
  };
  try {
    store.setItem(PENDING_CHALLENGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadPendingChallenge(storage, now = Date.now()) {
  const store = resolveStorage(storage);
  if (!store) return null;
  let raw;
  try {
    raw = store.getItem(PENDING_CHALLENGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    try {
      store.removeItem(PENDING_CHALLENGE_KEY);
    } catch {}
    return null;
  }
  if (!parsed || typeof parsed !== "object") {
    try {
      store.removeItem(PENDING_CHALLENGE_KEY);
    } catch {}
    return null;
  }
  const expires = expiresAtMs(parsed.expiresAt);
  if (expires !== null && expires <= now) {
    try {
      store.removeItem(PENDING_CHALLENGE_KEY);
    } catch {}
    return null;
  }
  return parsed;
}

export function clearPendingChallenge(storage) {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.removeItem(PENDING_CHALLENGE_KEY);
  } catch {}
}

const ERROR_MESSAGES = {
  nonce_not_matched: {
    en: "We couldn't find that code on your d2survivors.lol profile yet. Make sure you renamed your legacy d2survivors.lol profile to the exact code, wait a moment for the leaderboard to update, and try again.",
    ko: "d2survivors.lol 프로필에서 해당 코드를 아직 찾지 못했습니다. 예전 d2survivors.lol 프로필 이름을 코드와 정확히 똑같이 바꿨는지 확인한 뒤, 순위표에 반영될 때까지 잠시 기다렸다가 다시 시도하세요.",
  },
  nonce_expired: {
    en: "That challenge expired. Start a new claim to get a fresh code.",
    ko: "챌린지가 만료되었습니다. 새 클레임을 시작해 새 코드를 받으세요.",
  },
  already_claimed: {
    en: "That character has already been claimed.",
    ko: "이미 클레임된 캐릭터입니다.",
  },
  challenge_used: {
    en: "That challenge was already used. Start a new claim.",
    ko: "이미 사용된 챌린지입니다. 새 클레임을 시작하세요.",
  },
  rate_limited: {
    en: "Too many attempts. Wait a moment and try again.",
    ko: "시도 횟수가 너무 많습니다. 잠시 후 다시 시도하세요.",
  },
  upstream_unavailable: {
    en: "The game server is unreachable right now. Try again in a moment.",
    ko: "게임 서버에 연결할 수 없습니다. 잠시 후 다시 시도하세요.",
  },
  bad_request: {
    en: "That request wasn't valid. Check the details and try again.",
    ko: "요청이 올바르지 않습니다. 입력값을 확인한 뒤 다시 시도하세요.",
  },
  not_found: {
    en: "No claim was found for this account.",
    ko: "이 계정의 클레임 정보를 찾을 수 없습니다.",
  },
  unauthorized: {
    en: "Your session expired. Sign in again to continue.",
    ko: "세션이 만료되었습니다. 다시 로그인하세요.",
  },
  network_error: {
    en: "Network error. Check your connection and try again.",
    ko: "네트워크 오류가 발생했습니다. 연결을 확인한 뒤 다시 시도하세요.",
  },
};

export function formatClaimError(code, extra) {
  const lang =
    typeof extra === "string"
      ? extra
      : extra && typeof extra === "object" && typeof extra.lang === "string"
        ? extra.lang
        : "en";
  const key = typeof code === "string" ? code.trim() : "";
  const entry = key ? ERROR_MESSAGES[key] : null;
  if (entry) return lang === "ko" ? entry.ko : entry.en;
  if (lang === "ko") {
    return key
      ? `문제가 발생했습니다 (${key}). 다시 시도하세요.`
      : "문제가 발생했습니다. 다시 시도하세요.";
  }
  return key
    ? `Something went wrong (${key}). Try again.`
    : "Something went wrong. Try again.";
}

export function normalizeLookupRows(body) {
  if (body === null || body === undefined) return [];
  if (Array.isArray(body)) return body.filter((row) => row && typeof row === "object");
  if (typeof body !== "object") return [];
  if (Array.isArray(body.rows)) {
    return body.rows.filter((row) => row && typeof row === "object");
  }
  if (body.rows && typeof body.rows === "object") return [body.rows];
  if (
    "player" in body ||
    "legacyPlayerId" in body ||
    "alreadyClaimed" in body ||
    "originalName" in body
  ) {
    return [body];
  }
  return [];
}

function claimError(code, { status = 0, body = null } = {}) {
  const error = new Error(code);
  error.name = "ClaimError";
  error.code = code;
  error.status = status;
  error.body = body;
  return error;
}

function errorCodeFrom(res, fallback) {
  const body = res?.body;
  if (body && typeof body === "object") {
    if (typeof body.error === "string" && body.error) return body.error;
    if (body.error && typeof body.error === "object" && typeof body.error.code === "string" && body.error.code) {
      return body.error.code;
    }
    if (typeof body.code === "string" && body.code) return body.code;
  }
  if (res?.networkError) return "network_error";
  if (res?.status === 401) return "unauthorized";
  return fallback;
}

function resultShape(body) {
  const source = body && typeof body === "object" ? body : {};
  return {
    ok: source.ok !== false,
    claim: source.claim ?? null,
    status: source.status ?? null,
    count: source.count ?? 0,
    fetched: source.fetched ?? 0,
    partial: Boolean(source.partial),
  };
}

export function createClaimClient(options = {}) {
  const fetchImpl = (...args) =>
    options.fetch ? options.fetch(...args) : globalThis.fetch(...args);
  const getToken =
    typeof options.getToken === "function" ? options.getToken : () => null;
  const setToken =
    typeof options.setToken === "function" ? options.setToken : () => {};
  const clearToken =
    typeof options.clearToken === "function" ? options.clearToken : () => {};

  async function request(method, path, { body, auth = true, query } = {}) {
    const base = resolveApiBase(options.base);
    const url = `${base}${path}${query ? `?${query}` : ""}`;
    const headers = {};
    const build = resolveBuild(options.build);
    const kit = resolveKit(options.kit);
    if (build) headers["x-d2s-build"] = build;
    if (kit) headers["x-d2s-kit"] = kit;
    const token = auth ? getToken() : null;
    if (token) headers.authorization = `Bearer ${token}`;
    const payload =
      body === undefined || body === null ? undefined : JSON.stringify(body);
    if (payload !== undefined) headers["content-type"] = "application/json";

    let response;
    try {
      response = await fetchImpl(url, {
        method,
        headers,
        ...(payload !== undefined ? { body: payload } : {}),
      });
    } catch {
      return { ok: false, status: 0, body: null, networkError: true };
    }

    let text = "";
    try {
      text = typeof response.text === "function" ? await response.text() : "";
    } catch {
      text = "";
    }
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    const status = typeof response.status === "number" ? response.status : 0;
    const ok =
      typeof response.ok === "boolean"
        ? response.ok
        : status >= 200 && status < 300;
    return { ok, status, body: parsed };
  }

  async function me() {
    const res = await request("GET", "/v1/me", { auth: true });
    if (res.status === 401) {
      await clearToken();
      return { ok: false, status: 401, error: "unauthorized" };
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: errorCodeFrom(res, "me_failed"),
      };
    }
    const body = res.body && typeof res.body === "object" ? res.body : {};
    const account = body.account ?? body ?? null;
    return { ok: true, status: res.status, account };
  }

  async function signOut() {
    try {
      await request("POST", "/v1/auth/sign-out", { auth: true, body: {} });
    } catch {
      // Best-effort: always clear the local session.
    }
    await clearToken();
    return { ok: true };
  }

  async function status() {
    const res = await request("GET", "/v1/legacy/claim/status", { auth: true });
    if (res.status === 401) {
      await clearToken();
      throw claimError("unauthorized", { status: 401, body: res.body });
    }
    if (res.status === 404) return { claimed: false };
    if (!res.ok) {
      throw claimError(errorCodeFrom(res, "status_failed"), {
        status: res.status,
        body: res.body,
      });
    }
    const body = res.body && typeof res.body === "object" ? res.body : {};
    return {
      claimed: true,
      claim: body.claim ?? null,
      snapshots: Array.isArray(body.snapshots) ? body.snapshots : [],
    };
  }

  async function lookup({ name, mode } = {}) {
    const safeMode = LOOKUP_MODES.has(mode) ? mode : "auto";
    const query = `name=${encodeURIComponent(String(name ?? ""))}&mode=${encodeURIComponent(safeMode)}`;
    const res = await request("GET", "/v1/legacy/lookup", {
      auth: true,
      query,
    });
    if (!res.ok) {
      throw claimError(errorCodeFrom(res, "lookup_failed"), {
        status: res.status,
        body: res.body,
      });
    }
    return { rows: normalizeLookupRows(res.body) };
  }

  async function start({ legacyPlayerId, originalName, searchMode } = {}) {
    const res = await request("POST", "/v1/legacy/claim/start", {
      auth: true,
      body: { legacyPlayerId, originalName, searchMode },
    });
    if (!res.ok) {
      throw claimError(errorCodeFrom(res, "claim_start_failed"), {
        status: res.status,
        body: res.body,
      });
    }
    const body = res.body && typeof res.body === "object" ? res.body : {};
    return {
      challengeId: body.challengeId,
      nonce: body.nonce,
      expiresAt: body.expiresAt,
      legacyPlayerId: body.legacyPlayerId ?? legacyPlayerId,
      originalName: body.originalName ?? originalName,
      searchMode: body.searchMode ?? searchMode,
    };
  }

  async function verify({ challengeId } = {}) {
    const res = await request("POST", "/v1/legacy/claim/verify", {
      auth: true,
      body: { challengeId },
    });
    if (!res.ok) {
      throw claimError(errorCodeFrom(res, "claim_verify_failed"), {
        status: res.status,
        body: res.body,
      });
    }
    return resultShape(res.body);
  }

  async function resync({ claimId } = {}) {
    const body = {};
    if (claimId !== undefined && claimId !== null && claimId !== "") {
      body.claimId = claimId;
    }
    const res = await request("POST", "/v1/legacy/claim/resync", {
      auth: true,
      body,
    });
    if (!res.ok) {
      throw claimError(errorCodeFrom(res, "claim_resync_failed"), {
        status: res.status,
        body: res.body,
      });
    }
    return resultShape(res.body);
  }

  return { me, signOut, status, lookup, start, verify, resync };
}

export async function handleOAuthReturn({
  hash,
  location,
  history,
  storage,
  mirror,
  fetch,
  base,
  build,
  kit,
} = {}) {
  const loc = location ?? (typeof globalThis.location !== "undefined" ? globalThis.location : {});
  const hist = history ?? (typeof globalThis.history !== "undefined" ? globalThis.history : null);
  const rawHash = hash !== undefined ? hash : (loc?.hash ?? "");
  const result = parseSignInHash(rawHash);
  if (!result) return { status: "none" };

  try {
    hist?.replaceState?.(null, "", loc?.pathname ?? "/claim/");
  } catch {
    // Best-effort: history replacement may be blocked in opaque origins.
  }

  if ("error" in result) {
    clearPendingSignIn(storage);
    return { status: "error", error: result.error };
  }

  const pending = takePendingSignIn(storage);
  if (!pending) return { status: "error", error: "signin_expired" };

  const server = normalizeBase(pending.base || base || resolveApiBase());
  try {
    const { token } = await exchangeCode({
      fetch,
      base: server,
      code: result.code,
      verifier: pending.verifier,
      build,
      kit,
    });
    if (!mirror) return { status: "error", error: "no_storage" };
    mirror.set(SESSION_KEY, token, true);
    await mirror.flush();
    return { status: "signed_in" };
  } catch (err) {
    return { status: "error", error: err?.message ?? "handoff_failed" };
  }
}

export async function startOAuthSignIn({ provider, base, location, storage } = {}) {
  if (!SIGN_IN_PROVIDERS.has(provider)) {
    throw new Error("unsupported_provider");
  }
  const server = resolveApiBase(base);
  const loc = location ?? (typeof globalThis.location !== "undefined" ? globalThis.location : null);
  const verifier = createVerifier();
  const app = await challenge(verifier);
  storePendingSignIn({ verifier, base: server }, storage);
  const page = `${loc?.origin ?? ""}/claim/`;
  const url = `${server}/auth/${provider}/start?to=${encodeURIComponent(page)}&app=${encodeURIComponent(app)}`;
  if (typeof loc?.assign === "function") loc.assign(url);
  else if (loc) loc.href = url;
  return url;
}

function pickText(lang, en, ko) {
  return lang === "ko" ? ko : en;
}

function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function formatClearTime(value) {
  if (value === null || value === undefined || value === "") return "—";
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return String(value);
  const totalSeconds = Math.floor(num >= 10000 ? num / 1000 : num);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function snapshotCells(snap) {
  const s = snap && typeof snap === "object" ? (snap.snapshot ?? snap) : {};
  const mode = s.mode ?? s.gameMode ?? "—";
  const cls = s.hero_class ?? s.heroClass ?? s.class ?? s.className ?? "—";
  const tier = s.tier != null ? String(s.tier) : "—";
  const time = formatClearTime(s.clear_time ?? s.clearTime);
  const lvl = s.hero_level ?? s.heroLevel ?? s.level;
  const hero =
    lvl !== null && lvl !== undefined && lvl !== ""
      ? `Lv ${lvl}`
      : String(s.name ?? "—");
  return [String(mode), String(cls), tier, time, hero];
}

export function initClaimPage(deps = {}) {
  const doc = deps.document ?? (typeof document !== "undefined" ? document : null);
  if (!doc) return null;

  const win =
    deps.window ??
    (typeof window !== "undefined" ? window : globalThis);
  const loc =
    deps.location ??
    (typeof globalThis.location !== "undefined" ? globalThis.location : {});
  const hist =
    deps.history ??
    (typeof globalThis.history !== "undefined" ? globalThis.history : null);
  const storage =
    deps.storage ??
    deps.sessionStorage ??
    resolveStorage(undefined);
  const nav =
    deps.navigator ??
    (typeof globalThis.navigator !== "undefined" ? globalThis.navigator : null);
  const now = typeof deps.now === "function" ? deps.now : () => Date.now();
  const timers =
    deps.timers ?? {
      setInterval: (...args) => globalThis.setInterval(...args),
      clearInterval: (...args) => globalThis.clearInterval(...args),
    };
  const clipboard =
    deps.clipboard ??
    (typeof globalThis.navigator !== "undefined" ? globalThis.navigator?.clipboard : null);
  const apiBase = deps.base ?? win?.__d2ApiBase ?? "";
  const build = deps.build ?? win?.__d2Build;
  const kit = deps.kit ?? win?.__d2LockId;

  const byId = (id) => (typeof doc.getElementById === "function" ? doc.getElementById(id) : null);
  const show = (el, visible) => {
    if (el) el.hidden = !visible;
  };

  let mirror = deps.mirror ?? null;
  let client = null;
  if (deps.client) {
    client = deps.client;
  }
  if (!mirror && !deps.client) {
    try {
      mirror = createMirror(createIdbBackend("d2s-web"));
    } catch {
      mirror = null;
    }
  }
  if (!client && mirror) {
    client = createClaimClient({
      fetch: deps.fetch,
      base: apiBase,
      build,
      kit,
      getToken: () => sessionToken(mirror),
      setToken: (token) => mirror.set(SESSION_KEY, token, true),
      clearToken: async () => {
        mirror.set(SESSION_KEY, "", true);
        await mirror.flush();
      },
    });
  }

  let lang = "en";
  let account = null;
  let currentStatus = null;
  let activeChallenge = null;
  let countdownTimer = null;
  let busy = false;
  let statusState = null;
  let bannerState = null;
  let lastLookupRows = [];

  function currentLang() {
    return lang;
  }

  function t(en, ko) {
    return pickText(lang, en, ko);
  }

  function setText(id, text) {
    const el = byId(id);
    if (el) el.textContent = text;
  }

  function renderStatusState() {
    const el = byId("claim-step-status");
    if (!el) return;
    if (!statusState) {
      el.textContent = "";
    } else if (statusState.type === "error") {
      el.textContent = formatClaimError(statusState.code, { lang });
    } else {
      el.textContent = pickText(lang, statusState.en, statusState.ko);
    }
  }

  function setStatusError(code) {
    statusState = { type: "error", code };
    renderStatusState();
  }

  function setStatusText(en, ko) {
    statusState = { type: "text", en, ko };
    renderStatusState();
  }

  function renderBannerState() {
    const el = byId("claim-banner");
    if (!el) return;
    if (!bannerState) {
      el.textContent = "";
      el.hidden = true;
      if (el.dataset) delete el.dataset.kind;
      el.removeAttribute?.("data-kind");
      return;
    }
    el.hidden = false;
    const kind = bannerState.type === "error" ? "error" : "ok";
    if (el.dataset) el.dataset.kind = kind;
    else el.setAttribute?.("data-kind", kind);
    if (bannerState.type === "error") {
      el.textContent = formatClaimError(bannerState.code, { lang });
    } else {
      el.textContent = pickText(lang, bannerState.en, bannerState.ko);
    }
  }

  function setBannerError(code) {
    bannerState = { type: "error", code };
    renderBannerState();
  }

  function setBannerText(en, ko) {
    bannerState = { type: "text", en, ko };
    renderBannerState();
  }

  function clearBanner() {
    bannerState = null;
    renderBannerState();
  }

  function renderLookupRows(rows, message) {
    lastLookupRows = Array.isArray(rows) ? rows : [];
    const container = byId("claim-lookup-results");
    if (!container) return;
    if (typeof container.replaceChildren === "function") container.replaceChildren();
    else container.textContent = "";
    if (!lastLookupRows.length) {
      const empty = doc.createElement?.("p");
      if (empty) {
        empty.textContent =
          message ??
          t(
            "No legacy characters found for that name.",
            "해당 이름으로 등록된 레거시 캐릭터가 없습니다.",
          );
        container.appendChild?.(empty);
      }
      return;
    }
    for (const row of lastLookupRows) {
      const card = doc.createElement?.("div");
      if (!card) break;
      card.className = "claim-result";

      const info = doc.createElement?.("div");
      const title = doc.createElement?.("strong");
      const meta = doc.createElement?.("span");
      const playerId = row.player ?? row.legacyPlayerId ?? row.id;
      const cls = row.class ?? row.className ?? row.mode ?? "?";
      const nameText = String(row.name ?? row.originalName ?? "?");
      const metaText = [String(cls), row.mode ?? "", `#${playerId ?? "?"}`]
        .filter(Boolean)
        .join(" · ");

      if (title) title.textContent = nameText;
      if (meta) meta.textContent = ` ${metaText}`;
      if (info) {
        if (title) info.appendChild?.(title);
        if (meta) info.appendChild?.(meta);
        card.appendChild?.(info);
      } else {
        if (title) card.appendChild?.(title);
        if (meta) card.appendChild?.(meta);
      }

      const button = doc.createElement?.("button");
      if (button) {
        button.type = "button";
        button.className = "btn";
        if (row.alreadyClaimed) {
          button.disabled = true;
          button.textContent = t("Already claimed", "이미 클레임됨");
        } else {
          button.textContent = t("Start claim", "클레임 시작");
          button.addEventListener?.("click", () => {
            void beginClaim(row);
          });
        }
        card.appendChild?.(button);
      }
      container.appendChild?.(card);
    }
  }

  function stopCountdown() {
    if (countdownTimer !== null) {
      try {
        timers.clearInterval(countdownTimer);
      } catch {}
      countdownTimer = null;
    }
  }

  function updateCountdown() {
    if (!activeChallenge) return;
    const expires = expiresAtMs(activeChallenge.expiresAt);
    if (expires === null) {
      setText("claim-nonce-countdown", "--:--");
      return;
    }
    const remaining = expires - now();
    if (remaining <= 0) {
      setText("claim-nonce-countdown", "0:00");
      stopCountdown();
      const verifyBtn = byId("btn-verify-claim");
      if (verifyBtn) verifyBtn.disabled = true;
      clearPendingChallenge(storage);
      activeChallenge = null;
      setStatusError("nonce_expired");
      return;
    }
    setText("claim-nonce-countdown", formatDuration(remaining));
  }

  function renderChallenge() {
    stopCountdown();
    const box = byId("claim-challenge-box");
    const verifyBtn = byId("btn-verify-claim");
    if (!activeChallenge) {
      show(box, false);
      if (verifyBtn) verifyBtn.disabled = true;
      return;
    }
    show(box, true);
    setText("claim-nonce-code", activeChallenge.nonce ?? "");
    setText(
      "claim-challenge-target",
      `${activeChallenge.originalName ?? "?"} (#${activeChallenge.legacyPlayerId ?? "?"}) · ${activeChallenge.searchMode ?? ""}`,
    );
    if (verifyBtn) verifyBtn.disabled = false;
    updateCountdown();
    if (activeChallenge) {
      countdownTimer = timers.setInterval(updateCountdown, 500);
    }
  }

  function restorePendingChallenge() {
    if (activeChallenge) return;
    const pending = loadPendingChallenge(storage, now());
    if (pending) {
      activeChallenge = pending;
      renderChallenge();
    }
  }

  function renderSnapshots(snapshots) {
    const tbody = byId("claim-snapshots-body");
    if (!tbody) return;
    if (typeof tbody.replaceChildren === "function") tbody.replaceChildren();
    else tbody.textContent = "";
    for (const snap of snapshots ?? []) {
      const tr = doc.createElement?.("tr");
      if (!tr) break;
      for (const cell of snapshotCells(snap)) {
        const td = doc.createElement?.("td");
        if (!td) continue;
        td.textContent = cell;
        tr.appendChild?.(td);
      }
      tbody.appendChild?.(tr);
    }
  }

  function renderExisting(res) {
    const existing = byId("claim-existing");
    const flow = byId("claim-flow");
    currentStatus = res?.claimed ? res : null;
    if (!res?.claimed) {
      show(existing, false);
      show(flow, true);
      restorePendingChallenge();
      return;
    }
    const claim = res.claim ?? {};
    setText(
      "claim-existing-name",
      String(claim.original_name ?? claim.originalName ?? claim.name ?? res.originalName ?? "—"),
    );
    setText(
      "claim-existing-id",
      String(claim.legacy_player_id ?? claim.legacyPlayerId ?? claim.player ?? claim.id ?? "—"),
    );
    setText(
      "claim-existing-status",
      String(claim.snapshot_status ?? res.status ?? claim.status ?? "claimed"),
    );
    setText(
      "claim-existing-count",
      String(claim.snapshot_runs ?? res.count ?? res.snapshots?.length ?? 0),
    );
    renderSnapshots(res.snapshots ?? []);
    stopCountdown();
    activeChallenge = null;
    show(byId("claim-challenge-box"), false);
    show(existing, true);
    show(flow, false);
  }

  function renderSignedOut() {
    show(byId("claim-auth-signed-out"), true);
    show(byId("claim-auth-signed-in"), false);
    show(byId("claim-existing"), false);
    show(byId("claim-flow"), false);
    const navAuth = byId("d2s-site-auth");
    if (navAuth) {
      if (navAuth.dataset) delete navAuth.dataset.signedIn;
      navAuth.removeAttribute?.("data-signed-in");
      navAuth.textContent = t("Sign in", "로그인");
    }
    stopCountdown();
  }

  function renderSignedIn() {
    show(byId("claim-auth-signed-out"), false);
    show(byId("claim-auth-signed-in"), true);
    setText("claim-account-name", String(account?.name ?? account?.email ?? "—"));
    setText("claim-account-id", String(account?.id ?? "—"));
    const navAuth = byId("d2s-site-auth");
    if (navAuth) {
      const label = String(account?.name || account?.id || "");
      if (label) navAuth.textContent = label;
      if (navAuth.dataset) navAuth.dataset.signedIn = "1";
      else navAuth.setAttribute?.("data-signed-in", "1");
    }
  }

  function setLang(next) {
    lang = next === "ko" ? "ko" : "en";
    if (doc.documentElement) doc.documentElement.lang = lang;
    const buttons =
      typeof doc.querySelectorAll === "function" ? doc.querySelectorAll(".lang button") : [];
    for (const button of buttons) {
      const buttonLang =
        button?.dataset?.lang ?? button?.getAttribute?.("data-lang") ?? "";
      button?.setAttribute?.("aria-pressed", String(buttonLang === lang));
    }
    renderStatusState();
    renderBannerState();
    if (lastLookupRows.length) renderLookupRows(lastLookupRows);
    if (account && currentStatus) renderSignedIn();
  }

  function detectLang() {
    let saved = null;
    try {
      let store = deps.localStorage;
      if (!store) {
        try {
          store = globalThis.localStorage;
        } catch {
          store = null;
        }
      }
      saved = store?.getItem?.(LANG_KEY) ?? null;
      if (saved === "en" || saved === "ko") return saved;
    } catch {}
    try {
      const languages = nav?.languages ?? (nav?.language ? [nav.language] : []);
      if (Array.isArray(languages) && languages.some((l) => /^ko\b/i.test(String(l)))) {
        return "ko";
      }
    } catch {}
    return "en";
  }

  async function lookupSubmit() {
    if (busy || !client) return;
    const nameEl = byId("claim-lookup-name");
    const modeEl = byId("claim-lookup-mode");
    const name = String(nameEl?.value ?? "").trim();
    const rawMode = String(modeEl?.value ?? "auto");
    const mode = LOOKUP_MODES.has(rawMode) ? rawMode : "auto";
    if (!name) {
      renderLookupRows(
        [],
        t("Enter a character name to search.", "검색할 캐릭터 이름을 입력하세요."),
      );
      return;
    }
    busy = true;
    setStatusText("Searching...", "검색하는 중...");
    try {
      const { rows } = await client.lookup({ name, mode });
      renderLookupRows(rows);
      if (!rows.length) setStatusText("No matches found.", "일치하는 캐릭터가 없습니다.");
      else setStatusText("", "");
    } catch (err) {
      renderLookupRows([], formatClaimError(err?.code, { lang }));
      setStatusError(err?.code ?? "unknown");
    } finally {
      busy = false;
    }
  }

  async function beginClaim(row) {
    if (busy || !client) return;
    const lookupModeEl = byId("claim-lookup-mode");
    const fallbackMode = String(lookupModeEl?.value ?? "auto");
    const searchMode =
      row.mode === "hardcore"
        ? "hardcore"
        : row.mode === "softcore"
          ? "softcore"
          : fallbackMode === "hardcore"
            ? "hardcore"
            : "softcore";
    const legacyPlayerId = row.player ?? row.legacyPlayerId ?? row.id;
    const originalName = row.name ?? row.originalName;
    busy = true;
    setStatusText("Starting challenge...", "챌린지를 시작하는 중...");
    try {
      const started = await client.start({
        legacyPlayerId,
        originalName,
        searchMode,
      });
      const pending = {
        challengeId: started.challengeId,
        nonce: started.nonce,
        expiresAt: started.expiresAt,
        legacyPlayerId: started.legacyPlayerId ?? legacyPlayerId,
        originalName: started.originalName ?? originalName,
        searchMode: started.searchMode ?? searchMode,
      };
      savePendingChallenge(pending, storage);
      activeChallenge = pending;
      renderChallenge();
      clearBanner();
      setStatusText(
        "Challenge ready. Temporarily rename your d2survivors.lol profile to this code, then click Verify claim.",
        "챌린지가 준비되었습니다. 예전 d2survivors.lol 프로필 이름을 이 코드로 잠시 바꾼 뒤 클레임 확인을 누르세요.",
      );
    } catch (err) {
      setStatusError(err?.code ?? "unknown");
    } finally {
      busy = false;
    }
  }

  async function verifyClick() {
    if (busy || !client) return;
    if (!activeChallenge) {
      setStatusError("nonce_expired");
      return;
    }
    const challengeId = activeChallenge.challengeId;
    busy = true;
    setStatusText("Verifying...", "확인하는 중...");
    try {
      await client.verify({ challengeId });
      clearPendingChallenge(storage);
      activeChallenge = null;
      stopCountdown();
      show(byId("claim-challenge-box"), false);
      const verifyBtn = byId("btn-verify-claim");
      if (verifyBtn) verifyBtn.disabled = true;
      setStatusText("Character claimed!", "캐릭터 클레임 완료!");
      try {
        const st = await client.status();
        if (st.claimed) renderExisting(st);
      } catch {}
    } catch (err) {
      const code = err?.code ?? "unknown";
      setStatusError(code);
      if (code === "nonce_expired" || code === "challenge_used" || code === "already_claimed") {
        clearPendingChallenge(storage);
        activeChallenge = null;
        stopCountdown();
        const verifyBtn = byId("btn-verify-claim");
        if (verifyBtn) verifyBtn.disabled = true;
      }
    } finally {
      busy = false;
    }
  }

  async function resyncClick() {
    if (busy || !client) return;
    busy = true;
    setBannerText("Resyncing claim...", "클레임을 다시 동기화하는 중...");
    try {
      const claimId = currentStatus?.claim?.id ?? currentStatus?.claim?.claimId;
      const res = await client.resync(claimId !== undefined && claimId !== null ? { claimId } : {});
      const merged = {
        claimed: true,
        claim: res.claim ?? currentStatus?.claim ?? {},
        status: res.status ?? currentStatus?.status,
        count: res.count ?? currentStatus?.count,
        snapshots: res.snapshots ?? currentStatus?.snapshots ?? [],
      };
      renderExisting(merged);
      try {
        const st = await client.status();
        if (st.claimed) renderExisting(st);
      } catch {}
      setBannerText("Claim updated.", "클레임이 업데이트되었습니다.");
    } catch (err) {
      setBannerError(err?.code ?? "unknown");
    } finally {
      busy = false;
    }
  }

  async function signInClick(provider) {
    try {
      await startOAuthSignIn({
        provider,
        base: apiBase,
        location: loc,
        storage,
      });
    } catch (err) {
      setBannerError(err?.message ?? "signin_failed");
    }
  }

  async function signOutClick() {
    if (!client) return;
    await client.signOut();
    clearPendingChallenge(storage);
    activeChallenge = null;
    stopCountdown();
    show(byId("claim-challenge-box"), false);
    const verifyBtn = byId("btn-verify-claim");
    if (verifyBtn) verifyBtn.disabled = true;
    account = null;
    currentStatus = null;
    statusState = null;
    renderStatusState();
    renderSignedOut();
  }

  // Wire DOM events synchronously.
  const bind = (id, event, handler) => {
    const el = byId(id);
    if (el?.addEventListener) el.addEventListener(event, handler);
  };

  bind("btn-signin-google", "click", () => void signInClick("google"));
  bind("btn-signin-discord", "click", () => void signInClick("discord"));
  bind("btn-signin-passkey", "click", () => void signInClick("passkey"));
  bind("btn-signout", "click", () => void signOutClick());
  const lookupForm = byId("claim-lookup-form");
  if (lookupForm?.addEventListener) {
    lookupForm.addEventListener("submit", (ev) => {
      ev?.preventDefault?.();
      void lookupSubmit();
    });
  } else {
    bind("btn-lookup", "click", (ev) => {
      ev?.preventDefault?.();
      void lookupSubmit();
    });
  }
  bind("btn-verify-claim", "click", (ev) => {
    ev?.preventDefault?.();
    void verifyClick();
  });
  bind("btn-cancel-challenge", "click", (ev) => {
    ev?.preventDefault?.();
    clearPendingChallenge(storage);
    activeChallenge = null;
    stopCountdown();
    renderChallenge();
    setStatusText("Challenge cancelled.", "챌린지가 취소되었습니다.");
  });
  bind("btn-resync", "click", (ev) => {
    ev?.preventDefault?.();
    void resyncClick();
  });
  bind("btn-copy-nonce", "click", async () => {
    const code = activeChallenge?.nonce ?? byId("claim-nonce-code")?.textContent ?? "";
    if (!code) return;
    try {
      await clipboard?.writeText?.(code);
      setStatusText("Code copied.", "코드가 복사되었습니다.");
    } catch {
      setStatusText("Couldn't copy the code.", "코드를 복사하지 못했습니다.");
    }
  });

  try {
    const langButtons =
      typeof doc.querySelectorAll === "function" ? doc.querySelectorAll(".lang button") : [];
    for (const button of langButtons) {
      button?.addEventListener?.("click", () => {
        const next =
          button?.dataset?.lang ?? button?.getAttribute?.("data-lang") ?? "en";
        try {
          const store = deps.localStorage ?? globalThis.localStorage;
          store?.setItem?.(LANG_KEY, next);
        } catch {}
        setLang(next);
      });
    }
  } catch {}

  setLang(detectLang());
  renderStatusState();
  renderBannerState();

  async function boot() {
    if (mirror && typeof mirror.load === "function") {
      try {
        await mirror.load();
      } catch {}
    }
    if (!client) {
      renderSignedOut();
      return;
    }
    let oauth = { status: "none" };
    try {
      oauth = await handleOAuthReturn({
        hash: deps.hash ?? loc?.hash ?? "",
        location: loc,
        history: hist,
        storage,
        mirror,
        fetch: deps.fetch,
        base: apiBase,
        build,
        kit,
      });
    } catch (err) {
      oauth = { status: "error", error: err?.message ?? "signin_failed" };
    }
    if (oauth.status === "signed_in") {
      setBannerText("Signed in.", "로그인되었습니다.");
    } else if (oauth.status === "error") {
      setBannerError(oauth.error);
    }

    let meResult;
    try {
      meResult = await client.me();
    } catch {
      meResult = { ok: false, status: 0 };
    }
    if (!meResult?.ok || !meResult.account) {
      account = null;
      renderSignedOut();
      return;
    }
    account = meResult.account;
    renderSignedIn();

    try {
      const st = await client.status();
      renderExisting(st);
    } catch (err) {
      if (err?.code === "unauthorized") {
        account = null;
        renderSignedOut();
        setBannerError("unauthorized");
        return;
      }
      setBannerError(err?.code ?? "unknown");
      show(byId("claim-existing"), false);
      show(byId("claim-flow"), true);
      restorePendingChallenge();
    }
  }

  const ready = boot().catch((err) => {
    setBannerError(err?.message ?? "init_failed");
  });

  return {
    ready,
    refresh() {
      return boot();
    },
    get client() {
      return client;
    },
    get lang() {
      return currentLang();
    },
  };
}

if (typeof document !== "undefined" && document.getElementById?.("claim-flow")) {
  try {
    const controller = initClaimPage({ document });
    controller?.ready?.catch?.(() => {});
  } catch {
    // Leave the static page usable if initialization fails.
  }
}

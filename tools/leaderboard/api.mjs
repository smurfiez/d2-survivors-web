import { CLASSES, boardApiPath } from "./diff.mjs";

export const DEFAULT_BASE_URL = "https://api.d2survivors.lol/v1/lb";

const CLASS_SET = new Set(CLASSES);
const BODY_EXCERPT = 500;

export class RequestError extends Error {
  constructor(message, { status = null, body = "", path = "" } = {}) {
    super(message);
    this.name = "RequestError";
    this.status = status;
    this.body = body;
    this.path = path;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isNum = (value) => typeof value === "number" && Number.isFinite(value);

function failValidation(path, detail) {
  throw new RequestError(`${path}: invalid response: ${detail}`, { status: 200, body: "", path });
}

function validateRow(path, row, { expectRanked, index, arrayName }) {
  const where = `${arrayName}[${index}]`;
  if (!isObject(row)) failValidation(path, `${where} is not an object`);
  if (!Number.isInteger(row.rank)) failValidation(path, `${where}.rank is not an integer`);
  if (expectRanked) {
    if (row.rank < 1 || row.rank > 100) failValidation(path, `${where}.rank out of range`);
  } else if (row.rank !== 0) {
    failValidation(path, `${where}.rank must be 0`);
  }
  if (typeof row.id !== "string" || row.id.length === 0) failValidation(path, `${where}.id invalid`);
  if (!CLASS_SET.has(row.class)) failValidation(path, `${where}.class unknown`);
  if (!isNum(row.level)) failValidation(path, `${where}.level invalid`);
  if (!isNum(row.time)) failValidation(path, `${where}.time invalid`);
  if (typeof row.endedAt !== "string") failValidation(path, `${where}.endedAt invalid`);
  if (!Array.isArray(row.flags)) failValidation(path, `${where}.flags invalid`);
  if (!Array.isArray(row.build)) failValidation(path, `${where}.build invalid`);
}

function validateTiers(path, payload) {
  if (!isObject(payload)) failValidation(path, "not an object");
  if (!isNum(payload.highest)) failValidation(path, "highest invalid");
  if (!Array.isArray(payload.tiers)) failValidation(path, "tiers is not an array");
  payload.tiers.forEach((tier, index) => {
    const where = `tiers[${index}]`;
    if (!isObject(tier)) failValidation(path, `${where} is not an object`);
    if (!isNum(tier.tier)) failValidation(path, `${where}.tier invalid`);
    if (!isNum(tier.runs)) failValidation(path, `${where}.runs invalid`);
    if (!isNum(tier.players)) failValidation(path, `${where}.players invalid`);
    if (!Array.isArray(tier.classes)) failValidation(path, `${where}.classes is not an array`);
    for (const cls of tier.classes) {
      if (!CLASS_SET.has(cls)) failValidation(path, `${where}.classes has unknown class`);
    }
    if (tier.best !== null) {
      if (!isObject(tier.best)) failValidation(path, `${where}.best invalid`);
      if (!isNum(tier.best.time)) failValidation(path, `${where}.best.time invalid`);
      if (tier.best.name !== null && typeof tier.best.name !== "string") {
        failValidation(path, `${where}.best.name invalid`);
      }
      if (typeof tier.best.class !== "string") failValidation(path, `${where}.best.class invalid`);
    }
  });
  return payload;
}

function validateBoard(path, payload) {
  if (!isObject(payload)) failValidation(path, "not an object");
  if (!isNum(payload.total)) failValidation(path, "total invalid");
  if (!Array.isArray(payload.rows)) failValidation(path, "rows is not an array");
  if (!Array.isArray(payload.checking)) failValidation(path, "checking is not an array");
  payload.rows.forEach((row, index) =>
    validateRow(path, row, { expectRanked: true, index, arrayName: "rows" }),
  );
  payload.checking.forEach((row, index) =>
    validateRow(path, row, { expectRanked: false, index, arrayName: "checking" }),
  );
  return payload;
}

function validateLadder(path, payload) {
  if (!isObject(payload)) failValidation(path, "not an object");
  if (!isNum(payload.total)) failValidation(path, "total invalid");
  if (!Array.isArray(payload.rows)) failValidation(path, "rows is not an array");
  return payload;
}

function validateTop(path, payload) {
  if (!isObject(payload)) failValidation(path, "not an object");
  if (!isObject(payload.classes)) failValidation(path, "classes is not an object");
  return payload;
}

function validateRunDetail(path, payload) {
  if (!isObject(payload)) failValidation(path, "not an object");
  if (typeof payload.runId !== "string" || payload.runId.length === 0) {
    failValidation(path, "runId invalid");
  }
  if (!isObject(payload.hero)) failValidation(path, "hero invalid");
  if (!isObject(payload.board)) failValidation(path, "board invalid");
  return payload;
}

function retryAfterMs(response) {
  const header = response.headers?.get?.("retry-after");
  if (header === null || header === undefined) return null;
  const seconds = Number(header);
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  return seconds * 1000;
}

export function createClient({
  baseUrl = DEFAULT_BASE_URL,
  timeoutMs = 20000,
  retries = 3,
  retryBaseMs = 1000,
  fetchImpl = globalThis.fetch,
} = {}) {
  const root = baseUrl.replace(/\/+$/, "");

  async function request(path) {
    let lastError = null;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      const url = `${root}/${path}`;
      let response;
      try {
        response = await fetchImpl(url, {
          signal: AbortSignal.timeout(timeoutMs),
          headers: { accept: "application/json" },
        });
      } catch (err) {
        lastError = new RequestError(`${path}: network error: ${err?.message ?? err}`, {
          status: null,
          body: "",
          path,
        });
        if (attempt < retries) {
          await sleep(retryBaseMs * 2 ** attempt + Math.random() * Math.min(250, retryBaseMs));
          continue;
        }
        throw lastError;
      }

      let text;
      try {
        text = await response.text();
      } catch (err) {
        lastError = new RequestError(`${path}: body read failed: ${err?.message ?? err}`, {
          status: null,
          body: "",
          path,
        });
        if (attempt < retries) {
          await sleep(retryBaseMs * 2 ** attempt + Math.random() * Math.min(250, retryBaseMs));
          continue;
        }
        throw lastError;
      }

      const status = response.status;
      const excerpt = text.slice(0, BODY_EXCERPT);

      if (status >= 200 && status < 300) {
        try {
          return JSON.parse(text);
        } catch {
          throw new RequestError(`${path}: invalid JSON (status ${status})`, {
            status,
            body: excerpt,
            path,
          });
        }
      }

      const retryable = status === 408 || status === 429 || (status >= 500 && status <= 599);
      if (retryable) {
        lastError = new RequestError(`${path}: HTTP ${status}`, { status, body: excerpt, path });
        if (attempt < retries) {
          let delay = null;
          if (status === 429 || status === 503) delay = retryAfterMs(response);
          if (delay === null) {
            delay = retryBaseMs * 2 ** attempt + Math.random() * Math.min(250, retryBaseMs);
          }
          await sleep(delay);
          continue;
        }
        throw lastError;
      }

      throw new RequestError(`${path}: HTTP ${status}`, { status, body: excerpt, path });
    }
    throw lastError ?? new RequestError(`${path}: request failed`, { status: null, body: "", path });
  }

  function assertMode(mode) {
    if (mode !== "sc" && mode !== "hc") throw new TypeError(`invalid mode: ${mode}`);
  }

  return {
    tiers(mode) {
      assertMode(mode);
      const path = mode === "hc" ? "tiers?mode=hc" : "tiers";
      return request(path).then((payload) => validateTiers(path, payload));
    },

    board(key, opts = {}) {
      const path = boardApiPath(key, opts);
      return request(path).then((payload) => validateBoard(path, payload));
    },

    hcLadder(cls = null) {
      let path = "hc/ladder";
      if (cls !== null && cls !== undefined) {
        if (!CLASS_SET.has(cls)) throw new TypeError(`unknown class: ${cls}`);
        path = `hc/ladder?class=${cls}`;
      }
      return request(path).then((payload) => validateLadder(path, payload));
    },

    top(mode) {
      assertMode(mode);
      const path = mode === "hc" ? "top?mode=hc" : "top";
      return request(path).then((payload) => validateTop(path, payload));
    },

    async runDetail(runId) {
      if (typeof runId !== "string" || runId.length === 0) {
        throw new TypeError("invalid run id: " + runId);
      }
      const path = `runs/${encodeURIComponent(runId)}`;
      try {
        const payload = await request(path);
        return { state: "fetched", detail: validateRunDetail(path, payload) };
      } catch (err) {
        if (err instanceof RequestError && err.status === 404) {
          return { state: "gone" };
        }
        throw err;
      }
    },
  };
}

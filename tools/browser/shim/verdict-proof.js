// Shared verdict-proof helpers (plan §1.1), usable in browsers and Node.
// Must stay byte-for-byte compatible with SERVER/src/replay/proof.mjs.

function written(value) {
  if (value === undefined || typeof value === "function") return undefined;
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    if (!value.length) return undefined;
    let out = "[";
    for (let i = 0; i < value.length; i++) {
      if (i) out += ",";
      if (i in value) out += written(value[i]) ?? "null";
    }
    return `${out}]`;
  }
  let out = "";
  for (const key of Object.keys(value).sort()) {
    const v = written(value[key]);
    if (v !== undefined) out += `${out ? "," : "{"}${JSON.stringify(key)}:${v}`;
  }
  return out ? `${out}}` : undefined;
}

export function stableJson(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return written(value) ?? "null";
  return written(value) ?? "null";
}

export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function canonicalVerdictCore(verdict) {
  const v = verdict && typeof verdict === "object" && !Array.isArray(verdict) ? verdict : {};
  return {
    agreed: Array.isArray(v.agreed) ? [...v.agreed].sort((a, b) => a - b) : [],
    died: v.died ?? null,
    end: v.end ?? null,
    endTick: v.endTick ?? null,
    gold: v.gold ?? 0,
    items: v.items ?? {},
    marks: Array.isArray(v.marks) ? [...v.marks].sort() : [],
    parted: v.parted ?? null,
    reach: v.reach ?? null,
    sums: v.sums ?? {},
    ticks: v.ticks ?? 0,
    xp: v.xp ?? 0,
  };
}

export async function computeJobHash(blindedJob) {
  return sha256Hex(stableJson(blindedJob));
}

export async function computeProof(nonce, verdict) {
  return sha256Hex(`${nonce}:${stableJson(canonicalVerdictCore(verdict))}`);
}

export function signatureMessage({ leaseId, jobHash, nonce, proof }) {
  return `${leaseId}|${jobHash}|${nonce}|${proof}`;
}

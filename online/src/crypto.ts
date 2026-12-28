// The online server's small crypto (HOR-7087): HMACs and hashes in hex, random tokens and six-digit codes, and a
// comparison that takes the same time whatever it finds. Web Crypto only, so Node's tests run it as the Worker does.

const encoder = new TextEncoder();
const keys = new Map<string, Promise<CryptoKey>>();

const hex = (buffer: ArrayBuffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

function hmacKey(secret: string) {
  let key = keys.get(secret);
  if (!key) {
    key = crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    keys.set(secret, key);
  }
  return key;
}

/** HMAC-SHA256 of `text` under `secret`, in hex. */
export async function hmacHex(secret: string, text: string): Promise<string> {
  if (!secret) throw new Error('A secret is missing: see deploy/online.md.');
  return hex(await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(text)));
}

/** SHA-256 of `text`, in hex. */
export async function sha256Hex(text: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
}

/** Bytes as base64url, unpadded. */
export function base64Url(data: Uint8Array): string {
  let text = '';
  for (const byte of data) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** SHA-256 of `text` as base64url, unpadded: PKCE's S256 challenge of a verifier (RFC 7636). */
export async function sha256Url(text: string): Promise<string> {
  return base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text))));
}

/** `bytes` random bytes as base64url, unpadded. */
export function randomToken(bytes: number): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** Six random digits, each code equally likely: a draw past the last whole million is drawn again. */
export function sixDigits(): string {
  const limit = Math.floor(2 ** 32 / 1e6) * 1e6;
  const draw = new Uint32Array(1);
  do crypto.getRandomValues(draw);
  while (draw[0] >= limit);
  return String(draw[0] % 1e6).padStart(6, '0');
}

/** Whether two strings are equal, in a time that depends on their length alone. */
export function sameText(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

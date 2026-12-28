// The repo never holds a secret, a server's address or a private path: this reads every tracked text file for keys and
// tokens by their known shapes, public IP addresses, chat webhooks, and home folders. It names the file and the kind,
// never the value. A real scanner (gitleaks) finds more; run one before the repository is shared wider.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));

function tracked(): string[] | null {
  try {
    return execFileSync('git', ['ls-files', '-z', '--cached'], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 }).split('\0').filter(Boolean);
  } catch {
    return null;
  }
}

const KINDS: [string, RegExp][] = [
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}/],
  ['Linear key', /\blin_(?:api|oauth)_[A-Za-z0-9]{30,}/],
  ['Resend key', /\bre_[A-Za-z0-9]{6,}_[A-Za-z0-9]{16,}/],
  ['AWS key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['Google client or key', /\b\d{8,}-[a-z0-9]{20,}\.apps\.googleusercontent\.com|\bGOCSPX-[\w-]{20,}|\bAIza[\w-]{35}/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{20,}/],
  ['Discord webhook', /discord(?:app)?\.com\/api\/webhooks\/\d{15,}\/[\w-]{30,}/],
  ['Discord bot token', /\b[MNO][A-Za-z\d_-]{23,27}\.[\w-]{6}\.[\w-]{27,}/],
  ['Turnstile key', /\b0x4[A-Za-z0-9_-]{20,}/],
  ['SSH public key or fingerprint', /\bssh-(?:ed25519|rsa) AAAA[A-Za-z0-9+/]{40,}|\bSHA256:[A-Za-z0-9+/]{43}\b/],
  ['home folder', /\/Users\/(?!(?:me|you|ana|owner|someone|Shared|runner)\/)[a-z][a-z0-9._-]*\/|\/Volumes\/T9\b/],
];

/** Addresses that belong to nobody here: private, loopback, documentation and reserved ranges, and public resolvers. */
const HARMLESS = /^(?:0|10|127|22[4-9]|23\d|24\d|25[0-5])\.|^192\.168\.|^172\.(?:1[6-9]|2\d|3[01])\.|^169\.254\.|^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|^192\.0\.[02]\.|^198\.(?:1[89]|51)\.|^203\.0\.113\.|^(?:1\.1\.1\.1|1\.0\.0\.1|8\.8\.8\.8|8\.8\.4\.4|9\.9\.9\.9)$/;
/** Four numbers that are a version (a file's, a browser's), written as one. */
const VERSION = /(?:version|Chrome\/|Chromium|Electron\/|Safari\/|v)\W{0,4}$/i;

export function addresses(text: string): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(/(?<![\w.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\w]|\.\d)/g)) {
    if (m.slice(1).some((n) => Number(n) > 255 || (n.length > 1 && n[0] === '0'))) continue;
    if (HARMLESS.test(m[0]) || VERSION.test(text.slice(Math.max(0, m.index - 24), m.index))) continue;
    found.push(m[0]);
  }
  return found;
}

/** Files whose four-part numbers were read and are versions (a game's patch, a file's, a standard's section). */
const NOT_ADDRESSES = new Set([
  'package-lock.json',
  'docs/design/2026-10-17-pacing-research/genre.md',
  'docs/perf/2026-10-18-windows.md',
  'docs/reference/desktop.md',
  'online/src/providers.ts',
  'tests/platformFamily.test.ts',
  // Fork test fixtures with documentation-only addresses.
  'tools/browser/test/asset-sync.test.mjs',
  'tools/browser/test/signaling-core.test.mjs',
  'docs/superpowers/plans/2026-12-24-lan-only-sync.md',
]);
/** Fork plans that predate this source tree and hold scratch paths. */
const FORK_PATHS_OK = ['docs/superpowers/plans/2026-12-24-browser-extraction-speedup.md', 'docs/superpowers/plans/2026-12-24-lan-only-sync.md', 'docs/superpowers/plans/2026-12-29-reddit-refresh.md', 'docs/superpowers/plans/2026-12-29-ws-anticheat-swarm-plan.md'];
/** Amazon's published example key, which the request signature's test vector uses. */
const EXAMPLE_KEY = 'AKIAIOSFODNN7EXAMPLE';

describe('no secret, server address or private path in the repo', () => {
  const files = tracked();

  test.skipIf(!files)('in any tracked text file', () => {
    const problems: string[] = [];
    for (const file of files!) {
      if (file === 'tests/noSecrets.test.ts') continue;
      let text: string;
      try {
        text = readFileSync(join(root, file), 'utf8');
      } catch {
        continue; // deleted in the working tree
      }
      if (text.slice(0, 8000).includes('\0')) continue;
      text = text.replaceAll(EXAMPLE_KEY, '');
      for (const [kind, shape] of KINDS) {
        if (kind === 'home folder' && FORK_PATHS_OK.includes(file)) continue;
        if (shape.test(text)) problems.push(`${file}: ${kind}`);
      }
      if (!NOT_ADDRESSES.has(file) && addresses(text).length) problems.push(`${file}: public IP address (${addresses(text).length})`);
    }
    expect(problems).toEqual([]);
  });

  test('tells an address from a version and a range nobody owns', () => {
    const real = [93, 184, 216, 34].join('.');
    expect(addresses(`ssh root@${real}`)).toEqual([real]);
    expect(addresses('Chrome/140.0.7339.80, version 1.14.3.71, 10.0.0.1, 192.0.2.4, 203.0.113.9, 1.1.1.1')).toEqual([]);
  });
});

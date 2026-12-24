# LAN-Only Asset Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development, superpowers:executing-plans, or the single-agent variant. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restrict WebRTC asset sync to devices on the same local network by removing STUN/TURN and allowing only private LAN/mDNS host candidates in and out.

**Architecture:** Pure LAN address/candidate/SDP helpers in `asset-sync.js`, applied on both sender and receiver before signaling/ICE handling; empty `iceServers`; sync-page copy and docs updated; tests plus production deploy.

**Tech Stack:** Browser ESM, WebRTC, Node `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-24-lan-only-sync-design.md`

## Global Constraints

- No STUN or TURN URLs anywhere in WebRTC configuration (`ICE_SERVERS` is empty).
- Only `typ host` candidates with private/loopback/link-local/ULA IPv6, IPv4-mapped private, or `.local` mDNS addresses may be signaled or accepted.
- No signaling-server, protocol, pack-format, ZIP-fallback, or QR-flow changes.
- Cache-busted assets from `build-web` must remain intact (do not bypass build-web fingerprinting when deploying).
- Tests run with `node --test tools/browser/test/` (worktree needs symlinks to `extracted` and `work/deminified`; never stage those symlinks).

## Review Focus

- Public host candidates (device with a routable IP), `srflx`, `prflx`, and `relay` candidates must never be signaled or added; malformed candidate strings must be rejected without throwing.
- Non-LAN `a=candidate:` lines embedded in offer/answer SDP must be stripped before `setRemoteDescription` and before sending.
- Existing LAN transfer still works end-to-end through the fake-RTC integration path with `iceServers: []`; cross-network peers fail to connect and hit the normal fallback.
- Candidate filtering must not break mDNS `.local` host candidates or IPv4-mapped/IPv6 link-local private addresses.
- No remaining code/docs/UI copy claims STUN/TURN or says the transfer works across networks.

---

### Task 1: LAN helpers and empty ICE config

**Files:**
- Modify: `tools/browser/shim/asset-sync.js`
- Test: `tools/browser/test/asset-sync.test.mjs`

**Interfaces:**
- Consumes: existing `serializeCandidate`, `STUN_SERVERS` usage.
- Produces:
  - `ICE_SERVERS: readonly []` (replaces `STUN_SERVERS` in source; update tests/imports).
  - `isLanAddress(address: unknown): boolean`
  - `isLanCandidate(candidate: unknown): boolean` — accepts a string or object with `.candidate`; true only for `typ host` with LAN address.
  - `lanOnlySdp(sdp: string): string` — removes non-LAN `a=candidate:` lines, preserves other lines.

- [ ] **Step 1: Write failing tests in `tools/browser/test/asset-sync.test.mjs`**

Import `ICE_SERVERS`, `isLanAddress`, `isLanCandidate`, `lanOnlySdp` (remove `STUN_SERVERS` import). Replace the STUN assertion in the tuning test with `assert.deepEqual(ICE_SERVERS, [])`.

Add helper tests:
- `isLanAddress` true: `10.0.0.5`, `172.16.0.1`, `172.31.255.254`, `192.168.1.20`, `127.0.0.1`, `169.254.10.2`, `::1`, `fc00::1`, `fd12:3456::1`, `fe80::1`, `fe80::1%en0`, `::ffff:192.168.1.5`, `laptop.local`.
- `isLanAddress` false: `8.8.8.8`, `1.1.1.1`, `172.15.255.255`, `172.32.0.1`, `192.169.0.1`, `100.64.0.1`, `203.0.113.9`, `2001:4860:4860::8888`, `example.com`, `""`, `null`, `999.1.1.1`.
- `isLanCandidate`: true for `{ candidate: "candidate:1 1 udp 2122260223 192.168.1.5 5000 typ host" }`, the same string directly, `candidate:2 1 udp 1 abc.local 5000 typ host`, and an IPv6 ULA host; false for public host, `typ srflx`, `typ prflx`, `typ relay`, missing address, empty string, `null`.
- `lanOnlySdp`: given CRLF SDP with lines for private host, mDNS host, public host, srflx, relay and non-candidate lines, keep only private/mDNS candidate lines plus all non-candidate lines; never throw on empty/non-string input (return `""` for empty).

- [ ] **Step 2: Run the new tests to verify they fail**

Run: `node --test --test-name-pattern "LAN|lanOnly|isLan" tools/browser/test/asset-sync.test.mjs`
Expected: FAIL because helpers/exports are missing.

- [ ] **Step 3: Implement helpers and `ICE_SERVERS` in `tools/browser/shim/asset-sync.js`**

Replace `STUN_SERVERS` with `export const ICE_SERVERS = Object.freeze([]);` and update both `new RTC({ iceServers: ICE_SERVERS })` calls. Implement:

- Candidate regex parsing `[a=]candidate:<foundation> <component> <transport> <priority> <address> <port> typ <type>`; require `type.toLowerCase() === "host"`.
- `isLanAddress`: strip `%zone`; allow `.local` hostnames; parse IPv4 octets and allow `10/8`, `172.16/12`, `192.168/16`, `127/8`, `169.254/16`; allow `::1`, IPv4-mapped `::ffff:<ipv4>` via the IPv4 check, first-hextet ULA `(h & 0xfe00) === 0xfc00`, link-local `(h & 0xffc0) === 0xfe80`; reject everything else including malformed strings.
- `lanOnlySdp` splits on `\r?\n` (preserving original line ending style via join on the detected separator or `\n`), filters lines starting `a=candidate:` through `isLanCandidate`.

- [ ] **Step 4: Run tests and commit**

Run: `node --test --test-name-pattern "LAN|lanOnly|isLan|tuning constants" tools/browser/test/asset-sync.test.mjs`
Expected: PASS.

Commit:
```bash
git add tools/browser/shim/asset-sync.js tools/browser/test/asset-sync.test.mjs
git commit -m "feat(browser): add LAN-only ICE candidate helpers"
```

---

### Task 2: Enforce LAN-only candidates and SDP in sender/receiver flows

**Files:**
- Modify: `tools/browser/shim/asset-sync.js`
- Test: `tools/browser/test/asset-sync.test.mjs`

**Interfaces:**
- Consumes: Task 1 `ICE_SERVERS`, `isLanCandidate`, `lanOnlySdp`.
- Produces: sender and receiver only signal/accept LAN candidates and sanitized SDP.

- [ ] **Step 1: Write failing integration tests**

Extend the fake RTC `setLocalDescription` to emit a configurable `state.options.candidateLines` list (falling back to the existing single `10.0.0.<id> ... typ host` candidate), and let fake `createOffer`/`createAnswer` append `state.options.sdpCandidateLines` as `a=candidate:` lines.

Add a test using `makeFakeWebRTC({ maxMessageSize: 4096, emitCandidates: true, candidateLines: [publicHost, srflx, privateHost, mdnsHost], sdpCandidateLines: [publicHost, srflx, privateHost] })` and the normal `makeRoomPair` + `sendAssets`/`receiveAssets` flow:
- Transfer still succeeds and activates the pack.
- Every peer connection config has `iceServers` equal to `[]`.
- Signaled/added ICE candidates across both peers contain only the private/mDNS host candidates (no public, srflx, prflx, relay lines).
- Every `remoteDescription.sdp` contains none of the public/srflx candidate lines and still contains the private host candidate.
- Update the existing "RTC configuration: STUN only" assertion to expect empty `ICE_SERVERS` and no `stun:`/`turn:` in config.

Also add a receiver-side rejection test: drive `receiveAssets` through a pair, inspect a fake receiver `pc.iceCandidates` after sending a crafted non-LAN `candidate` signal from the sender socket (using `hub.receive` / direct fake socket), and assert it was not added. (If direct injection is awkward with the existing fake hub, expose a small test hook in the fake WebSocket/hub; keep production code unchanged.)

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test --test-name-pattern "LAN-only|candidate" tools/browser/test/asset-sync.test.mjs`
Expected: FAIL because public/srflx candidates are still signaled/added.

- [ ] **Step 3: Implement filtering in `tools/browser/shim/asset-sync.js`**

- Sender `pc.onicecandidate`: return early unless `isLanCandidate(candidate)`.
- Receiver `pc.onicecandidate`: same.
- Sender `createOffer` signal: send `sdp: lanOnlySdp(desc.sdp)`; receiver `createAnswer` signal: send `sdp: lanOnlySdp(desc.sdp)`.
- Sender `routeSignal` answer: `setRemoteDescription({ type: "answer", sdp: lanOnlySdp(payload.sdp) })`.
- Receiver `handleOffer`: `setRemoteDescription({ type: "offer", sdp: lanOnlySdp(payload.sdp) })`.
- Both `addRemoteCandidate` helpers: return early unless `isLanCandidate(candidate)`.

- [ ] **Step 4: Run asset-sync tests and commit**

Run: `node --test tools/browser/test/asset-sync.test.mjs`
Expected: PASS.

Commit:
```bash
git add tools/browser/shim/asset-sync.js tools/browser/test/asset-sync.test.mjs
git commit -m "feat(browser): restrict asset sync to LAN candidates"
```

---

### Task 3: Sync page copy and docs

**Files:**
- Modify: `tools/browser/shim/sync.html`
- Modify: `tools/browser/shim/sync.js`
- Modify: `README.md`
- Modify: `tools/browser/README.md`
- Test: `tools/browser/test/sync.test.mjs`

**Interfaces:**
- Consumes: Tasks 1–2 behavior.
- Produces: UI/docs state that transfers require same Wi-Fi/local network, mention guest Wi-Fi/VPN blockers, and fall back to `.zip` when off-LAN.

- [ ] **Step 1: Update static sync tests**

In `tools/browser/test/sync.test.mjs`, add assertions to the smoke-list tests that `sync.html`/`sync.js` copy mentions `same` local network / Wi-Fi (e.g. `/same (Wi-Fi|local network)/i`) and that `sync.js` no longer contains `other device`? Only assert new phrases, not removal of all generic text. Add doc checks only if existing tests cover docs (not needed).

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test --test-name-pattern "smoke list" tools/browser/test/sync.test.mjs`
Expected: FAIL on the new copy assertions.

- [ ] **Step 3: Update copy and docs**

- `sync.html`: header sub, QR instructions, send waiting/fallback/error notes, and receive "Pair with the sending device" copy mention same Wi-Fi/local network; fallback card mentions different networks/guest Wi-Fi/VPN require the `.zip` file.
- `sync.js`: default and focused Play on Mobile header sub; `showSendFallbackHint`; waiting status; 8-second hint; success copy unchanged except phone wording; mention same local network in fallback text.
- `README.md` P2P section and `tools/browser/README.md` P2P sync flow: replace STUN-only/no-TURN wording with LAN-only host candidates (no STUN/TURN), same-network requirement, and `.zip` fallback for different networks/guest Wi-Fi/VPN.

- [ ] **Step 4: Run sync tests and full suite, commit**

Run: `node --test tools/browser/test/sync.test.mjs && node --test tools/browser/test/`
Expected: all tests pass (worktree with symlinks for full suite).

Commit:
```bash
git add tools/browser/shim/sync.html tools/browser/shim/sync.js README.md tools/browser/README.md tools/browser/test/sync.test.mjs docs/superpowers/specs/2026-12-24-lan-only-sync-design.md docs/superpowers/plans/2026-12-24-lan-only-sync.md
git commit -m "docs(browser): document LAN-only asset sync"
```

---

### Task 4: Deploy and verify live

**Files:** none (build/deploy only).

- [ ] **Step 1: Build in the clean worktree with symlinked inputs**

Run `node tools/browser/lib/build-web.mjs --api-base https://d2s-api.smurfiez.com --build 20261222.1-fork.1`, verify `work/build/web/shim/asset-sync.js` has `ICE_SERVERS = Object.freeze([])`, LAN helper exports, and fingerprinted assets still exist.

- [ ] **Step 2: Deploy to Cloudflare Pages project `d2s`**

Run from the clean worktree after removing symlinks so git status is clean:
`env -u CLOUDFLARE_API_TOKEN WRANGLER_HIDE_BANNER=true CLOUDFLARE_ACCOUNT_ID=2a7aa106745e96d2d11c814548ac3e07 npx --yes wrangler pages deploy work/build/web --project-name d2s --branch main`

- [ ] **Step 3: Verify live**

- `curl` the live `d2s.smurfiez.com/shim/asset-sync.js` and confirm no `stun:`/`turn:`, `ICE_SERVERS` empty, helpers present.
- Confirm `/play/` resolves fingerprinted assets and sync page copy mentions same local network.
- Open the sync page in a browser (no assets needed for sender page) and confirm QR renders and no console errors.

- [ ] **Step 4: Push branch and open PR to `main`**

Include summary, test count, deploy URL, and note that signaling remains server-relayed but data path is LAN-only; off-LAN attempts time out and fall back to `.zip`.

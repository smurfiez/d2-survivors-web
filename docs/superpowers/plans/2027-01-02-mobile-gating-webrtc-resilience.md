# Mobile Gating and WebRTC Resilience Implementation Plan

> For agentic workers: execute task by task, keep tests green between tasks. Steps use checkbox syntax.

**Goal:** Hide PLAY ON MOBILE on phone/APK, make phone sync receive-only, and make WebRTC sync reconnect and resume reliably.

**Architecture:** Handheld gating in game source, build transform, setup page and sync shim. Signaling protocol gains tokens, PING/LEAVE/REATTACH and sliding TTL. Asset-sync gains generation-tagged offers, peer rebuild recovery with staging resume, ACK stall detection, and a sender LAN-retry gate.

**Tech Stack:** TypeScript/Vite, browser ESM shim, Node `node:test`, Bun server, Bun tests, WebRTC DataChannel.

**Spec:** `apps/web/docs/superpowers/specs/2027-01-02-mobile-gating-webrtc-resilience-design.md`

## Global Constraints

- Never commit game files, secrets or deploy without the operator.
- Player-facing strings changed in the game need `ko`/`zh`/`zh-TW`.
- New source file under `apps/web/src` needs a `docs/reference/code-map.md` line.
- `apps/server/src/signaling-core.mjs` and `apps/web/tools/browser/lib/signaling-core.mjs` must stay byte-identical.
- No git commit unless the operator asks.

## Review Focus

- Phone detection must not throw when `matchMedia` is missing (Node tests).
- A phone opening `?mode=send` or `?from=play` must still get receive UI.
- A mid-transfer drop must resume from the receiver staging boundary, not byte zero.
- A stale generation's candidates/answers must never touch the rebuilt peer connection.
- Signaling reconnect must not emit `CLOSE`; only permanent failure does.

---

### Task 1: Handheld detection and title-menu gating

**Files:**
- Create: `apps/web/src/game/device.ts`
- Modify: `apps/web/src/game/frontend/screens.ts`
- Modify: `apps/web/tools/browser/lib/transform.mjs`
- Test: `apps/web/tests/fork-ui.test.ts`, `apps/web/tools/browser/test/transform.test.mjs`, `apps/web/tools/browser/test/build-web.test.mjs`

**Interfaces:**
- Produces: `isHandheld(target = globalThis): boolean` from `src/game/device.ts`.
- Produces: injected `addPlayOnMobileButton` output filtering the mobile stone when `__d2sAndroid`, mobile UA, or coarse-only pointer is true.

Steps:
- [ ] Add failing menu test: stub `matchMedia` coarse-only, `menuScreen` column has no PLAY ON MOBILE and three downs no longer calls nav.mobile.
- [ ] Add `src/game/device.ts` `isHandheld`.
- [ ] `menuScreen` builds `mobile = isHandheld() ? null : stone(...)` and filters nulls from `play`.
- [ ] Update `addPlayOnMobileButton` to inject the runtime handheld check, wrap mobile entries as `__d2sPhone ? null : ...`, and `.filter(Boolean)` the list.
- [ ] Update transform/build-web exact-string expectations.
- [ ] Run `cd apps/web && npx vitest run tests/fork-ui.test.ts` and `node --test tools/browser/test/transform.test.mjs tools/browser/test/build-web.test.mjs`.

### Task 2: Setup sync link and receive-only phone sync page

**Files:**
- Modify: `apps/web/src/game/ownFiles/setup.ts`
- Modify: `apps/web/tools/browser/shim/sync.js`, `sync.html`
- Test: `apps/web/tools/browser/test/sync.test.mjs`

**Interfaces:**
- Produces: `isHandheldDevice(target = globalThis): boolean` exported from `sync.js`.
- Produces: `parseSyncParams(search, { handheld = false } = {})`, `isPlayOnMobileEntry(search, { handheld = false } = {})`.
- Handheld `parseSyncParams` always returns `mode: "receive"`; setup link rewrite sets href `/shim/sync.html?mode=receive`, text `Receive files from a computer`.

Steps:
- [ ] Add sync tests for `isHandheldDevice`, handheld coercion of `?mode=send` and `?from=play`, desktop unchanged.
- [ ] Implement helpers and DOM forcing (hide tabs + send panel, never auto-start send).
- [ ] `setup.ts` call `prepareSyncLink()` from `start()`; rewrite injected link on handheld.
- [ ] Bump sync.js cache-bust query in `sync.html` if present and adjust tests.
- [ ] Run `node --test tools/browser/test/sync.test.mjs`.

### Task 3: Signaling core protocol and room lifecycle

**Files:**
- Modify: `apps/server/src/signaling-core.mjs` (copy to `apps/web/tools/browser/lib/signaling-core.mjs`)
- Modify: `apps/server/src/signaling.ts`, `apps/web/tools/browser/lib/signaling-dev.mjs`
- Test: `apps/server/test/signaling.test.ts`, `apps/web/tools/browser/test/signaling-core.test.mjs`

**Interfaces:**
- `PROTOCOL_TYPES` adds `PING`, `PONG`, `LEAVE`, `REATTACH`, `ROOM_REATTACHED`, `PEER_DETACHED`, `PEER_ATTACHED`.
- `createRooms` options add `detachGraceMs = DETACH_GRACE_MS (30000)`, `maxAgeMs = MAX_ROOM_AGE_MS (1800000)`, `token = () => randomBytes(16).toString("hex")`.
- `create` returns `{ roomId, expiresAt, token }`; `join` returns `{ roomId, sender, receiver, expiresAt, token }`.
- `rooms.ping(socket) -> { roomId, expiresAt } | { error }`.
- `rooms.detach(socket) -> { detached: true, roomId, role, peer, dropped, expiresAt } | null`.
- `rooms.reattach(roomId, token, socket) -> { roomId, role, peerAttached, expiresAt, previous } | { error }`.
- `relay` errors `peer_offline` when joined target is detached; touches expiry only when both attached.
- Hosts send tokens/notices and call `detach` on socket close; explicit `LEAVE` calls `leave`.

Steps:
- [ ] Update core tests: token snapshots, sliding TTL/ping, 30-min cap, detach grace, reattach, leave drops, peer_offline, protocol types.
- [ ] Implement core changes and copy byte-identical mirror.
- [ ] Update both hosts identically.
- [ ] Run `bun --cwd=apps/server test test/signaling.test.ts`, `node --test apps/web/tools/browser/test/signaling-core.test.mjs`, and parity check.

### Task 4: Signaling client reconnect, keepalive and queue

**Files:**
- Modify: `apps/web/tools/browser/shim/asset-sync.js`
- Test: `apps/web/tools/browser/test/asset-sync.test.mjs`

**Interfaces:**
- Constants: `PING_INTERVAL_MS = 20000`, `RECONNECT_DELAYS_MS = [500, 1000, 2000, 4000, 8000]`.
- `connectSignaling` stores `{roomId, token, role}` on create/join; sends `PING` every 20 s; reconnects + `REATTACH` with backoff; queues `signal()` while reconnecting; flushes on `ROOM_REATTACHED`/`PEER_ATTACHED`; emits `SIGNALING_RECONNECTING` / `SIGNALING_RECONNECTED`; explicit `close()` sends `LEAVE` then closes and emits local `CLOSE`.

Steps:
- [ ] Extend fake hub with tokens, LEAVE, PING, REATTACH support; add test that drops socket and reattaches without emitting CLOSE, queues a signal, flushes after PEER_ATTACHED; test invalid token emits CLOSE.
- [ ] Implement client changes; keep existing close behavior tests green.
- [ ] Run asset-sync tests.

### Task 5: Sender/receiver recovery, ACK/stall and LAN retry gate

**Files:**
- Modify: `apps/web/tools/browser/shim/asset-sync.js`
- Test: `apps/web/tools/browser/test/asset-sync.test.mjs`

**Interfaces:**
- Constants: `CONNECT_TIMEOUT_MS = 20000`, `DISCONNECT_GRACE_MS = 5000`, `RECOVERY_BUDGET_MS = 60000`, `STALL_TIMEOUT_MS = 15000`, `ACK_INTERVAL_MS = 250`.
- `sendAssets` opts add `control` object with populated `requestRetry()`, `denyRetry(reason)`; `recoveryBudgetMs`.
- `receiveAssets` opts add `waitForRetry` boolean, `recoveryBudgetMs`.
- Progress events: `{type:"state", state:"reconnecting", reason, attempt}`, `{type:"state", state:"awaiting-retry", reason}`, `{type:"state", state:"connected"|"ready"}` reset UI.
- Offers/answers/candidates include `gen`; receiver sends `ACK {offset}` on DataChannel.

Steps:
- [ ] Update tuning test constant expectations; add tests for disconnect grace, mid-transfer channel drop rebuild + resume offset (sent bytes do not restart at 0), stale gen ignored, stall ACK timeout triggers recovery, initial timeout waits for control.requestRetry then connects after mic-granted retry, control.denyRetry falls back, receiver waitForRetry initial timeout stays listening and accepts new offer.
- [ ] Implement sender/receiver recovery, generation filtering, ACK/stall, control gate.
- [ ] Run asset-sync tests.

### Task 6: Sync page LAN retry UI and reconnecting copy

**Files:**
- Modify: `apps/web/tools/browser/shim/sync.js`, `sync.html`
- Test: `apps/web/tools/browser/test/sync.test.mjs`

Steps:
- [ ] Add `#lan-retry` button to send panel (hidden); wire click to getUserMedia audio (stop tracks immediately), then `control.requestRetry()`; denial calls `control.denyRetry("lan-denied")`.
- [ ] Handle progress states `awaiting-retry`, `reconnecting`, `connected/ready`, `fallback`; show/hide button/warnings and receiver fallback notes.
- [ ] Pass `control` to sendAssets and `waitForRetry: true` to receiveAssets.
- [ ] Add source/DOM-level tests; run sync tests.

### Task 6b: Auto landscape on phone play page

- [x] `shim/touch.js` `autoLandscape` called from `installTouch` on play pages; requests fullscreen + `screen.orientation.lock("landscape")` on first tap; test in `touch.test.mjs`.

### Task 7: Docs, translations, parity and full verification

**Files:**
- Modify: `apps/web/docs/reference/code-map.md`, root/tools READMEs affected, `apps/web/src/game/lang/{ko,zh,zh-TW}.json` if game text changed.
- Test: full focused suites.

Steps:
- [ ] Document handheld gating and resilience in living docs; add code-map line for `src/game/device.ts`.
- [ ] Run `cd apps/web && npx tsc && npx tsc -p online`, `node --test tools/browser/test/*.test.mjs`, focused vitest, `bun --cwd=apps/server run typecheck && bun --cwd=apps/server test`, `bun run check:sync`.
- [ ] `node tools/docs.ts check` and fix affected docs.

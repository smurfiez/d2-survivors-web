# Mobile Gating and WebRTC Resilience Design

## Intent

On phones and in the Android APK shell:

- The title menu must not offer **PLAY ON MOBILE**.
- Asset transfer must be receive-only: only a desktop app or desktop browser
  installation can be the WebRTC sender.

WebRTC asset sync must stop failing on the common cases: same-Wi-Fi transfers
that never connect because desktop Chrome emits mDNS host candidates Android
cannot resolve, and transfers that drop mid-stream and force a brand new code.

## Goals

- Phone/APK: no PLAY ON MOBILE menu stone; setup/sync page never offers Send.
- Desktop: Send and Receive stay; Send keeps the QR flow.
- Connect deadline 20 s (8 s UI hint), disconnected grace 5 s.
- Signaling room survives the whole transfer with sliding TTL, detach grace and
  token reattach; WebSocket reconnects and queues signals.
- Mid-transfer drops rebuild the peer connection in the same room; the
  receiver resumes from its staging offset without resending bytes.
- Optional LAN retry: if STUN-only connection never connects, the desktop
  sender gets a "Try local network connection" button that requests mic
  permission (raw LAN host candidates) and retries. No mic prompt otherwise.

## Non-goals

- No TURN relay and no cross-network guarantee.
- No durable resume across a page reload or APK process kill.
- Phone gating is UI, not a server-side security boundary.

## Phone gating

- Shared rule (`isHandheld` in game source and shim): `__d2sAndroid` present OR
  mobile UA (`Android|iPhone|iPad|iPod`) OR coarse pointer with no fine pointer.
- `src/game/frontend/screens.ts` drops the PLAY ON MOBILE stone on handhelds;
  `tools/browser/lib/transform.mjs` `addPlayOnMobileButton` injects the same
  runtime check for vendored assets.
- Setup page: handheld rewrites the injected sync link to
  `/shim/sync.html?mode=receive`, copy "Receive files from a computer".
- `shim/sync.js`: handheld forces receive mode for every query string; hides
  mode tabs and send panel; no send room or mic prompt ever starts on a phone.
- Desktop setup link and Send/Receive tabs stay.

## WebRTC resilience

- `CONNECT_TIMEOUT_MS = 20000`, `DISCONNECT_GRACE_MS = 5000`,
  `RECOVERY_BUDGET_MS = 60000`, `STALL_TIMEOUT_MS = 15000`,
  `ACK_INTERVAL_MS = 250`, `PING_INTERVAL_MS = 20000`.
- STUN servers stay as fallback; all candidates accepted.
- Signaling core (server and byte-identical web mirror):
  - `ROOM_CREATED`/`PEER_JOINED` carry per-peer reattach tokens.
  - New messages `PING`, `LEAVE`, `REATTACH`, and host notices `PONG`,
    `ROOM_REATTACHED`, `PEER_DETACHED`, `PEER_ATTACHED`.
  - Waiting rooms expire after 120 s from create. Once a peer has joined,
    `PING`/relay touches slide `expiresAt` up to a 30-minute cap.
  - Unexpected socket close detaches that peer and caps room expiry to 30 s
    grace; explicit `LEAVE` or explicit `leave(socket)` drops the room.
  - `REATTACH {roomId, token}` rebinds a socket; relay to a detached peer
    errors `peer_offline`.
- `connectSignaling`: keeps the socket open through the transfer, sends PING
  every 20 s, reconnects with reattach token and backoff while a room session
  exists, queues signals while reconnecting, flushes on `ROOM_REATTACHED` /
  `PEER_ATTACHED`. Explicit `close()` still emits local `CLOSE`.
- `sendAssets`:
  - Offers/answers/candidates carry `gen`; stale generations are ignored.
  - Initial connect failure with a `control` object enters `awaiting-retry`
    and waits for `control.requestRetry()`; `control.denyRetry(reason)` ends in
    the normal manual fallback. Without `control`, behaviour stays fallback.
  - Mid-transfer failure (failed/disconnected past grace/channel close/stall)
    tears down streams, emits `reconnecting`, retries with backoff inside the
    60 s budget, and reuses the exported pack.
  - Receiver `ACK {offset}` messages reset the stall timer.
- `receiveAssets`:
  - Keeps one staging store/worker across attempts; new offer generations
    reset per-attempt stream tracking and send `RESUME` from `nextOffset`.
  - Initial failure with `waitForRetry: true` emits `awaiting-retry` and keeps
    listening; mid-transfer failure emits `reconnecting` and waits for a new
    offer inside the recovery budget.
- Sync page shows `Connection dropped — reconnecting…`, the LAN retry button
  on the sender after STUN failure (getUserMedia audio then stop tracks), and
  hides the button on fallback/success.

## Phone landscape

- The PWA manifest already asks for `orientation: "landscape"`; the Android
  APK manifest is `sensorLandscape`.
- `shim/touch.js` `autoLandscape(doc)` runs on play pages: tries an immediate
  orientation lock (installed PWA), otherwise on the first pointer gesture
  requests fullscreen and locks `landscape`. Browsers that refuse keep the CSS
  rotate hint.

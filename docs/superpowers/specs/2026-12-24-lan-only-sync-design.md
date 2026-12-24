# LAN-Only Asset Sync (Client-Side ICE) Design

## Intent

Asset sync over the QR/pairing flow should only work between devices on the same local network. If a user shares a pairing link or code with someone outside their LAN, the remote peer must not be able to receive the asset pack. Cross-network attempts fall back to the existing Download `.zip` / Import `.zip` flow.

## Size

Small client-only change: `tools/browser/shim/asset-sync.js`, sync page copy, tests and docs. No signaling-server or pack-format changes.

## Approaches considered

1. **Client-side LAN-only ICE (chosen).** Remove STUN/TURN and accept only private-LAN/mDNS host candidates. Works without a server deploy and stops internet peers from forming a WebRTC data path even when they have the code.
2. **Server same-public-IP join check.** Adds defense in depth, but requires changing and deploying the separate private signaling server; not needed for the chosen scope.
3. **Remove pairing; ZIP-only.** Strongest and simplest, but removes the QR/LAN transfer convenience the user wants to keep.

## Design

- Set WebRTC `iceServers` to an empty list; no STUN or TURN servers are contacted, so only host candidates are gathered.
- Add pure helpers exported from `asset-sync.js`:
  - `isLanAddress(address)`: true for IPv4 RFC1918 (`10/8`, `172.16/12`, `192.168/16`), loopback (`127/8`), link-local (`169.254/16`), IPv6 loopback (`::1`), IPv6 ULA (`fc00::/7`), IPv6 link-local (`fe80::/10`), IPv4-mapped private equivalents, and `.local` mDNS hostnames. False for public addresses and malformed input.
  - `isLanCandidate(candidate)`: accepts a candidate object or string; true only for `typ host` candidates whose address passes `isLanAddress`.
  - `lanOnlySdp(sdp)`: removes `a=candidate:` lines that are not LAN candidates, preserving all other SDP lines.
- Outgoing path (sender and receiver): drop non-LAN local `onicecandidate` events before signaling; send sanitized SDP via `lanOnlySdp` for offers and answers.
- Incoming path (sender and receiver): sanitize incoming offer/answer SDP with `lanOnlySdp`; ignore non-LAN remote candidates before queueing/adding (including early candidates).
- The signaling relay stays as-is: it may still exchange SDP/candidates for a guessed code, but no off-LAN data path can form, and no asset bytes are sent until the DataChannel connects. The existing 8-second connect timeout shows the normal `.zip` fallback.
- Update sync page copy (default and Play on Mobile views, waiting/fallback hints) to say both devices must be on the same Wi-Fi/local network and mention guest Wi-Fi/client isolation/VPN as blockers.
- Update root and `tools/browser/README.md` sync docs: no STUN/TURN, LAN-only candidates, cross-network fallback to `.zip`.

## Android Chrome mDNS note (added during K40 verification)

Desktop Chrome obfuscates host ICE candidates as mDNS `.local` names unless the
origin has microphone/camera permission, and Android Chrome has no mDNS resolver
so real LAN transfers to Android fail with mDNS-only candidates. The sender
therefore shows a **Start transfer** gate and asks for `{ audio: true }` via
`getUserMedia` on click, immediately stops the tracks, then creates the room;
Chrome then signals raw private LAN host candidates. Permission is optional:
denial keeps the old mDNS path / `.zip` fallback. `sync.html` and `sync.js`
cache-bust their module URLs (`?v=4`) because the custom domain caches shim JS.

## Trade-offs and non-goals

- Transfers across different networks no longer work; that is the goal.
- Guest Wi-Fi/client isolation, VPNs, or IPv6-only LANs with global addresses can also block LAN transfers; users fall back to `.zip`.
- Anyone on the same LAN who obtains the code can still receive the pack; LAN membership is the trust boundary.
- No private-server changes, no signaling protocol changes, no removal of the QR flow.

## Verification

- Unit tests for `isLanAddress`, `isLanCandidate`, and `lanOnlySdp` (private/loopback/link-local/ULA/mDNS accepted; public, `srflx`, `prflx`, `relay` rejected).
- Fake-RTC integration tests: peer connections are created with `iceServers: []`; non-LAN emitted candidates are not signaled; non-LAN remote candidates are not added; offer/answer SDPs are stripped of non-LAN candidates.
- Sync page copy checks updated; full `node --test tools/browser/test/` suite green.
- Build/deploy production and verify the sync sender/receiver code served live uses the empty ICE config and LAN filtering.

# Play on Mobile Menu + Always-On Replay Check (Design)

## Intent

- Add **PLAY ON MOBILE** to the title menu directly under **PLAY ONLINE** / **PLAY OFFLINE**.
- The button launches a focused QR setup page: the phone scans the QR, receives the existing asset pack over P2P, gets the Add to Home Screen steps and opens the game.
- Remove **Help → Game Options → HELP CHECK RUNS**; replay verification is always on in the browser port.
- Fix **Help → Game Options → GAME FILES** so it opens the setup page at `/setup.html` instead of the broken `/play/setup.html`.

## Size

Small change. Static client only; no server, signaling, pack-format or mobile-receive changes.

## Approaches considered

1. **Focused QR page (chosen).** Reuse the existing send flow in `shim/sync.html` with a dedicated Play on Mobile presentation (`from=play`): QR, 6-character code and link first, send progress, `.zip` fallback, Back to the game.
2. **In-game modal overlay.** Embed the sync view over the title menu. Stays in the menu, but adds an overlay layer while the game keeps rendering behind it.
3. **Existing sync page as-is.** Open `/shim/sync.html?mode=send` with no presentation changes. Least work, but shows the generic Transfer Assets page and Send/Receive tabs.

## Design

### Menu button

- An anchor-checked serve/build transform on the `screens-*` asset adds `PLAY ON MOBILE` after `PLAY OFFLINE` (and after `PLAY` when online is unavailable), wired to `nav.mobile`.
- A transform on the `Game-*` asset adds `nav.mobile`: flush saves via `lang_g(...)` and navigate to `/shim/sync.html?mode=send&from=play`.
- The transform layer tracks all required game patches. `build-web` and `serve.mjs` startup fail loudly if the game build moves any anchor or expected chunk is missing.

### Focused QR page

- `sync.js` treats `from=play` in send mode as the Play on Mobile entry: update the document title/heading/copy, hide the Send/Receive tabs, show a **Back to the game** link (to `/play/`), and keep the send flow unchanged.
- The existing sender creates a signaling room, draws the QR for `${origin}/?sync=<roomId>`, shows the 6-character code, share link, progress and `.zip` fallback.
- The scanning phone follows the existing path: `boot.js` routes `?sync=` to `/shim/sync.html`, the pack is received and activated, Add to Home Screen steps appear, then **Open D2 Survivors** goes to `/play/`.

### Always-on replay check

- Hide the `HELP CHECK RUNS` row via the `screens-*` transform. The Help menu already recomputes option spacing from the remaining rows.
- In the browser bridge (`shim/bridge-app.js`), normalize the replay state with `on: true` so a stale `d2s-help-replays = "0"` in localStorage cannot disable checks.

### Game Files link

- Replace relative `new URL(\`setup.html...\`, document.baseURI)` resolution with absolute `/setup.html` (preserving `?use=hosted` where present) in the `screens-*` click handler and the `Game-*` navigation helpers.
- Keep `/setup.html` rather than `/setup/`: the setup bundle detects the browser setup page with `/\/setup\.html$/`, and the dev harness plus Pages both serve that URL.

## Non-goals

- No new server endpoints, no P2P or signaling changes.
- No changes to the mobile receive flow or Add to Home Screen steps.
- No localization work beyond the new English menu label (matching the existing hardcoded menu labels).
- No way to disable replay checking from the UI.

## Verification

- Unit tests: menu button insertion and no-online branch, Help row removal, setup-link rewrite, missing-anchor failures, build-web output/fail-loud, serve transforms, sync Play on Mobile entry detection and page wiring, bridge forcing `on: true`.
- Browser check against the deminified tree: title menu shows PLAY ON MOBILE; clicking opens the focused sync page with QR canvas, code and Back link; Help has no CHECK RUNS row; GAME FILES reaches `/setup.html` with 200.

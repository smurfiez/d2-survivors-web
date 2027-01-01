# Android APK on the site

## Intent

The Android APK shell is built and signed (`app-release.apk`, v1.0.0), but the website offers only
desktop installers. The site should offer the Android APK on the landing and `/download/` page,
and give Android visitors the APK on the main download button instead of the Windows installer.

## Goals

- Host the signed APK beside the site at `/download/D2Survivors-android.apk`.
- Landing: Android link under “Also for”; the main button switches to “Get Android app” for
  Android user agents.
- `/download/` page: Android button in the builds row and an “On Android” install section.
- FAQ platforms answer names Android.
- Player-text policy test permits the Android app label while still banning phone/tablet/mobile
  wording elsewhere.
- Tests cover the Android detection, links, APK presence and policy.

## Non-goals

- No Android GitHub release, tag, or self-update feed changes.
- No APK build or signing changes.
- No changes to desktop release links.

## Approaches

1. Host the APK on the site under `public/download/` (picked). Works immediately, keeps desktop
   `/releases/latest` links untouched, and updates by replacing the asset.
2. Publish an `android/v*` GitHub Release (rejected). No release exists yet, and a non-prerelease
   would take over `/releases/latest/download/` and break desktop links.

## Design

- `apps/web/public/download/D2Survivors-android.apk` is a copy of the signed release APK.
- `src/landing/downloads.ts` exports `ANDROID_APK = 'download/D2Survivors-android.apk'` and
  `isAndroid(userAgent)`.
- `index.html` adds an Android APK link in `.also-for`; `home.ts` points the main `#app` button to
  the APK for Android UAs and localizes “Get Android app” (EN/KO).
- `public/download/index.html` adds the Android builds-row entry and an “On Android” section.
- `faq.ts` platforms Q&A mentions the Android APK.
- Tests: `landingDownloads.test.ts` (Android detection, links, asset exists),
  `noPhonesInPlayerText.test.ts` (Android allowed, other device words still banned),
  `landing.test.ts` / `notices.test.ts` remain valid.
- `docs/reference/code-map.md` updates the `downloads.ts` and `home.ts` lines.

## Constraints

- APK is already signed (`CN=D2 Survivors`) and version 1.0.0; do not rebuild or commit secrets.
- No git commits unless asked.
- Keep relative links so staging and preview builds resolve to their own host.

# Android APK on the Site Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the signed Android release APK on the site with landing and `/download/` links, Android-aware main download button, and tests.

**Architecture:** The APK lives in the Vite public tree at `/download/D2Survivors-android.apk`. `downloads.ts` exports the path and Android UA detection; the landing uses it for the main button and extra link, while the plain `/download/` page links the same asset with static HTML and install copy.

**Tech Stack:** Vite, TypeScript, Vitest, plain HTML/CSS.

**Spec:** `apps/web/docs/superpowers/specs/2027-01-01-android-apk-site-design.md`

## Global Constraints

- Do not rebuild or re-sign the APK; copy the signed v1.0.0 `app-release.apk` from the old repo build output.
- Do not touch desktop `/releases/latest/download/...` links.
- Do not commit or push unless the operator asks.
- Player text: allow “Android” for the app label; phone/smartphone/iPhone/iPad/mobile wording remains banned.
- New/edited copy needs Korean as well as English.

## Review Focus

- Android user agents must get the Android APK on the main button, not the Windows installer.
- iOS/desktop user agents must keep their existing desktop button.
- The APK must be reachable from a built site at `/download/D2Survivors-android.apk`.
- Language toggling on Android must keep the Android button label and not revert to desktop copy.
- The no-phones test must not stop catching other device words after allowing Android.

---

### Task 1: Landing Android download and APK asset

**Files:**
- Create: `apps/web/public/download/D2Survivors-android.apk`
- Modify: `apps/web/src/landing/downloads.ts`
- Modify: `apps/web/src/landing/home.ts`
- Modify: `apps/web/index.html`
- Test: `apps/web/tests/landingDownloads.test.ts`

**Interfaces:**
- Produces: `ANDROID_APK: string` (site-root relative `download/D2Survivors-android.apk`), `isAndroid(userAgent: string): boolean`.

- [ ] **Step 1: Write failing tests** in `tests/landingDownloads.test.ts`
  - `isAndroid('Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36')` is true; Mac/Windows/Linux desktop and iOS UAs are false.
  - `existsSync(`${root}public/${ANDROID_APK}`)` is true.
  - Landing contains `href="./${ANDROID_APK}"` with `download` and label `Android APK`.
  - Landing contains the `appAndroid` EN/KO lines in `src/landing/home.ts` and `home.ts` switches the app button href for Android.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `cd apps/web && npx vitest run tests/landingDownloads.test.ts`
  - Expected: FAIL on missing `ANDROID_APK`, `isAndroid`, file and links.

- [ ] **Step 3: Implement**
  - Copy the signed v1.0.0 release APK from the old repo's Android build output (`tools/android/app/build/outputs/apk/release/app-release.apk`) to `apps/web/public/download/D2Survivors-android.apk`.
  - In `downloads.ts` export `ANDROID_APK = 'download/D2Survivors-android.apk'` and
    `isAndroid(userAgent: string): boolean` (`/\bAndroid\b/i.test(userAgent)`).
  - In `index.html`, add `<a data-os="android" href="./download/D2Survivors-android.apk" download>Android APK</a>`
    in `.also-for`.
  - In `home.ts`, add `appAndroid: 'Get Android app'` / `'Android 앱 받기'`; when `isAndroid(navigator.userAgent)`,
    set `app.href = './' + ANDROID_APK`, switch the label's `data-t` to `appAndroid`, and keep `#app-os` showing
    `Android` across language changes. Hide only the matching desktop OS link; on Android hide the extra Android
    link but leave desktop alternatives visible.

- [ ] **Step 4: Run tests**
  - Run: `cd apps/web && npx vitest run tests/landingDownloads.test.ts tests/landing.test.ts`
  - Expected: PASS.

### Task 2: `/download/` page, FAQ, policy test and docs

**Files:**
- Modify: `apps/web/public/download/index.html`
- Modify: `apps/web/src/landing/faq.ts`
- Modify: `apps/web/tests/noPhonesInPlayerText.test.ts`
- Modify: `apps/web/docs/reference/code-map.md`
- Test: `apps/web/tests/landingDownloads.test.ts`, `apps/web/tests/noPhonesInPlayerText.test.ts`, `apps/web/tests/notices.test.ts`

**Interfaces:**
- Consumes: `ANDROID_APK` filename from Task 1.

- [ ] **Step 1: Write failing assertions**
  - In `landingDownloads.test.ts`, assert `/download/` page contains `href="./D2Survivors-android.apk" download`,
    an `Android` build button, and an `On Android` / `Android에서` install section.
  - Assert FAQ `platforms` EN/KO answers mention Android.
  - Keep `noPhonesInPlayerText.test.ts` as the guard; after implementation it must pass with Android allowed.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `cd apps/web && npx vitest run tests/landingDownloads.test.ts`
  - Expected: FAIL on missing download page/FAQ strings.

- [ ] **Step 3: Implement**
  - In `public/download/index.html`: add Android link to `.builds`, and an `<h2>On Android / Android에서</h2>`
    section explaining opening the downloaded APK and allowing installation from the browser.
  - In `faq.ts` `platforms`: mention the Android APK in EN and KO.
  - In `noPhonesInPlayerText.test.ts`: narrow the `DEVICE` regex from `android` to not match the Android app label,
    keeping phone/mobile/iPhone/iPad/tablet copy banned. Update the header comment to say the Android app is the
    exception.
  - In `code-map.md`: update `downloads.ts` (Android APK + `isAndroid`) and `home.ts` (Android-aware button) lines.

- [ ] **Step 4: Run tests and build check**
  - Run: `cd apps/web && npx vitest run tests/landingDownloads.test.ts tests/landing.test.ts tests/noPhonesInPlayerText.test.ts tests/notices.test.ts tests/softwareHint.test.ts`
  - Run: `cd apps/web && npx tsc --noEmit`
  - Run: `cd apps/web && npx vite build --outDir /tmp/d2s-android-build` (confirm `/tmp/d2s-android-build/download/D2Survivors-android.apk` exists; remove temp build after).
  - Expected: all PASS, typecheck clean, APK present in built output.

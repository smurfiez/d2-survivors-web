// StormLib's WASM build has no types: the tests that open an install's MPQs (tests/gameTables.test.ts) reach it through tools/mpq.ts, as desktop/shims.d.ts declares it for the desktop app.
declare module '@wowserhq/stormjs';

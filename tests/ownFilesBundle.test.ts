// The website's own-files import (HOR-491): its service worker and extraction workers bundle as classic scripts
// (tools/web/build.ts, esbuild's iife), which hold no top-level await. The Warlock's part (HOR-4429) once reached
// warlockInstalled.ts's through warlockColors.ts and broke the lane's bundle; tsc and the other tests never build it.
import { expect, test } from 'vitest';
import { buildOwnFiles } from '../tools/web/build.ts';

test("the website's extraction workers bundle", { timeout: 120_000 }, async () => {
  const { files } = await buildOwnFiles(process.cwd(), { minify: false });
  for (const name of ['sw.js', 'import/worker.js', 'import/lane.js']) expect(files[name]?.length, name).toBeGreaterThan(1000);
});

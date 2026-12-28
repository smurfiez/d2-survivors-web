// The headless harness's fetch (tools/harness/headless/env.ts) hands out real Blobs, as a browser does: sprites.ts
// fetchBlob passes the response's blob on, and a monster's sheets index is read with its text() (HOR-698). A blob
// without text() failed every look's sheets in Node, so monsters fought without their animations' timings and the
// matrix's fresh Normal runs died in Act I.
import { describe, expect, test } from 'vitest';
import { installEnv } from '../tools/harness/headless/env.ts';
import { fetchBlob } from '../src/game/sprites.ts';

describe('the headless fetch', () => {
  test('a file comes back as a Blob that fetchBlob passes on and text() reads', async () => {
    installEnv({ root: process.cwd(), url: 'http://localhost/' });
    const blob = await fetchBlob('./manifest.json', 30_000);
    expect(blob).toBeInstanceOf(Blob);
    expect(JSON.parse(await blob.text()).name).toBeTruthy();
  });
});

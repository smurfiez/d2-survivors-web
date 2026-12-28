// vitest's globalSetup (vite.config.ts): before the tests, the d2s- temp folders a run before left behind and a few hours
// old swept from $TMPDIR (HOR-8073, tools/tempDir.ts sweepTemp). A test killed mid-run, or a worker that never reached its
// afterAll, left its folder there; 21 GB of them were found on 16 Nov.
import { sweepTemp } from '../tools/tempDir.ts';

export default function setup() {
  sweepTemp();
}

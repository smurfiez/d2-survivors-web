// HOR-3572: a save carried between the desktop app and the website didn't always load. The app updates through its own
// feed and can stand a build or two behind the site, and every build since 20261025.1 writes save version 13, so an
// older build couldn't tell a newer build's code from its own: a part it couldn't read refused the code as one
// "D2 Survivors can't use", or left a hero's bank behind (HOR-871) and brought her in at level 1, and a refusal told
// the app to reload a page it has none of. A code now carries the build that made it (meta.ts saveCode, `build`).
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import { loadSave, readSaveCode, saveCode, type Save } from '../src/game/meta.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { sealedJson } from '../src/game/saveSeal.ts';

const NEWER = '20261027.1 ·0a1b2c3d';
const HERE = '20261026.4 ·d65ccd41';

/** A bank for `cls` at `level` in Hell, as a save holds one. */
function bank(cls: ClassName, level: number): SavedRun {
  return {
    version: 1,
    cls,
    difficulty: 'hell',
    act: 5,
    time: 1800,
    run: { xp: 0, level, pendingLevelUps: 0, pendingChests: [], buildFullAt: null, continuedAt: 900, pastBaal: 2 },
    build: { level, skills: [], passives: {}, banished: [], attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, trees: [0, 0, 0], rerolls: 2, skips: 2, banishes: 2, history: Array.from({ length: level - 1 }, () => 'level') },
    hero: { revives: 0 },
    world: { kills: 0, belt: null },
  };
}

/** A save whose Amazon stands at level 90 in Hell. */
function amazonSave(): Save {
  const save = loadSave('amazon');
  save.unlocked = { amazon: 'hell' };
  save.heroes = { amazon: { kept: bank('amazon', 90) } };
  return save;
}

/** A code's JSON, as saveCode deflated it. */
async function codeJson(code: string): Promise<Record<string, unknown>> {
  const bytes = Uint8Array.from(atob(code.slice('D2S1:'.length).replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
  return JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).text());
}

/** A code holding `json`, sealed as the game seals one: what a build that wrote `json` would have made. */
async function codeOf(json: Record<string, unknown>): Promise<string> {
  const { seal: _, ...rest } = json;
  const bytes = new Uint8Array(await new Response(new Blob([sealedJson(rest)]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  return `D2S1:${btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
}

/** `save`'s code from build `from`, its Amazon's bank holding a skill only that build has. */
async function withNewSkill(save: Save, from: string) {
  const json = await codeJson(await saveCode(save, from));
  const heroes = json.heroes as Record<string, { kept: SavedRun }>;
  heroes.amazon.kept.build.skills = [{ id: 'skyfallVolley', level: 1, cooldown: 0 } as never];
  return codeOf(json);
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('a save code says the build that made it (HOR-3572)', () => {
  test('it carries the build, and any build reads it back as it was', async () => {
    const code = await saveCode(amazonSave(), HERE);
    expect((await codeJson(code)).build).toBe(HERE);
    const read = await readSaveCode(code, HERE);
    expect(read).not.toHaveProperty('newer');
    expect('save' in read && read.save.heroes?.amazon?.kept?.run.level).toBe(90);
  });

  test('a newer build\'s code this build reads whole comes in, and SAVES is told which build it came from', async () => {
    const read = await readSaveCode(await saveCode(amazonSave(), NEWER), HERE);
    expect('save' in read && read.save.heroes?.amazon?.kept?.run.level).toBe(90);
    expect(read).toHaveProperty('newer', '20261027.1');
  });

  test("a newer build's hero this build can't read refuses the code, by name, never her at level 1", async () => {
    const read = await readSaveCode(await withNewSkill(amazonSave(), NEWER), HERE);
    expect(read).toEqual({ error: 'That code comes from build 20261027.1, newer than this one (20261026.4). Reload this page to update, then try again.' });
  });

  test('so does any part a newer build wrote that this one refuses, in place of "no save D2 Survivors can use"', async () => {
    const json = await codeJson(await saveCode(amazonSave(), NEWER));
    (json.heroes as Record<string, Record<string, unknown>>).amazon.relic = 1;
    expect(await readSaveCode(await codeOf(json), HERE)).toEqual({ error: 'That code comes from build 20261027.1, newer than this one (20261026.4). Reload this page to update, then try again.' });
    // From this build or an older one, it's what it was.
    json.build = HERE;
    expect(await readSaveCode(await codeOf(json), HERE)).toEqual({ error: "That code doesn't hold a save D2 Survivors can use." });
  });

  test("an older build's code, or one with no build, leaves a part it can't read behind as before (HOR-871)", async () => {
    for (const from of ['20261025.1 ·7dfb6e0c', HERE]) {
      const read = await readSaveCode(await withNewSkill(amazonSave(), from), HERE);
      expect('save' in read && read.save.heroes?.amazon).toBeUndefined();
      expect(read).not.toHaveProperty('newer');
    }
    const json = await codeJson(await withNewSkill(amazonSave(), NEWER));
    delete json.build;
    expect('save' in (await readSaveCode(await codeOf(json), HERE))).toBe(true);
  });

  test('a dev build is never older or newer: the tests and a dev server read every code', async () => {
    expect(await readSaveCode(await saveCode(amazonSave(), NEWER), 'dev ·0a1b2c3+')).not.toHaveProperty('newer');
    expect(await readSaveCode(await saveCode(amazonSave(), 'dev ·0a1b2c3'), HERE)).not.toHaveProperty('newer');
  });

  test('in the desktop app it says to update the app, which no page reload does', async () => {
    vi.stubGlobal('location', { protocol: 'app:' });
    expect(await readSaveCode(await withNewSkill(amazonSave(), NEWER), HERE)).toEqual({ error: 'That code comes from build 20261027.1, newer than this one (20261026.4). Update the app, then try again.' });
    expect(await readSaveCode('D2S2:eJzLSM3JyQcABiwCFQ', HERE)).toEqual({ error: 'That code comes from a newer version of D2 Survivors. Update the app, then try again.' });
    const json = await codeJson(await saveCode(amazonSave(), HERE));
    json.version = 99;
    delete json.build;
    expect(await readSaveCode(await codeOf(json), HERE)).toEqual({ error: 'That code comes from a newer version of D2 Survivors. Update the app, then try again.' });
  });
});

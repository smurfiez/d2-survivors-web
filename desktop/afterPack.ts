// electron-builder's afterPack hook (desktop/electron-builder.json, HOR-2866): the packed app.asar's SHA-256 written
// beside it as app.asar.sha256, before the app is signed, for the app's own check as it starts (asarIntegrity.ts).
// electron-builder imports it as it packs each platform; Node strips its types.
import { createReadStream, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HASH_FILE, sha256File } from './asarIntegrity.ts';

/** What the hook gets of electron-builder's context: where the app went, its platform and its name. */
interface PackContext {
  appOutDir: string;
  electronPlatformName: string;
  packager: { appInfo: { productFilename: string } };
}

/** The app's resources folder: inside the .app on a Mac, `resources` beside the executable elsewhere. */
export function resourcesOf(context: PackContext) {
  return context.electronPlatformName === 'darwin' || context.electronPlatformName === 'mas'
    ? join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, 'Contents', 'Resources')
    : join(context.appOutDir, 'resources');
}

export default async function afterPack(context: PackContext) {
  const resources = resourcesOf(context);
  const asar = join(resources, 'app.asar');
  if (!existsSync(asar)) throw new Error(`afterPack: no app.asar in ${resources}`);
  writeFileSync(join(resources, HASH_FILE), `${await sha256File(asar, { createReadStream })}\n`);
}

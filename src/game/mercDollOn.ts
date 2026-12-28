// A hireling's paper doll on a save (HOR-1682; HOR-7594: the one rule the game and the online server both run): his worn
// set there, what his type wears and where (mercGear.ts mercDoll), and his own Strength and Dexterity from D2's hirelings
// table (hirelings.json's rows, mercView.ts mercBase), which decide what of it works on him. A save action's step reads
// what he wears and where alone (saveActions.ts: fits, canWear, slotFor, displaced), never his Strength, Dexterity or
// level: unmet gear is worn, red and giving nothing, as in D2 (HOR-451's rule for him). So the game, at his level in the
// run under way (Game.ts mercDollOn), and the server, at the level its save says (serverRules.ts apply), change a save
// the same way, and the game's online copy hashes as the server's.
import type { ClassName } from './classes/kit.ts';
import { activeMerc, BUILT } from './hire.ts';
import type { HirelingsManifest } from './hirelingArt.ts';
import { mercDoll, mercOwner } from './mercGear.ts';
import { mercBase } from './mercView.ts';
import { nextMercLevel, type Equipped, type Save } from './meta.ts';
import type { GearOwner, PaperDoll } from './paperDoll.ts';

/**
 * `cls`'s hireling's doll on `save` (his worn set there) at his Strength and Dexterity, while he's `owner`; null with no
 * hireling of a built type fighting for `cls`, his type's rows not in `hirelings`, or another owner's doll asked. At
 * `level` where given (offline, the run's), else the level the save says he fights at next (nextMercLevel).
 */
export function hirelingDoll(save: Save, cls: ClassName, owner: GearOwner, hirelings: Pick<HirelingsManifest, 'types'> | null, level?: number): { worn: Equipped; doll: PaperDoll } | null {
  const merc = activeMerc(save, cls);
  const info = merc && hirelings?.types[merc.type];
  if (!merc || !info || !BUILT.includes(merc.type) || mercOwner(merc.type) !== owner) return null;
  const worn = (merc.record.worn ??= {}) as Equipped;
  return { worn, doll: mercDoll(owner, merc.type, worn, mercBase(info, level ?? nextMercLevel(save, cls, merc.type))) };
}

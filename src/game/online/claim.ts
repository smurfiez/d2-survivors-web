// Tyrael's wings and the golden glow carried over (HOR-7088; the design, section 10; the server's rules are
// online/src/claims.ts): at an account's first sign-in the game reads this device's offline saves, Softcore's and
// Hardcore's, as they're stored, and says what each earned, who it is and whether the game marks it edited. Only
// reads: the offline saves are never written here.
import type { ClassName } from '../classes/kit.ts';
import { lightProblem } from '../saveCheck.ts';
import { sealBroken } from '../saveSeal.ts';
import { saveKeys, type SaveMode } from '../saveMode.ts';

/** What the server is told of one offline save (online/src/claims.ts SaveClaim). */
export interface SaveClaim {
  mode: SaveMode;
  born: number;
  heroes: string[];
  wings: boolean;
  glow: ClassName[];
  edited: boolean;
}

const CLASS_LIST: readonly ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress', 'warlock'];
const HERO_ID = /^[A-Za-z0-9_-]{1,40}$/;
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * What one stored offline save earned, read from its JSON as stored: the wings (Tyrael's grant, `Save.light`, whose
 * record the rule check passes), the classes whose hero or retired hero wears the restart's glow, its birth and its
 * heroes' ids (`Save.climbs`), and whether the game marks it edited: its seal broken, the leaderboard's mark, a Hardcore
 * hero unranked as edited, or a light record no play gives. Null for nothing stored, or nothing earned.
 */
export function readClaim(raw: unknown, mode: SaveMode): SaveClaim | null {
  // A save COPY TO OFFLINE made (HOR-8632) is an online account's: what it earned is that account's already.
  if (!isRecord(raw) || raw.fromOnline === true) return null;
  const light = isRecord(raw.light) ? (raw.light as { shards?: number; wings?: boolean; worn?: Record<string, true> }) : undefined;
  const lightFault = light ? lightProblem({ light: light as never }) : null;
  const wings = light?.wings === true && light.shards === 10 && !lightFault;
  const heroes = isRecord(raw.heroes) ? raw.heroes : {};
  const retired = isRecord(raw.retired) ? raw.retired : {};
  const glow = CLASS_LIST.filter(
    (cls) => (isRecord(heroes[cls]) && heroes[cls].glow === true) || (Array.isArray(retired[cls]) && (retired[cls] as unknown[]).some((r) => isRecord(r) && r.glow === true)),
  );
  if (!wings && !glow.length) return null;
  const leaderboard = isRecord(raw.leaderboard) ? raw.leaderboard : {};
  const unranked = CLASS_LIST.some((cls) => isRecord(heroes[cls]) && heroes[cls].unranked === 'edited');
  const edited = sealBroken(raw) || leaderboard.edited === true || unranked || !!lightFault;
  const climbs = isRecord(raw.climbs) ? raw.climbs : {};
  const ids = Object.values(climbs).flatMap((climb) => (isRecord(climb) && typeof climb.hero === 'string' && HERO_ID.test(climb.hero) ? [climb.hero] : []));
  const born = typeof raw.born === 'number' && Number.isInteger(raw.born) && raw.born > 0 ? raw.born : 0;
  return { mode, born, heroes: [...new Set(ids)].sort(), wings, glow, edited };
}

/** This device's offline saves' claims, Softcore's and Hardcore's, read from storage; none where nothing was earned. */
export function deviceClaims(storage: Pick<Storage, 'getItem'> = localStorage): SaveClaim[] {
  const out: SaveClaim[] = [];
  for (const mode of ['softcore', 'hardcore'] as const) {
    try {
      const text = storage.getItem(saveKeys(mode, true).save);
      const claim = text ? readClaim(JSON.parse(text), mode) : null;
      if (claim) out.push(claim);
    } catch {
      // A save that can't be read earns nothing here.
    }
  }
  return out;
}

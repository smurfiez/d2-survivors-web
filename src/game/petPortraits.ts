// The summons' portraits in D2's top-left corner, after the mercenary's (HOR-3187, Discord's "portrait like this?"): D2's
// Hireables.cpp draws one for each pet type the hero has out, in pettype.txt's order, its icon from ui\HIREABLES. The
// many (skeletons, mages, revives, wolves, ravens: icontype 2) share one, their count on it and no bar, as it stands
// for several units; each of the rest (a golem, the Grizzly, a Valkyrie, a shadow, a vine) has its own, with D2's
// party life bar under it (drawhp), a Valkyrie's from her life as a body monsters strike (HOR-5200, HOR-7678). The art is the
// Hirelings part's (hirelingArt.ts pets); an extraction older than it shows the mercenary's alone, as before.
import type { D2Hud } from './d2hud.ts';
import { d2Url } from './d2url.ts';
import { loadHirelings, type HirelingsManifest, type PetTypeArt } from './hirelingArt.ts';
import { minionsOf } from './minions.ts';
import { valkyriesStanding } from './classes/amazon.ts';
import type { World } from './types.ts';

/** Each summon group's D2 pet type (pettype.txt's), by the minion's group (minions.ts MinionDef.group). */
export const PET_TYPE_OF_GROUP: Readonly<Record<string, string>> = {
  skeleton: 'skeleton',
  mage: 'skeletonmage',
  revive: 'revive',
  golem: 'golem',
  raven: 'raven',
  spiritWolf: 'spiritwolf',
  direWolf: 'fenris',
  grizzly: 'grizzly',
  creeper: 'vine',
  shadow: 'shadowwarrior',
  valkyrie: 'valkyrie',
};

/** The monstats Id a golem's icon goes by (pettype.txt mclass), by its unit; the Clay Golem's is the type's own. */
const CLASS_OF_UNIT: Readonly<Record<string, string>> = { bloodGolem: 'bloodgolem', ironGolem: 'irongolem', fireGolem: 'firegolem' };

/** A summon the hero has out: its group, its unit, and its life where it has one. */
export interface Summon {
  group: string;
  unit?: string;
  life?: number;
  maxLife?: number;
}

/** One portrait: its pet type, icon, count (the many's), and life (0-1, the single ones' with a bar; else null). */
export interface PetPortrait {
  type: string;
  icon: string;
  count: number;
  life: number | null;
}

/** The portraits for `summons`, in pettype.txt's order: one for each of the many's types, one for each single one. */
export function petPortraits(summons: readonly Summon[], pets: Readonly<Record<string, PetTypeArt>> | undefined): PetPortrait[] {
  if (!pets) return [];
  const shown: (PetPortrait & { order: number })[] = [];
  const many = new Map<string, PetPortrait>();
  for (const s of summons) {
    const type = PET_TYPE_OF_GROUP[s.group];
    const art = type ? pets[type] : undefined;
    if (!type || !art) continue;
    const icon = art.byClass?.[CLASS_OF_UNIT[s.unit ?? ''] ?? ''] ?? art.icon;
    if (art.counted) {
      const same = many.get(type);
      if (same) same.count++;
      else {
        const portrait = { type, icon, count: 1, life: null, order: art.order };
        many.set(type, portrait);
        shown.push(portrait);
      }
      continue;
    }
    const life = art.life && s.maxLife ? Math.max(0, Math.min(1, (s.life ?? 0) / s.maxLife)) : null;
    shown.push({ type, icon, count: 1, life, order: art.order });
  }
  // A stable sort: a type's own keep the order they were raised in.
  return shown.sort((a, b) => a.order - b.order).map(({ order: _, ...portrait }) => portrait);
}

/**
 * What the hero has out in `world`: the minions, living, and an Amazon's Valkyries standing, each with the life she's
 * struck down from (companions.ts, HOR-5200), so hers draws her bar as a vine's does (HOR-7678).
 */
export function summonsOut(world: World): Summon[] {
  const minions = minionsOf(world).map((m): Summon => ({ group: m.def.group, unit: m.def.sound, life: m.life, maxLife: m.maxLife }));
  const valkyries = valkyriesStanding(world).map(({ life, maxLife }): Summon => (Number.isFinite(maxLife) ? { group: 'valkyrie', life, maxLife } : { group: 'valkyrie' }));
  return [...minions, ...valkyries];
}

/** D2's party life bar's colours, as the mercenary's (mercPortrait.ts). */
const BAR_COLOURS = { well: '#18a818', hurt: '#d8c418', low: '#c81818' } as const;

/** The corner's row of summons' portraits, after the mercenary's: D2's 46×41 icons, their counts, their life bars. */
export class PetPortraits {
  readonly node = document.createElement('div');
  private readonly hud: Pick<D2Hud, 'canvas'>;
  private art: HirelingsManifest | null = null;
  private shown = '';
  /** How many portraits stand now, for the corner's layout (d2hud.ts cornerLayout). */
  count = 0;

  constructor(hud: Pick<D2Hud, 'canvas'>, parent: HTMLElement) {
    this.node.id = 'pets';
    this.node.className = 'hidden';
    parent.append(this.node);
    this.hud = hud;
    void loadHirelings().then((art) => {
      this.art = art;
    });
  }

  /** The summons out now (summonsOut), or none (the camp, a run without any). */
  update(summons: readonly Summon[]) {
    const portraits = petPortraits(summons, this.art?.pets);
    this.count = portraits.length;
    const key = portraits.map((p) => `${p.icon}|${p.count}|${p.life === null ? '' : Math.round(p.life * 44)}`).join(',');
    if (key === this.shown) return;
    this.shown = key;
    this.node.classList.toggle('hidden', portraits.length === 0);
    // The build strip slides right past them (style.css), as it does past his, or goes under them (d2hud.ts cornerLayout).
    document.body.style.setProperty('--pets', String(portraits.length));
    document.body.classList.toggle('has-pets', portraits.length > 0);
    this.node.replaceChildren(...portraits.map((p) => this.portrait(p)));
  }

  private portrait(p: PetPortrait) {
    const node = document.createElement('div');
    node.className = 'pet';
    const face = document.createElement('div');
    face.className = 'pet-face';
    face.style.backgroundImage = `url("${d2Url(p.icon)}")`;
    if (p.count > 1) {
      const count = document.createElement('div');
      count.className = 'pet-count';
      count.append(this.hud.canvas(String(p.count), 'font16', 'white'));
      face.append(count);
    }
    node.append(face);
    if (p.life !== null && this.art?.lifeBar) {
      const bar = document.createElement('div');
      bar.className = 'pet-bar';
      bar.style.backgroundImage = `url("${d2Url(this.art.lifeBar)}")`;
      const fill = document.createElement('div');
      fill.className = 'pet-fill';
      fill.style.width = `${Math.round(p.life * 44)}px`;
      fill.style.background = p.life >= 0.5 ? BAR_COLOURS.well : p.life >= 0.25 ? BAR_COLOURS.hurt : BAR_COLOURS.low;
      bar.append(fill);
      node.append(bar);
    }
    return node;
  }
}

// The item rows where Diablo II: Resurrected's tables roll something D2 1.14d's don't (HOR-4810). Each install's item
// tables are extracted as they are (tools/item-stats.ts), so a set item or runeword rolled on a device with D2R's
// files, then checked on one with 1.14d's (the hosted files, a classic install, the leaderboard service), rolled its
// seed again on the other row and read "Not legit"; the other way too. Written as each row's difference, never the
// rows: D2's tables stay out of the repo. Pure, with no imports: the game's itemStats.ts reads it (1.14d's row back
// as it takes D2R's tables, and the legit check's second try) and so does the service's rolls.ts.

/** A property as itemstats.json keeps it (itemStats.ts Prop, rolls.ts UniqueProp): its stats, min, max and par. */
export interface RowProp {
  stats: readonly { stat: string; func?: number }[];
  min: number;
  max: number;
  par?: number;
}

/** Which install's tables a row is as: D2 1.14d's, the game's reference, or D2R's. */
export type Install = '1.14d' | 'D2R';

/**
 * How one row differs: `on`'s row has `prop` just before the property that sets `before`, and the other's hasn't it;
 * or 1.14d's property that sets `stat` has par `par`, and D2R's has none.
 */
type RowDelta = { prop: RowProp; before: string; on: Install } | { stat: string; par: number };

/** The tables of itemstats.json that hold such a row. */
export type DeltaTable = 'setItems' | 'runewords';

/** Each row D2R's tables roll otherwise than 1.14d's, by table and name. */
export const D2R_ROWS: Record<DeltaTable, Record<string, RowDelta>> = {
  setItems: {
    // 1.14d's setitems.txt gives Bul-Kathos' Sacred Charge Knockback (knock 1) before its Enhanced Damage; D2R's none.
    "Bul-Kathos' Sacred Charge": { on: '1.14d', before: 'item_maxdamage_percent', prop: { stats: [{ stat: 'item_knockback', func: 1 }], min: 1, max: 1 } },
    // D2R's setitems.txt gives Naj's Circlet +5 to Light Radius after its Fire Damage; 1.14d's none.
    "Naj's Circlet": { on: 'D2R', before: 'strength', prop: { stats: [{ stat: 'item_lightradius', func: 1 }], min: 5, max: 5 } },
  },
  runewords: {
    // 1.14d's runes.txt gives Famine's cold damage a length of 100 frames (par 100); D2R's none, so it rolls 50 to 200.
    Famine: { stat: 'coldlength', par: 100 },
  },
};

const sets = (prop: RowProp, stat: string) => prop.stats.some((s) => s.stat === stat);

/** Which install's row of `name` `row` is (D2R_ROWS): null for a row they don't differ in, or one in neither's shape. */
export function installOf(table: DeltaTable, name: string, row: { props: readonly RowProp[] }): Install | null {
  const delta = Object.hasOwn(D2R_ROWS[table], name) ? D2R_ROWS[table][name] : undefined;
  if (!delta) return null;
  if ('prop' in delta) {
    if (row.props.some((p) => sets(p, delta.prop.stats[0].stat))) return delta.on;
    return row.props.some((p) => sets(p, delta.before)) ? (delta.on === '1.14d' ? 'D2R' : '1.14d') : null;
  }
  const prop = row.props.find((p) => sets(p, delta.stat));
  return !prop ? null : prop.par === delta.par ? '1.14d' : prop.par === undefined ? 'D2R' : null;
}

/** `row` as the other install's tables have it (D2R_ROWS): 1.14d's from D2R's, D2R's from 1.14d's; null as installOf. */
export function otherInstallRow<P extends RowProp, R extends { props: P[] }>(table: DeltaTable, name: string, row: R): R | null {
  const install = installOf(table, name, row);
  if (!install) return null;
  const delta = D2R_ROWS[table][name];
  if ('prop' in delta) {
    if (install === delta.on) return { ...row, props: row.props.filter((p) => !sets(p, delta.prop.stats[0].stat)) };
    const at = row.props.findIndex((p) => sets(p, delta.before));
    const prop = { ...delta.prop, stats: delta.prop.stats.map((s) => ({ ...s })) } as unknown as P;
    return { ...row, props: [...row.props.slice(0, at), prop, ...row.props.slice(at)] };
  }
  return {
    ...row,
    props: row.props.map((p) => {
      if (!sets(p, delta.stat)) return p;
      if (install === 'D2R') return { ...p, par: delta.par };
      const { par: _par, ...rest } = p;
      return rest as P;
    }),
  };
}

/** `row` as 1.14d's tables have it: D2R's put back (otherInstallRow), any other as it is. */
export function as114Row<P extends RowProp, R extends { props: P[] }>(table: DeltaTable, name: string, row: R): R {
  return installOf(table, name, row) === 'D2R' ? otherInstallRow(table, name, row)! : row;
}

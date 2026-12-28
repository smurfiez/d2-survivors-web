// HOR-4429. The Warlock's spell sheets: which classic missile each of his recolours, its colour ramp and how a sheet is
// recoloured. Pure, with no game state: the extraction's Warlock part (tools/warlock/build.ts) runs it in the website's
// extraction worker, a classic script that can't hold warlockInstalled.ts's top-level await (warlockColors.ts can).
const ramps = {
  void: [0x000000, 0x210b50, 0x7031ba, 0xe75dff, 0xffe6ff],
  mist: [0x000000, 0x140627, 0x40185e, 0x943aa0, 0xf0a4ff],
  blade: [0x000000, 0x241651, 0x7650cd, 0xc98eff, 0xf8f5ff],
  blood: [0x000000, 0x360521, 0x98123e, 0xfe4661, 0xffd3aa],
  ember: [0x000000, 0x39091d, 0xb42726, 0xff741f, 0xffef99],
};

// The same Meteor burst has two different roles even within this one kit.
export const spellSheets = {
  bolt: ['miasmabolt', 'void'],
  smoke: ['miasmapuff', 'mist'],
  tear: ['meteorcenter', 'void'],
  collapse: ['meteorexplode', 'void'],
  echo: ['blessedhammer', 'blade'],
  blast: ['warcryshockwave', 'blade'],
  summon: ['warlockdemonground', 'blood'],
  mark: ['warlock_shadow_cast_1', 'blood'],
  boil: ['fireexplode', 'blood'],
  sacrifice: ['meteorexplode', 'blood'],
  flame: ['fireexplode', 'ember'],
  ring: ['ringoffire', 'ember'],
  wave: ['firewall', 'ember'],
  lethargy: ['grimwardsmall', 'blade'],
  rancor: ['grimwardsmall', 'void'],
  death: ['grimwardsmall', 'blood'],
} as const;

export type SpellSheet = keyof typeof spellSheets;
export const privateName = (key: SpellSheet) => 'warlock-' + key;
// Called once per sheet by the preview tool. Preserve coverage, black additive
// pixels and pixel edges. Interpolate by peak channel to keep saturated flames bright.
export function colorSpell(source: Uint8Array, key: SpellSheet) {
  const ramp = ramps[spellSheets[key][1]];
  const pixels = new Uint8Array(source);
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const value = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) * 4 / 255;
    const step = Math.min(3, Math.floor(value));
    for (let c = 0; c < 3; c++) {
      const shift = 16 - 8 * c;
      const a = (ramp[step] >> shift) & 255;
      const b = (ramp[step + 1] >> shift) & 255;
      pixels[i + c] = Math.round(a + (b - a) * (value - step));
    }
  }
  return pixels;
}

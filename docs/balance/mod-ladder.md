# Skill modifier ladder

Written by `npm run balance:ladder -- mods` (tools/balance/ladder.ts modLadder): every skill modifier against its skill without one, alone, at its max level, in Act III (Normal's in Act V). The verdict is docs/design/2026-10-23-skill-modifiers.md's: ⚠ off its lean, ∅ its hook never reached, – a side the skill deals nothing on, ▷ one the arena can't measure, judged by play (the hero there never moves and nothing strikes her).

## Normal Act V

| Skill | Class | Option | Lean | Horde × | Boss × | Overall × |
| -- | -- | -- | -- | --: | --: | --: |
| Magic Arrow | amazon | Ricochet ⚠ | horde | 1.07 | 1.00 | 1.04 |
| Magic Arrow | amazon | Volley ⚠ | even | 1.24 | 1.19 | 1.22 |
| Magic Arrow | amazon | Lance ⚠ | even | 0.53 | 0.70 | 0.61 |
| Fire Arrow | amazon | Trail | even | 1.05 | 1.02 | 1.03 |
| Fire Arrow | amazon | Frostfire | even | 1.00 | 1.00 | 1.00 |
| Fire Arrow | amazon | Kindle | boss | 0.88 | 1.16 | 1.01 |
| Cold Arrow | amazon | Split | horde | 1.10 | 0.92 | 1.01 |
| Cold Arrow | amazon | Frostbite | even | 1.00 | 1.04 | 1.02 |
| Cold Arrow | amazon | Rime Trail | even | 0.93 | 1.00 | 0.97 |
| Exploding Arrow | amazon | Cluster | even | 0.91 | 1.03 | 0.97 |
| Exploding Arrow | amazon | Focused | boss | 0.71 | 1.35 | 0.98 |
| Exploding Arrow | amazon | Frostfire | even | 0.97 | 1.00 | 0.99 |
| Multiple Shot | amazon | Ring ⚠ | horde | 2.22 | 0.48 | 1.03 |
| Multiple Shot | amazon | Narrow ⚠ | boss | 0.54 | 1.19 | 0.80 |
| Multiple Shot | amazon | Return ⚠ | even | 1.02 | 1.63 | 1.29 |
| Guided Arrow | amazon | Flock ⚠ | even | 1.89 | 1.34 | 1.59 |
| Guided Arrow | amazon | Bounty ⚠ | boss | 0.89 | 1.09 | 0.98 |
| Guided Arrow | amazon | Venom ⚠ | even | 1.05 | 1.30 | 1.17 |
| Jab | amazon | Cleave ⚠ | horde | 2.47 | 0.81 | 1.41 |
| Jab | amazon | Storm Edge ⚠ | even | 1.00 | 0.88 | 0.94 |
| Jab | amazon | Heavy | even | 0.94 | 1.00 | 0.97 |
| Power Strike | amazon | Arc | horde | 1.33 | 0.75 | 1.00 |
| Power Strike | amazon | Frost Edge | even | 0.87 | 1.00 | 0.93 |
| Power Strike | amazon | Overcharge | boss | 0.96 | 1.20 | 1.07 |
| Poison Javelin | amazon | Lob ⚠ | horde | 3.25 | 1.02 | 1.82 |
| Poison Javelin | amazon | Venom Tip | even | 1.10 | 1.03 | 1.06 |
| Poison Javelin | amazon | Blight ⚠ | even | 0.68 | 1.03 | 0.84 |
| Impale | amazon | Skewer ⚠ | horde | 3.43 | 0.85 | 1.71 |
| Impale | amazon | Venom Tip ⚠ | even | 1.00 | 0.85 | 0.92 |
| Impale | amazon | Slayer ⚠ | boss | 1.00 | 1.39 | 1.18 |
| Lightning Bolt | amazon | Fork ⚠ | horde | 1.01 | 0.90 | 0.95 |
| Lightning Bolt | amazon | Frost Javelin | even | 0.87 | 1.00 | 0.93 |
| Lightning Bolt | amazon | Thunderbolt | boss | 0.65 | 1.32 | 0.93 |
| Valkyrie | amazon | Shieldmaidens ▷ | horde | – | – | – |
| Valkyrie | amazon | Huntress ▷ | boss | – | – | – |
| Valkyrie | amazon | Frost Maiden ▷ | even | – | – | – |
| Ice Arrow | amazon | Shatter ⚠ | horde | 1.53 | 1.00 | 1.24 |
| Ice Arrow | amazon | Deep Freeze | boss | 1.00 | 1.12 | 1.06 |
| Ice Arrow | amazon | Frostburn | even | 1.00 | 1.00 | 1.00 |
| Strafe | amazon | Hail ⚠ | even | 1.25 | 1.19 | 1.22 |
| Strafe | amazon | Bullseye | boss | 0.98 | 1.10 | 1.04 |
| Strafe | amazon | Frost Volley ⚠ | even | 0.94 | 1.48 | 1.18 |
| Fend | amazon | Spearwind ⚠ | horde | 1.02 | 0.78 | 0.89 |
| Fend | amazon | Onslaught | boss | 0.94 | 1.34 | 1.12 |
| Fend | amazon | Storm Edge ⚠ | even | 0.97 | 0.89 | 0.93 |
| Charged Strike | amazon | Arc | horde | 1.15 | 1.00 | 1.07 |
| Charged Strike | amazon | Grounded | boss | 1.00 | 1.15 | 1.07 |
| Charged Strike | amazon | Frost Charge | even | 0.89 | 1.00 | 0.94 |
| Lightning Strike | amazon | Branching ⚠ | horde | 1.62 | 1.00 | 1.27 |
| Lightning Strike | amazon | Grounding | boss | 0.97 | 1.19 | 1.07 |
| Lightning Strike | amazon | Frost Edge | even | 1.00 | 1.00 | 1.00 |
| Plague Javelin | amazon | Lingering ⚠ | horde | 1.55 | 1.04 | 1.27 |
| Plague Javelin | amazon | Concentrated | boss | 0.95 | 1.11 | 1.03 |
| Plague Javelin | amazon | Pyre ⚠ | even | 1.30 | 0.99 | 1.14 |
| Lightning Fury | amazon | Chain | even | 0.99 | 1.00 | 1.00 |
| Lightning Fury | amazon | Thunderstrike ⚠ | boss | 0.60 | 1.50 | 0.95 |
| Lightning Fury | amazon | Frost Fury | even | 1.00 | 1.00 | 1.00 |
| Freezing Arrow | amazon | Frost Field | boss | 1.02 | 1.25 | 1.13 |
| Freezing Arrow | amazon | Focused | boss | 0.81 | 1.18 | 0.98 |
| Freezing Arrow | amazon | Frostfire | even | 1.05 | 1.00 | 1.02 |
| Immolation Arrow | amazon | Firestorm | even | 0.98 | 0.93 | 0.95 |
| Immolation Arrow | amazon | Pyre | boss | 0.97 | 1.13 | 1.04 |
| Immolation Arrow | amazon | Frostfire | even | 1.00 | 1.00 | 1.00 |
| Widowmaker | amazon | Swarm ⚠ | even | 1.86 | 1.42 | 1.62 |
| Widowmaker | amazon | Fixation ⚠ | boss | 0.99 | 1.60 | 1.26 |
| Widowmaker | amazon | Black Arrow ⚠ | even | 1.08 | 1.33 | 1.20 |
| Fire Bolt | sorceress | Split | horde | 1.39 | 0.70 | 0.99 |
| Fire Bolt | sorceress | Frostfire | even | 1.02 | 1.00 | 1.01 |
| Fire Bolt | sorceress | Heavy ⚠ | boss | 0.55 | 1.15 | 0.80 |
| Ice Bolt | sorceress | Return | horde | 1.29 | 0.71 | 0.96 |
| Ice Bolt | sorceress | Frost Lance ⚠ | boss | 0.30 | 1.10 | 0.58 |
| Ice Bolt | sorceress | Shatter | horde | 1.25 | 0.90 | 1.06 |
| Charged Bolt | sorceress | Lance | boss | 0.85 | 1.14 | 0.98 |
| Charged Bolt | sorceress | Split | horde | 1.57 | 0.79 | 1.11 |
| Charged Bolt | sorceress | Orbit | even | 0.85 | 1.11 | 0.97 |
| Nova | sorceress | Echo | even | 1.21 | 0.98 | 1.09 |
| Nova | sorceress | Cold Snap | even | 1.00 | 1.00 | 1.00 |
| Nova | sorceress | Pulse | even | 0.89 | 0.92 | 0.91 |
| Blaze | sorceress | Wider | horde | 0.93 | – | 0.93 |
| Blaze | sorceress | Frost Trail | even | 0.98 | – | 0.98 |
| Blaze | sorceress | Mantle ▷ | even | 4.00 | – | 4.00 |
| Inferno | sorceress | Fan | even | 1.19 | 1.00 | 1.09 |
| Inferno | sorceress | Napalm | even | 0.90 | 1.27 | 1.07 |
| Inferno | sorceress | Frost Breath | even | 1.01 | 1.00 | 1.01 |
| Hydra | sorceress | Legion ⚠ | horde | 1.66 | 0.99 | 1.28 |
| Hydra | sorceress | Champion ⚠ | boss | 1.40 | 1.21 | 1.30 |
| Hydra | sorceress | Tri Hydra ⚠ | even | 1.27 | 1.10 | 1.19 |
| Lightning | sorceress | Fork | horde | 1.26 | 0.80 | 1.00 |
| Lightning | sorceress | Thunderbolt | boss | 0.99 | 1.15 | 1.07 |
| Lightning | sorceress | Firebrand | even | 1.00 | 1.00 | 1.00 |
| Frost Nova | sorceress | Echo | even | 0.96 | 1.00 | 0.98 |
| Frost Nova | sorceress | Deep Freeze | even | 0.82 | 1.00 | 0.91 |
| Frost Nova | sorceress | Pulse ⚠ | even | 0.80 | 0.91 | 0.85 |
| Ice Blast | sorceress | Ricochet ▷ | horde | 1.09 | 0.65 | 0.84 |
| Ice Blast | sorceress | Glacier ⚠ | boss | 0.55 | 1.15 | 0.80 |
| Ice Blast | sorceress | Hellfrost | even | 1.11 | 1.00 | 1.05 |
| Fire Ball | sorceress | Cluster | horde | 1.15 | 0.80 | 0.96 |
| Fire Ball | sorceress | Great Ball | boss | 0.96 | 1.15 | 1.05 |
| Fire Ball | sorceress | Frostfire | even | 0.97 | 1.00 | 0.99 |
| Meteor | sorceress | Shower | horde | 1.64 | 0.62 | 1.01 |
| Meteor | sorceress | Comet ⚠ | boss | 1.05 | 1.65 | 1.32 |
| Meteor | sorceress | Cold Meteor | even | 0.97 | 1.00 | 0.98 |
| Frozen Orb | sorceress | Shatter ⚠ | horde | 1.82 | 0.80 | 1.21 |
| Frozen Orb | sorceress | Return ⚠ | boss | 1.60 | 1.20 | 1.39 |
| Frozen Orb | sorceress | Hellfrost | even | 1.12 | 1.00 | 1.06 |
| Chain Lightning | sorceress | Storm Chain | horde | 1.36 | 0.68 | 0.96 |
| Chain Lightning | sorceress | Tether ⚠ | boss | 0.35 | 1.25 | 0.66 |
| Chain Lightning | sorceress | Fire Arc | even | 0.92 | 1.00 | 0.96 |
| Thunder Storm | sorceress | Wider | horde | 1.31 | 0.65 | 0.92 |
| Thunder Storm | sorceress | Wrath | boss | 0.81 | 1.40 | 1.06 |
| Thunder Storm | sorceress | Frost Storm | even | 0.95 | 1.00 | 0.98 |
| Fire Wall | sorceress | Frostfire | even | 0.95 | 1.00 | 0.97 |
| Fire Wall | sorceress | Crossfire | even | 1.00 | 1.00 | 1.00 |
| Fire Wall | sorceress | Pyre | boss | 0.81 | 1.50 | 1.10 |
| Glacial Spike | sorceress | Avalanche ⚠ | horde | 1.33 | 1.00 | 1.15 |
| Glacial Spike | sorceress | Icicle | boss | 0.83 | 1.15 | 0.98 |
| Glacial Spike | sorceress | Hellfrost | even | 0.97 | 1.00 | 0.99 |
| Blizzard | sorceress | Hailstorm ⚠ | boss | 0.96 | 1.70 | 1.28 |
| Blizzard | sorceress | Mantle | even | 0.85 | 1.08 | 0.96 |
| Blizzard | sorceress | Vortex ⚠ | horde | 0.98 | 0.92 | 0.95 |
| Shiver Armor | sorceress | Reactive ▷ | horde | – | – | – |
| Shiver Armor | sorceress | Duel ▷ | boss | – | – | – |
| Shiver Armor | sorceress | Last Stand ▷ | even | – | – | – |
| Chilling Armor | sorceress | Frost Barrage ▷ | horde | – | – | – |
| Chilling Armor | sorceress | Duel ▷ | boss | – | – | – |
| Chilling Armor | sorceress | Last Stand ▷ | even | – | – | – |
| Blessed Hammer | paladin | Swarm ⚠ | even | 1.20 | 1.10 | 1.15 |
| Blessed Hammer | paladin | Tight Orbit ⚠ | even | 0.62 | 1.09 | 0.82 |
| Blessed Hammer | paladin | Return | even | 1.08 | 0.86 | 0.96 |
| Holy Bolt | paladin | Fan ⚠ | horde | 1.23 | 1.09 | 1.16 |
| Holy Bolt | paladin | Lance ⚠ | boss | 1.15 | 1.24 | 1.19 |
| Holy Bolt | paladin | Ricochet | even | 1.01 | 1.00 | 1.00 |
| Zeal | paladin | Cleave | horde | 1.31 | 0.80 | 1.02 |
| Zeal | paladin | Focus | boss | 1.14 | 1.15 | 1.14 |
| Zeal | paladin | Holy Edge ⚠ | even | 1.02 | 1.20 | 1.11 |
| Charge | paladin | Arrival ⚠ | horde | 0.93 | 0.72 | 0.81 |
| Charge | paladin | Lance | boss | 1.00 | 1.28 | 1.13 |
| Charge | paladin | Trail ⚠ | even | 1.34 | 0.99 | 1.15 |
| Holy Shield | paladin | Retribution ▷ | horde | – | – | – |
| Holy Shield | paladin | Ward ▷ | even | – | – | – |
| Smite | paladin | Rebound ⚠ | horde | 1.66 | 0.85 | 1.19 |
| Smite | paladin | Pin | even | 1.02 | 1.05 | 1.04 |
| Smite | paladin | Holy Edge ⚠ | even | 1.00 | 1.20 | 1.10 |
| Sacrifice | paladin | Bloodletting | horde | 1.54 | 0.80 | 1.11 |
| Sacrifice | paladin | Martyr ⚠ | even | – | 0.00 | 0.00 |
| Sacrifice | paladin | Atonement | even | 1.00 | 0.95 | 0.97 |
| Vengeance | paladin | Burst | horde | 1.27 | 1.00 | 1.13 |
| Vengeance | paladin | Focused | boss | 0.74 | 1.25 | 0.96 |
| Vengeance | paladin | Attuned ⚠ | even | 0.94 | 0.85 | 0.89 |
| Zakarum's Hand | paladin | Swarm | even | 0.91 | 1.06 | 0.98 |
| Zakarum's Hand | paladin | Tight Orbit ⚠ | boss | 0.37 | 1.34 | 0.70 |
| Zakarum's Hand | paladin | Hammerfall | even | 1.20 | 1.00 | 1.10 |
| Fist of the Heavens | paladin | Storm | horde | 1.15 | 0.74 | 0.92 |
| Fist of the Heavens | paladin | Judgement | boss | 0.89 | 1.14 | 1.01 |
| Fist of the Heavens | paladin | Twin Strike | even | 1.00 | 1.02 | 1.01 |
| Passion | paladin | Sweep ⚠ | horde | 1.09 | 0.80 | 0.94 |
| Passion | paladin | Fervor | boss | 1.00 | 1.25 | 1.12 |
| Passion | paladin | Holy Edge ⚠ | even | 0.99 | 1.19 | 1.09 |
| Herald of Zakarum | paladin | Crusade | even | 1.00 | 1.13 | 1.07 |
| Herald of Zakarum | paladin | Lance | boss | 1.00 | 1.21 | 1.10 |
| Herald of Zakarum | paladin | Trail ⚠ | even | 1.06 | 1.15 | 1.10 |
| Exile | paladin | Echo | even | 1.06 | 1.04 | 1.05 |
| Exile | paladin | Focused | boss | 0.90 | 1.20 | 1.04 |
| Exile | paladin | Retribution ▷ | even | – | 0.00 | 0.00 |
| Rusthandle | paladin | Cascade ⚠ | horde | 1.09 | 1.00 | 1.05 |
| Rusthandle | paladin | Duel | boss | 1.00 | 1.20 | 1.10 |
| Rusthandle | paladin | Attuned | even | 1.01 | 0.85 | 0.93 |
| Alma Negra | paladin | Wide Wave ⚠ | horde | 1.37 | 1.00 | 1.17 |
| Alma Negra | paladin | Fault Line | even | 1.00 | 1.00 | 1.00 |
| Alma Negra | paladin | Holy Edge ⚠ | even | 1.00 | 0.81 | 0.90 |
| Bloodrise | paladin | Whirl | horde | 1.25 | 1.00 | 1.12 |
| Bloodrise | paladin | Martyr ⚠ | even | – | 0.00 | 0.00 |
| Bloodrise | paladin | Hemorrhage ⚠ | even | 0.58 | 1.00 | 0.76 |
| Fire Blast | assassin | Cluster | horde | 1.17 | 0.70 | 0.91 |
| Fire Blast | assassin | Napalm | even | 0.98 | 1.10 | 1.04 |
| Fire Blast | assassin | Sticky | boss | 1.04 | 1.15 | 1.09 |
| Shock Web | assassin | Wide Net ⚠ | horde | 1.09 | 0.78 | 0.92 |
| Shock Web | assassin | Creeping | even | 1.08 | 1.01 | 1.04 |
| Shock Web | assassin | Snare ⚠ | boss | 1.21 | 1.12 | 1.16 |
| Charged Bolt Sentry | assassin | Legion ⚠ | horde | 0.83 | 0.87 | 0.85 |
| Charged Bolt Sentry | assassin | Overload | even | 1.07 | 1.10 | 1.09 |
| Charged Bolt Sentry | assassin | Lance ⚠ | even | 0.78 | 0.97 | 0.87 |
| Blade Sentinel | assassin | Twin | even | 1.03 | 0.95 | 0.99 |
| Blade Sentinel | assassin | Orbit ⚠ | horde | 1.10 | 0.62 | 0.83 |
| Blade Sentinel | assassin | Keen Edge | boss | 0.74 | 1.20 | 0.94 |
| Tiger Strike | assassin | Shockwave ⚠ | horde | 2.58 | 0.77 | 1.41 |
| Tiger Strike | assassin | Pounce ⚠ | even | 1.06 | 1.24 | 1.14 |
| Tiger Strike | assassin | Patience ⚠ | boss | 1.02 | 1.01 | 1.01 |
| Cobra Strike | assassin | Spit ⚠ | horde | 0.93 | 1.00 | 0.96 |
| Cobra Strike | assassin | Quick Drain | even | 0.85 | 0.96 | 0.90 |
| Cobra Strike | assassin | Fang | boss | 0.82 | 1.25 | 1.01 |
| Fists of Fire | assassin | Flare | even | 1.14 | 0.94 | 1.04 |
| Fists of Fire | assassin | Embers | even | 1.28 | 0.83 | 1.03 |
| Fists of Fire | assassin | Sear | boss | 0.81 | 1.27 | 1.01 |
| Dragon Talon | assassin | Sweep ⚠ | horde | 1.42 | 1.00 | 1.19 |
| Dragon Talon | assassin | Ember Heel ⚠ | even | 1.54 | 1.19 | 1.35 |
| Dragon Talon | assassin | Crack | boss | 0.79 | 1.19 | 0.97 |
| Psychic Hammer | assassin | Quake | horde | 1.26 | 1.00 | 1.12 |
| Psychic Hammer | assassin | Echo | even | 0.97 | 0.96 | 0.96 |
| Psychic Hammer | assassin | Maul ⚠ | boss | 1.14 | 1.07 | 1.10 |
| Shadow Warrior | assassin | Legion ⚠ | horde | 1.20 | – | 1.20 |
| Shadow Warrior | assassin | Martyr ▷ | even | 1.00 | – | 1.00 |
| Shadow Warrior | assassin | Stalker ⚠ | boss | 1.33 | – | 1.33 |
| Wake of Fire | assassin | Ring | horde | 1.83 | 0.65 | 1.09 |
| Wake of Fire | assassin | Overload | even | 0.91 | 0.90 | 0.90 |
| Wake of Fire | assassin | Tight Wave ⚠ | boss | 0.55 | 1.35 | 0.86 |
| Wake of Inferno | assassin | Fan ⚠ | even | 1.19 | 1.11 | 1.15 |
| Wake of Inferno | assassin | Brazier | even | 1.05 | 1.00 | 1.03 |
| Wake of Inferno | assassin | Blowtorch | even | 0.88 | 1.00 | 0.94 |
| Lightning Sentry | assassin | Fork | even | 1.08 | 0.93 | 1.01 |
| Lightning Sentry | assassin | Overload | even | 1.15 | 1.02 | 1.09 |
| Lightning Sentry | assassin | Hunter | even | 0.98 | 0.95 | 0.97 |
| Death Sentry | assassin | Chain Blast ▷ | horde | 1.00 | 1.00 | 1.00 |
| Death Sentry | assassin | Pyre | even | 1.04 | 0.96 | 1.00 |
| Death Sentry | assassin | Overcharge | boss | 1.01 | 1.15 | 1.08 |
| Blade Fury | assassin | Hail | even | 1.12 | 1.03 | 1.08 |
| Blade Fury | assassin | Return ⚠ | even | 1.20 | 1.09 | 1.14 |
| Blade Fury | assassin | Bullseye ⚠ | boss | 1.20 | 1.12 | 1.16 |
| Blade Shield | assassin | Storm | horde | 1.31 | 0.78 | 1.01 |
| Blade Shield | assassin | Burst | even | 1.10 | 1.09 | 1.10 |
| Blade Shield | assassin | Hunt | boss | 1.05 | 1.10 | 1.07 |
| Phoenix Strike | assassin | Tempest ⚠ | horde | 1.67 | 0.92 | 1.24 |
| Phoenix Strike | assassin | Rebirth | even | 0.94 | 1.08 | 1.01 |
| Phoenix Strike | assassin | Ember ⚠ | boss | 0.97 | 1.43 | 1.18 |
| Claws of Thunder | assassin | Chain | even | 1.11 | 0.95 | 1.03 |
| Claws of Thunder | assassin | Static | even | 1.06 | 0.93 | 0.99 |
| Claws of Thunder | assassin | Thunderclap | boss | 0.79 | 1.30 | 1.01 |
| Blades of Ice | assassin | Shards ⚠ | horde | 1.03 | 1.00 | 1.01 |
| Blades of Ice | assassin | Frostfire | even | 1.12 | 0.99 | 1.06 |
| Blades of Ice | assassin | Deep Cold | boss | 0.93 | 1.20 | 1.06 |
| Dragon Claw | assassin | Cleave ⚠ | horde | 1.01 | 1.00 | 1.00 |
| Dragon Claw | assassin | Storm Claw ⚠ | even | 1.50 | 1.19 | 1.34 |
| Dragon Claw | assassin | Slayer | boss | 0.70 | 1.20 | 0.92 |
| Dragon Tail | assassin | Wide Tail ⚠ | horde | 1.59 | 0.97 | 1.24 |
| Dragon Tail | assassin | Searing ⚠ | even | 0.74 | 1.19 | 0.94 |
| Dragon Tail | assassin | Focused Tail | boss | 0.70 | 1.49 | 1.02 |
| Dragon Flight | assassin | Arrival | horde | 1.56 | 0.80 | 1.12 |
| Dragon Flight | assassin | Twin Kick | even | 0.93 | 0.95 | 0.94 |
| Dragon Flight | assassin | Hunter | boss | 0.87 | 1.30 | 1.06 |
| Mind Blast | assassin | Wide Mind | horde | 1.28 | 0.75 | 0.98 |
| Mind Blast | assassin | Echo | even | 0.83 | 0.99 | 0.91 |
| Mind Blast | assassin | Focus | boss | 0.66 | 1.70 | 1.06 |
| Shadow Master | assassin | Legion ⚠ | horde | 1.16 | – | 1.16 |
| Shadow Master | assassin | Martyr ▷ | even | 1.00 | – | 1.00 |
| Shadow Master | assassin | Stalker ⚠ | boss | 0.66 | – | 0.66 |
| Double Swing | barbarian | Earthsplit | even | 0.96 | 0.99 | 0.98 |
| Double Swing | barbarian | Headsman | boss | 0.75 | 1.35 | 1.00 |
| Double Swing | barbarian | Storm Edge ⚠ | even | 1.21 | 1.17 | 1.19 |
| Bash | barbarian | Hurl ∅ | even | 1.00 | 1.00 | 1.00 |
| Bash | barbarian | Pin | even | 1.00 | 1.02 | 1.01 |
| Bash | barbarian | Charged Blow ⚠ | even | 1.00 | 1.17 | 1.08 |
| Stun | barbarian | Concussion ⚠ | horde | 1.75 | 0.80 | 1.18 |
| Stun | barbarian | Crack | boss | 0.87 | 1.12 | 0.99 |
| Stun | barbarian | Aftershock | horde | 1.15 | 1.00 | 1.07 |
| Leap | barbarian | Gather | even | 1.05 | 0.95 | 1.00 |
| Leap | barbarian | Rumble ⚠ | even | 1.12 | 1.40 | 1.25 |
| Leap | barbarian | Hammerfall | boss | 0.73 | 1.50 | 1.05 |
| Double Throw | barbarian | Return | even | 1.57 | 0.76 | 1.09 |
| Double Throw | barbarian | Great Axe ⚠ | boss | 0.61 | 1.16 | 0.84 |
| Double Throw | barbarian | Venom | even | 1.29 | 1.09 | 1.19 |
| Whirlwind | barbarian | Cyclone | horde | 1.44 | 0.73 | 1.03 |
| Whirlwind | barbarian | Dervish ⚠ | even | 1.06 | 1.51 | 1.27 |
| Whirlwind | barbarian | Blazing Path ⚠ | even | 0.98 | 1.65 | 1.27 |
| War Cry | barbarian | Roar ⚠ | even | 1.19 | 1.08 | 1.14 |
| War Cry | barbarian | Bellow ⚠ | boss | 0.37 | 1.70 | 0.79 |
| War Cry | barbarian | Thunder Cry ⚠ | even | 1.40 | 1.17 | 1.28 |
| Frenzy | barbarian | Round Swing | horde | 1.21 | 0.85 | 1.02 |
| Frenzy | barbarian | Fixation | boss | 1.00 | 1.20 | 1.10 |
| Frenzy | barbarian | Flame Edge ⚠ | even | 1.12 | 1.17 | 1.15 |
| Concentrate | barbarian | Shatter | horde | 1.27 | 0.80 | 1.01 |
| Concentrate | barbarian | Crush | boss | 1.00 | 1.22 | 1.11 |
| Concentrate | barbarian | Storm Blow ⚠ | even | 1.14 | 1.17 | 1.16 |
| Berserk | barbarian | Gore ⚠ | horde | 4.57 | 0.85 | 1.97 |
| Berserk | barbarian | Overhead ⚠ | boss | 0.61 | 1.11 | 0.82 |
| Berserk | barbarian | Blood Rage ▷ | even | 1.00 | 0.85 | 0.92 |
| Leap Attack | barbarian | Quake ⚠ | horde | 1.02 | 0.87 | 0.94 |
| Leap Attack | barbarian | Hammerfall | boss | 1.00 | 1.21 | 1.10 |
| Leap Attack | barbarian | Storm Landing ⚠ | even | 1.00 | 1.17 | 1.08 |
| Lacerator | barbarian | Return | even | 1.02 | 0.84 | 0.93 |
| Lacerator | barbarian | Bullseye | boss | 1.13 | 1.12 | 1.12 |
| Lacerator | barbarian | Storm Axes ⚠ | even | 1.09 | 1.17 | 1.13 |
| Firestorm | druid | Wildfire | horde | 1.10 | 1.01 | 1.06 |
| Firestorm | druid | Firewall | even | 1.21 | 0.92 | 1.06 |
| Firestorm | druid | Frostfire | even | 1.02 | 1.00 | 1.01 |
| Arctic Blast | druid | Wide Blast | horde | 1.14 | 1.13 | 1.13 |
| Arctic Blast | druid | Ice Lance | even | 1.08 | 0.93 | 1.00 |
| Arctic Blast | druid | Dragon Breath | even | 1.14 | 1.02 | 1.08 |
| Fissure | druid | Wide Fissure | horde | 1.17 | 1.00 | 1.08 |
| Fissure | druid | Rift | boss | 0.74 | 1.22 | 0.95 |
| Fissure | druid | Quake ⚠ | even | 1.07 | 1.21 | 1.13 |
| Twister | druid | Gale | horde | 1.14 | 0.93 | 1.03 |
| Twister | druid | Dust Devil | even | 1.02 | 0.88 | 0.95 |
| Twister | druid | Vortex | horde | 1.43 | 0.62 | 0.94 |
| Raven | druid | Murder | even | 0.87 | 0.93 | 0.90 |
| Raven | druid | Nightwing ⚠ | even | 0.65 | 0.96 | 0.79 |
| Raven | druid | Blinding ⚠ | even | 0.83 | 0.97 | 0.90 |
| Poison Creeper | druid | Thicket | boss | 0.74 | 1.25 | 0.96 |
| Poison Creeper | druid | Strangler ⚠ | horde | 0.91 | 1.24 | 1.06 |
| Poison Creeper | druid | Spores | even | 1.05 | 0.97 | 1.01 |
| Werewolf | druid | Rend | horde | 1.22 | 0.65 | 0.89 |
| Werewolf | druid | Jugular | boss | 0.67 | 1.20 | 0.90 |
| Werewolf | druid | Storm Claws | even | 1.04 | 0.93 | 0.99 |
| Werebear | druid | Wide Swipe | horde | 1.31 | 0.90 | 1.09 |
| Werebear | druid | Crushing | boss | 0.97 | 1.20 | 1.08 |
| Werebear | druid | Thick Hide ▷ | even | 0.96 | 0.76 | 0.85 |
| Molten Boulder | druid | Avalanche | even | 0.89 | 1.14 | 1.01 |
| Molten Boulder | druid | Magma Core ⚠ | boss | 1.04 | 1.05 | 1.04 |
| Molten Boulder | druid | Rebound | even | 0.96 | 0.98 | 0.97 |
| Volcano | druid | Lava Bombs | horde | 1.13 | 0.99 | 1.06 |
| Volcano | druid | Caldera ⚠ | boss | 1.01 | 1.44 | 1.20 |
| Volcano | druid | Lava Flow | even | 1.01 | 1.03 | 1.02 |
| Armageddon | druid | Scorched Earth | even | 1.00 | 1.09 | 1.04 |
| Armageddon | druid | Wrath | boss | 0.95 | 1.11 | 1.03 |
| Armageddon | druid | Hailstorm | even | 1.00 | 1.00 | 1.00 |
| Tornado | druid | Maelstrom | horde | 1.37 | 0.60 | 0.91 |
| Tornado | druid | Eye of the Storm ⚠ | boss | 1.00 | 1.06 | 1.03 |
| Tornado | druid | Firenado | even | 1.12 | 1.06 | 1.09 |
| Hurricane | druid | Gale Force ⚠ | even | 2.03 | 0.90 | 1.35 |
| Hurricane | druid | Eye Wall ⚠ | boss | 0.60 | 1.20 | 0.85 |
| Hurricane | druid | Squall ⚠ | even | 0.51 | 0.95 | 0.70 |
| Summon Spirit Wolf | druid | Legion | even | 1.04 | 1.01 | 1.02 |
| Summon Spirit Wolf | druid | Champion | even | 1.17 | 0.99 | 1.08 |
| Summon Spirit Wolf | druid | Frost Wolves | even | 1.08 | 1.09 | 1.08 |
| Summon Dire Wolf | druid | Legion | even | 0.91 | 0.99 | 0.95 |
| Summon Dire Wolf | druid | Fenris ⚠ | even | 0.76 | 1.06 | 0.90 |
| Summon Dire Wolf | druid | Frenzied | even | 0.96 | 0.99 | 0.97 |
| Summon Grizzly | druid | Wild Pack ⚠ | even | 1.35 | 0.98 | 1.15 |
| Summon Grizzly | druid | Alpha ⚠ | boss | 0.51 | 1.16 | 0.77 |
| Summon Grizzly | druid | Rabid Pack | even | 1.03 | 0.86 | 0.94 |
| Carrion Vine | druid | Corpse Bloom ▷ | horde | 1.00 | 1.00 | 1.00 |
| Carrion Vine | druid | Nourish ▷ | even | 1.00 | 1.00 | 1.00 |
| Carrion Vine | druid | Hoard ▷ | even | 1.00 | 1.00 | 1.00 |
| Solar Creeper | druid | Sunburst ▷ | horde | 1.00 | 1.00 | 1.00 |
| Solar Creeper | druid | Long Day ▷ | boss | 1.00 | 1.00 | 1.00 |
| Solar Creeper | druid | Stillness ▷ | even | 1.00 | 1.00 | 1.00 |
| Fury | druid | Rampage | even | 1.06 | 0.90 | 0.97 |
| Fury | druid | Lacerate | boss | 1.00 | 1.19 | 1.09 |
| Fury | druid | Storm Fangs ⚠ | even | 1.00 | 0.73 | 0.85 |
| Maul | druid | Quake Paw | horde | 1.52 | 0.85 | 1.14 |
| Maul | druid | Grudge | boss | 1.00 | 1.25 | 1.12 |
| Maul | druid | Retaliate ▷ | even | 1.00 | 0.58 | 0.76 |
| Shock Wave | druid | Earthquake | even | 1.24 | 0.98 | 1.10 |
| Shock Wave | druid | Tremor | boss | 0.67 | 1.19 | 0.89 |
| Shock Wave | druid | Molten Stomp | even | 0.94 | 1.01 | 0.97 |
| Teeth | necromancer | Barbed | horde | 1.59 | 0.62 | 0.99 |
| Teeth | necromancer | Clench | boss | 1.01 | 1.12 | 1.06 |
| Teeth | necromancer | Splinter | horde | 1.36 | 0.80 | 1.04 |
| Poison Dagger | necromancer | Venom Puff | horde | 1.56 | 0.80 | 1.11 |
| Poison Dagger | necromancer | Gut | boss | 1.09 | 1.10 | 1.09 |
| Poison Dagger | necromancer | Thrown | even | 0.97 | 0.95 | 0.96 |
| Raise Skeleton | necromancer | Legion | even | 1.03 | 1.07 | 1.05 |
| Raise Skeleton | necromancer | Champion | boss | 1.10 | 1.16 | 1.13 |
| Raise Skeleton | necromancer | Burning Dead ⚠ | even | 1.12 | 1.09 | 1.10 |
| Raise Skeletal Mage | necromancer | Legion | even | 1.02 | 1.04 | 1.03 |
| Raise Skeletal Mage | necromancer | Champion | boss | 0.80 | 1.16 | 0.96 |
| Raise Skeletal Mage | necromancer | Attuned | even | 0.99 | 1.08 | 1.03 |
| Clay Golem | necromancer | Twins | even | 0.92 | 1.10 | 1.01 |
| Clay Golem | necromancer | Mire ⚠ | even | 0.83 | 0.95 | 0.89 |
| Clay Golem | necromancer | Hulk | boss | 1.00 | 1.25 | 1.12 |
| Bone Spear | necromancer | Boomerang | even | 1.20 | 1.00 | 1.10 |
| Bone Spear | necromancer | Impaler | boss | 0.84 | 1.13 | 0.98 |
| Bone Spear | necromancer | Ossuary | even | 1.10 | 1.04 | 1.07 |
| Bone Spirit | necromancer | Restless | even | 1.00 | 0.90 | 0.95 |
| Bone Spirit | necromancer | Reaper ⚠ | boss | 0.52 | 1.30 | 0.82 |
| Bone Spirit | necromancer | Spectral Fire ⚠ | even | 1.03 | 1.11 | 1.07 |
| Poison Explosion | necromancer | Miasma ▷ | horde | – | – | – |
| Poison Explosion | necromancer | Vile Burst ▷ | boss | – | – | – |
| Poison Explosion | necromancer | Fester ▷ | even | – | – | – |
| Poison Nova | necromancer | Plague Wave | even | 1.02 | 0.95 | 0.98 |
| Poison Nova | necromancer | Venom Ring | boss | 0.94 | 1.13 | 1.03 |
| Poison Nova | necromancer | Bone Nova ⚠ | even | 1.36 | 1.27 | 1.31 |
| Revive | necromancer | Legion ▷ | horde | 1.00 | 1.00 | 1.00 |
| Revive | necromancer | Champion ▷ | boss | 1.00 | 1.00 | 1.00 |
| Revive | necromancer | Martyr ▷ | horde | 1.00 | 1.00 | 1.00 |
| Blood Golem | necromancer | Twins | even | 0.97 | 1.10 | 1.03 |
| Blood Golem | necromancer | Bloodbond ▷ | even | 1.00 | 1.00 | 1.00 |
| Blood Golem | necromancer | Grapple | boss | 0.96 | 1.15 | 1.05 |
| Iron Golem | necromancer | Taunt | even | 1.00 | 0.95 | 0.97 |
| Iron Golem | necromancer | Charged Iron ⚠ | even | 1.39 | 1.06 | 1.22 |
| Iron Golem | necromancer | Anvil | boss | 0.86 | 1.14 | 0.99 |
| Fire Golem | necromancer | Inferno ⚠ | even | 0.70 | 0.86 | 0.78 |
| Fire Golem | necromancer | Forge | boss | 0.73 | 1.18 | 0.93 |
| Fire Golem | necromancer | Storm Golem | even | 0.96 | 1.00 | 0.98 |

## Nightmare

| Skill | Class | Option | Lean | Horde × | Boss × | Overall × |
| -- | -- | -- | -- | --: | --: | --: |
| Magic Arrow | amazon | Ricochet | horde | 1.18 | 1.00 | 1.09 |
| Magic Arrow | amazon | Volley | even | 0.99 | 1.05 | 1.02 |
| Magic Arrow | amazon | Lance ⚠ | even | 1.37 | 0.90 | 1.11 |
| Fire Arrow | amazon | Trail ⚠ | even | 1.42 | 1.03 | 1.21 |
| Fire Arrow | amazon | Frostfire ⚠ | even | 1.15 | 1.23 | 1.19 |
| Fire Arrow | amazon | Kindle | boss | 1.05 | 1.20 | 1.12 |
| Cold Arrow | amazon | Split ⚠ | horde | 1.03 | 0.90 | 0.96 |
| Cold Arrow | amazon | Frostbite | even | 1.00 | 1.05 | 1.03 |
| Cold Arrow | amazon | Rime Trail | even | 1.08 | 1.00 | 1.04 |
| Exploding Arrow | amazon | Cluster | even | 1.05 | 1.03 | 1.04 |
| Exploding Arrow | amazon | Focused | boss | 0.91 | 1.35 | 1.11 |
| Exploding Arrow | amazon | Frostfire ⚠ | even | 1.03 | 1.25 | 1.13 |
| Multiple Shot | amazon | Ring | horde | 1.69 | 0.62 | 1.02 |
| Multiple Shot | amazon | Narrow | boss | 0.83 | 1.16 | 0.98 |
| Multiple Shot | amazon | Return ⚠ | even | 1.17 | 1.30 | 1.23 |
| Guided Arrow | amazon | Flock ⚠ | even | 1.15 | 1.10 | 1.12 |
| Guided Arrow | amazon | Bounty | boss | 1.01 | 1.12 | 1.06 |
| Guided Arrow | amazon | Venom ⚠ | even | 1.16 | 1.15 | 1.15 |
| Jab | amazon | Cleave ⚠ | horde | 2.03 | 0.80 | 1.27 |
| Jab | amazon | Storm Edge ⚠ | even | 0.93 | 0.79 | 0.86 |
| Jab | amazon | Heavy | even | 1.05 | 1.00 | 1.02 |
| Power Strike | amazon | Arc | horde | 1.30 | 0.75 | 0.99 |
| Power Strike | amazon | Frost Edge ⚠ | even | 1.00 | 1.25 | 1.12 |
| Power Strike | amazon | Overcharge | boss | 0.94 | 1.20 | 1.06 |
| Poison Javelin | amazon | Lob ⚠ | horde | 1.05 | 1.03 | 1.04 |
| Poison Javelin | amazon | Venom Tip | even | 0.99 | 1.04 | 1.02 |
| Poison Javelin | amazon | Blight | even | 0.98 | 1.10 | 1.03 |
| Impale | amazon | Skewer | horde | 1.46 | 0.85 | 1.11 |
| Impale | amazon | Venom Tip ⚠ | even | 0.83 | 0.86 | 0.84 |
| Impale | amazon | Slayer | boss | 0.72 | 1.40 | 1.00 |
| Lightning Bolt | amazon | Fork | horde | 1.33 | 0.90 | 1.09 |
| Lightning Bolt | amazon | Frost Javelin ⚠ | even | 1.04 | 1.25 | 1.14 |
| Lightning Bolt | amazon | Thunderbolt | boss | 0.97 | 1.30 | 1.12 |
| Valkyrie | amazon | Shieldmaidens ▷ | horde | – | – | – |
| Valkyrie | amazon | Huntress ▷ | boss | – | – | – |
| Valkyrie | amazon | Frost Maiden ▷ | even | – | – | – |
| Ice Arrow | amazon | Shatter ⚠ | horde | 2.17 | 1.00 | 1.47 |
| Ice Arrow | amazon | Deep Freeze | boss | 0.93 | 1.15 | 1.04 |
| Ice Arrow | amazon | Frostburn ⚠ | even | 1.00 | 0.83 | 0.91 |
| Strafe | amazon | Hail ⚠ | even | 1.09 | 1.13 | 1.11 |
| Strafe | amazon | Bullseye | boss | 1.09 | 1.12 | 1.11 |
| Strafe | amazon | Frost Volley ⚠ | even | 1.36 | 1.34 | 1.35 |
| Fend | amazon | Spearwind | horde | 1.35 | 0.75 | 1.01 |
| Fend | amazon | Onslaught | boss | 0.92 | 1.26 | 1.07 |
| Fend | amazon | Storm Edge ⚠ | even | 1.04 | 0.79 | 0.91 |
| Charged Strike | amazon | Arc | horde | 1.28 | 1.00 | 1.13 |
| Charged Strike | amazon | Grounded | boss | 1.09 | 1.16 | 1.12 |
| Charged Strike | amazon | Frost Charge ⚠ | even | 1.03 | 1.25 | 1.13 |
| Lightning Strike | amazon | Branching | horde | 1.12 | 1.00 | 1.06 |
| Lightning Strike | amazon | Grounding | boss | 0.97 | 1.19 | 1.07 |
| Lightning Strike | amazon | Frost Edge ⚠ | even | 1.08 | 1.25 | 1.16 |
| Plague Javelin | amazon | Lingering ⚠ | horde | 1.30 | 1.06 | 1.17 |
| Plague Javelin | amazon | Concentrated | boss | 0.87 | 1.15 | 1.00 |
| Plague Javelin | amazon | Pyre | even | 1.02 | 0.99 | 1.00 |
| Lightning Fury | amazon | Chain | even | 1.11 | 1.00 | 1.05 |
| Lightning Fury | amazon | Thunderstrike | boss | 0.71 | 1.50 | 1.03 |
| Lightning Fury | amazon | Frost Fury ⚠ | even | 1.04 | 1.25 | 1.14 |
| Freezing Arrow | amazon | Frost Field ⚠ | boss | 1.10 | 1.34 | 1.21 |
| Freezing Arrow | amazon | Focused | boss | 0.85 | 1.25 | 1.03 |
| Freezing Arrow | amazon | Frostfire ⚠ | even | 1.21 | 0.83 | 1.00 |
| Immolation Arrow | amazon | Firestorm | even | 0.99 | 0.93 | 0.96 |
| Immolation Arrow | amazon | Pyre | boss | 0.94 | 1.13 | 1.03 |
| Immolation Arrow | amazon | Frostfire ⚠ | even | 0.95 | 1.25 | 1.09 |
| Widowmaker | amazon | Swarm ⚠ | even | 1.16 | 1.14 | 1.15 |
| Widowmaker | amazon | Fixation | boss | 0.83 | 1.37 | 1.07 |
| Widowmaker | amazon | Black Arrow ⚠ | even | 1.35 | 1.21 | 1.28 |
| Fire Bolt | sorceress | Split | horde | 1.33 | 0.70 | 0.96 |
| Fire Bolt | sorceress | Frostfire | even | 1.03 | 1.09 | 1.06 |
| Fire Bolt | sorceress | Heavy | boss | 1.02 | 1.15 | 1.08 |
| Ice Bolt | sorceress | Return | horde | 1.33 | 0.71 | 0.97 |
| Ice Bolt | sorceress | Frost Lance ⚠ | boss | 0.28 | 1.10 | 0.55 |
| Ice Bolt | sorceress | Shatter | horde | 1.16 | 0.90 | 1.02 |
| Charged Bolt | sorceress | Lance | boss | 0.92 | 1.14 | 1.02 |
| Charged Bolt | sorceress | Split ⚠ | horde | 1.72 | 0.79 | 1.16 |
| Charged Bolt | sorceress | Orbit | even | 0.99 | 1.11 | 1.05 |
| Nova | sorceress | Echo | even | 1.00 | 0.98 | 0.99 |
| Nova | sorceress | Cold Snap | even | 1.00 | 1.09 | 1.04 |
| Nova | sorceress | Pulse | even | 0.96 | 0.92 | 0.94 |
| Blaze | sorceress | Wider | horde | 0.91 | – | 0.91 |
| Blaze | sorceress | Frost Trail ⚠ | even | 1.19 | – | 1.19 |
| Blaze | sorceress | Mantle ▷ | even | 6.48 | – | 6.48 |
| Inferno | sorceress | Fan | even | 0.97 | 1.00 | 0.99 |
| Inferno | sorceress | Napalm | even | 0.86 | 1.27 | 1.05 |
| Inferno | sorceress | Frost Breath | even | 0.97 | 1.09 | 1.03 |
| Hydra | sorceress | Legion | horde | 1.26 | 0.99 | 1.12 |
| Hydra | sorceress | Champion ⚠ | boss | 1.12 | 1.21 | 1.16 |
| Hydra | sorceress | Tri Hydra ⚠ | even | 1.09 | 1.16 | 1.13 |
| Lightning | sorceress | Fork | horde | 1.30 | 0.80 | 1.02 |
| Lightning | sorceress | Thunderbolt | boss | 0.63 | 1.15 | 0.85 |
| Lightning | sorceress | Firebrand | even | 0.98 | 1.00 | 0.99 |
| Frost Nova | sorceress | Echo | even | 1.03 | 1.00 | 1.02 |
| Frost Nova | sorceress | Deep Freeze | even | 1.00 | 1.00 | 1.00 |
| Frost Nova | sorceress | Pulse | even | 0.94 | 0.91 | 0.92 |
| Ice Blast | sorceress | Ricochet ▷ | horde | 1.14 | 0.65 | 0.86 |
| Ice Blast | sorceress | Glacier | boss | 1.01 | 1.15 | 1.08 |
| Ice Blast | sorceress | Hellfrost | even | 1.02 | 0.92 | 0.97 |
| Fire Ball | sorceress | Cluster ⚠ | horde | 0.96 | 0.80 | 0.88 |
| Fire Ball | sorceress | Great Ball | boss | 1.01 | 1.15 | 1.08 |
| Fire Ball | sorceress | Frostfire | even | 0.96 | 1.09 | 1.02 |
| Meteor | sorceress | Shower | horde | 1.48 | 0.62 | 0.96 |
| Meteor | sorceress | Comet ⚠ | boss | 1.00 | 1.65 | 1.28 |
| Meteor | sorceress | Cold Meteor | even | 1.04 | 1.09 | 1.06 |
| Frozen Orb | sorceress | Shatter | horde | 1.61 | 0.80 | 1.13 |
| Frozen Orb | sorceress | Return ⚠ | boss | 1.48 | 1.20 | 1.33 |
| Frozen Orb | sorceress | Hellfrost | even | 1.07 | 0.92 | 0.99 |
| Chain Lightning | sorceress | Storm Chain | horde | 1.38 | 0.68 | 0.97 |
| Chain Lightning | sorceress | Tether | boss | 0.74 | 1.25 | 0.96 |
| Chain Lightning | sorceress | Fire Arc | even | 0.99 | 1.00 | 0.99 |
| Thunder Storm | sorceress | Wider | horde | 1.44 | 0.65 | 0.97 |
| Thunder Storm | sorceress | Wrath | boss | 0.67 | 1.40 | 0.97 |
| Thunder Storm | sorceress | Frost Storm | even | 1.05 | 1.09 | 1.07 |
| Fire Wall | sorceress | Frostfire | even | 1.01 | 1.09 | 1.05 |
| Fire Wall | sorceress | Crossfire | even | 1.00 | 1.00 | 1.00 |
| Fire Wall | sorceress | Pyre ⚠ | boss | 0.93 | 1.50 | 1.18 |
| Glacial Spike | sorceress | Avalanche ⚠ | horde | 1.35 | 1.00 | 1.16 |
| Glacial Spike | sorceress | Icicle | boss | 0.89 | 1.15 | 1.01 |
| Glacial Spike | sorceress | Hellfrost | even | 1.04 | 0.92 | 0.98 |
| Blizzard | sorceress | Hailstorm ⚠ | boss | 0.92 | 1.70 | 1.25 |
| Blizzard | sorceress | Mantle | even | 0.98 | 1.08 | 1.03 |
| Blizzard | sorceress | Vortex ⚠ | horde | 0.99 | 0.92 | 0.95 |
| Shiver Armor | sorceress | Reactive ▷ | horde | – | – | – |
| Shiver Armor | sorceress | Duel ▷ | boss | – | – | – |
| Shiver Armor | sorceress | Last Stand ▷ | even | – | – | – |
| Chilling Armor | sorceress | Frost Barrage ▷ | horde | – | – | – |
| Chilling Armor | sorceress | Duel ▷ | boss | – | – | – |
| Chilling Armor | sorceress | Last Stand ▷ | even | – | – | – |
| Blessed Hammer | paladin | Swarm | even | 1.06 | 1.10 | 1.08 |
| Blessed Hammer | paladin | Tight Orbit | even | 0.91 | 1.09 | 1.00 |
| Blessed Hammer | paladin | Return | even | 0.99 | 0.86 | 0.92 |
| Holy Bolt | paladin | Fan ⚠ | horde | 1.08 | 1.12 | 1.10 |
| Holy Bolt | paladin | Lance ⚠ | boss | 1.13 | 1.23 | 1.18 |
| Holy Bolt | paladin | Ricochet | even | 0.99 | 1.00 | 1.00 |
| Zeal | paladin | Cleave | horde | 1.29 | 0.80 | 1.02 |
| Zeal | paladin | Focus ⚠ | boss | 1.19 | 1.15 | 1.17 |
| Zeal | paladin | Holy Edge ⚠ | even | 1.21 | 1.17 | 1.19 |
| Charge | paladin | Arrival ⚠ | horde | 1.05 | 0.74 | 0.88 |
| Charge | paladin | Lance | boss | 1.00 | 1.27 | 1.12 |
| Charge | paladin | Trail | even | 1.15 | 1.03 | 1.09 |
| Holy Shield | paladin | Retribution ▷ | horde | – | – | – |
| Holy Shield | paladin | Ward ▷ | even | – | – | – |
| Smite | paladin | Rebound | horde | 1.40 | 0.85 | 1.09 |
| Smite | paladin | Pin | even | 0.94 | 1.05 | 0.99 |
| Smite | paladin | Holy Edge ⚠ | even | 1.10 | 1.17 | 1.14 |
| Sacrifice | paladin | Bloodletting ⚠ | horde | 0.90 | 0.80 | 0.85 |
| Sacrifice | paladin | Martyr ⚠ | even | – | 0.00 | 0.00 |
| Sacrifice | paladin | Atonement ⚠ | even | 0.68 | 0.95 | 0.80 |
| Vengeance | paladin | Burst | horde | 1.30 | 1.00 | 1.14 |
| Vengeance | paladin | Focused | boss | 0.78 | 1.25 | 0.99 |
| Vengeance | paladin | Attuned | even | 0.93 | 1.09 | 1.01 |
| Zakarum's Hand | paladin | Swarm | even | 0.98 | 1.06 | 1.02 |
| Zakarum's Hand | paladin | Tight Orbit | boss | 0.78 | 1.35 | 1.02 |
| Zakarum's Hand | paladin | Hammerfall | even | 1.13 | 1.00 | 1.06 |
| Fist of the Heavens | paladin | Storm | horde | 1.18 | 0.75 | 0.94 |
| Fist of the Heavens | paladin | Judgement | boss | 0.98 | 1.11 | 1.04 |
| Fist of the Heavens | paladin | Twin Strike | even | 1.07 | 1.02 | 1.04 |
| Passion | paladin | Sweep | horde | 1.16 | 0.80 | 0.96 |
| Passion | paladin | Fervor | boss | 0.98 | 1.25 | 1.11 |
| Passion | paladin | Holy Edge ⚠ | even | 1.17 | 1.21 | 1.19 |
| Herald of Zakarum | paladin | Crusade | even | 0.91 | 1.09 | 0.99 |
| Herald of Zakarum | paladin | Lance | boss | 1.00 | 1.22 | 1.10 |
| Herald of Zakarum | paladin | Trail | even | 0.91 | 1.11 | 1.01 |
| Exile | paladin | Echo | even | 1.04 | 1.11 | 1.08 |
| Exile | paladin | Focused | boss | 0.87 | 1.29 | 1.06 |
| Exile | paladin | Retribution ▷ | even | – | 0.00 | 0.00 |
| Rusthandle | paladin | Cascade | horde | 1.24 | 1.00 | 1.11 |
| Rusthandle | paladin | Duel | boss | 1.00 | 1.20 | 1.10 |
| Rusthandle | paladin | Attuned ⚠ | even | 0.92 | 0.85 | 0.88 |
| Alma Negra | paladin | Wide Wave | horde | 1.20 | 1.00 | 1.10 |
| Alma Negra | paladin | Fault Line | even | 0.88 | 1.00 | 0.94 |
| Alma Negra | paladin | Holy Edge ⚠ | even | 1.21 | 1.21 | 1.21 |
| Bloodrise | paladin | Whirl | horde | 1.18 | 1.00 | 1.09 |
| Bloodrise | paladin | Martyr ⚠ | even | – | 0.00 | 0.00 |
| Bloodrise | paladin | Hemorrhage | even | 0.86 | 1.00 | 0.92 |
| Fire Blast | assassin | Cluster | horde | 1.26 | 0.70 | 0.94 |
| Fire Blast | assassin | Napalm | even | 0.97 | 1.10 | 1.03 |
| Fire Blast | assassin | Sticky | boss | 0.72 | 1.15 | 0.91 |
| Shock Web | assassin | Wide Net | horde | 1.22 | 0.78 | 0.97 |
| Shock Web | assassin | Creeping | even | 1.17 | 1.01 | 1.08 |
| Shock Web | assassin | Snare ⚠ | boss | 1.28 | 1.12 | 1.19 |
| Charged Bolt Sentry | assassin | Legion ⚠ | horde | 0.90 | 0.87 | 0.88 |
| Charged Bolt Sentry | assassin | Overload ⚠ | even | 1.11 | 1.10 | 1.11 |
| Charged Bolt Sentry | assassin | Lance | even | 0.86 | 0.97 | 0.92 |
| Blade Sentinel | assassin | Twin | even | 0.99 | 0.95 | 0.97 |
| Blade Sentinel | assassin | Orbit | horde | 1.55 | 0.63 | 0.98 |
| Blade Sentinel | assassin | Keen Edge | boss | 0.62 | 1.20 | 0.86 |
| Tiger Strike | assassin | Shockwave | horde | 1.62 | 0.77 | 1.11 |
| Tiger Strike | assassin | Pounce ⚠ | even | 0.77 | 0.62 | 0.69 |
| Tiger Strike | assassin | Patience ⚠ | boss | 0.65 | 1.05 | 0.83 |
| Cobra Strike | assassin | Spit | horde | 1.22 | 1.00 | 1.10 |
| Cobra Strike | assassin | Quick Drain | even | 0.99 | 0.94 | 0.97 |
| Cobra Strike | assassin | Fang | boss | 0.88 | 1.24 | 1.05 |
| Fists of Fire | assassin | Flare | even | 1.05 | 0.97 | 1.01 |
| Fists of Fire | assassin | Embers | even | 1.08 | 0.89 | 0.98 |
| Fists of Fire | assassin | Sear | boss | 0.70 | 1.15 | 0.90 |
| Dragon Talon | assassin | Sweep | horde | 1.28 | 1.00 | 1.13 |
| Dragon Talon | assassin | Ember Heel ⚠ | even | 0.90 | 0.60 | 0.73 |
| Dragon Talon | assassin | Crack | boss | 1.03 | 1.19 | 1.11 |
| Psychic Hammer | assassin | Quake | horde | 1.31 | 1.00 | 1.15 |
| Psychic Hammer | assassin | Echo | even | 0.98 | 0.96 | 0.97 |
| Psychic Hammer | assassin | Maul ⚠ | boss | 1.06 | 1.08 | 1.07 |
| Shadow Warrior | assassin | Legion | horde | 1.01 | – | 1.01 |
| Shadow Warrior | assassin | Martyr ▷ | even | 1.00 | – | 1.00 |
| Shadow Warrior | assassin | Stalker | boss | 1.08 | – | 1.08 |
| Wake of Fire | assassin | Ring | horde | 1.59 | 0.65 | 1.02 |
| Wake of Fire | assassin | Overload | even | 1.08 | 0.90 | 0.98 |
| Wake of Fire | assassin | Tight Wave | boss | 0.72 | 1.35 | 0.98 |
| Wake of Inferno | assassin | Fan | even | 1.09 | 1.11 | 1.10 |
| Wake of Inferno | assassin | Brazier | even | 1.05 | 1.00 | 1.03 |
| Wake of Inferno | assassin | Blowtorch | even | 1.06 | 1.00 | 1.03 |
| Lightning Sentry | assassin | Fork | even | 0.87 | 0.94 | 0.91 |
| Lightning Sentry | assassin | Overload | even | 1.08 | 1.02 | 1.05 |
| Lightning Sentry | assassin | Hunter | even | 0.87 | 0.95 | 0.91 |
| Death Sentry | assassin | Chain Blast ▷ | horde | 1.00 | 1.00 | 1.00 |
| Death Sentry | assassin | Pyre ⚠ | even | 1.48 | 0.91 | 1.16 |
| Death Sentry | assassin | Overcharge | boss | 1.07 | 1.15 | 1.11 |
| Blade Fury | assassin | Hail | even | 0.99 | 1.03 | 1.01 |
| Blade Fury | assassin | Return ⚠ | even | 1.12 | 1.09 | 1.11 |
| Blade Fury | assassin | Bullseye | boss | 1.13 | 1.12 | 1.13 |
| Blade Shield | assassin | Storm ⚠ | horde | 0.98 | 0.78 | 0.87 |
| Blade Shield | assassin | Burst | even | 1.10 | 1.09 | 1.09 |
| Blade Shield | assassin | Hunt | boss | 1.05 | 1.10 | 1.07 |
| Phoenix Strike | assassin | Tempest | horde | 1.11 | 0.88 | 0.99 |
| Phoenix Strike | assassin | Rebirth ⚠ | even | 0.83 | 0.93 | 0.88 |
| Phoenix Strike | assassin | Ember | boss | 0.85 | 1.15 | 0.99 |
| Claws of Thunder | assassin | Chain | even | 0.96 | 0.97 | 0.96 |
| Claws of Thunder | assassin | Static | even | 0.95 | 0.96 | 0.95 |
| Claws of Thunder | assassin | Thunderclap | boss | 0.85 | 1.18 | 1.00 |
| Blades of Ice | assassin | Shards | horde | 1.14 | 1.00 | 1.07 |
| Blades of Ice | assassin | Frostfire ⚠ | even | 1.03 | 0.74 | 0.87 |
| Blades of Ice | assassin | Deep Cold | boss | 0.71 | 1.16 | 0.90 |
| Dragon Claw | assassin | Cleave ⚠ | horde | 1.00 | 1.00 | 1.00 |
| Dragon Claw | assassin | Storm Claw ⚠ | even | 0.83 | 0.59 | 0.70 |
| Dragon Claw | assassin | Slayer | boss | 0.78 | 1.20 | 0.96 |
| Dragon Tail | assassin | Wide Tail | horde | 1.28 | 0.98 | 1.12 |
| Dragon Tail | assassin | Searing | even | 0.84 | 1.09 | 0.95 |
| Dragon Tail | assassin | Focused Tail | boss | 0.70 | 1.33 | 0.97 |
| Dragon Flight | assassin | Arrival | horde | 1.17 | 0.80 | 0.97 |
| Dragon Flight | assassin | Twin Kick | even | 1.02 | 0.91 | 0.96 |
| Dragon Flight | assassin | Hunter | boss | 0.84 | 1.30 | 1.05 |
| Mind Blast | assassin | Wide Mind | horde | 1.26 | 0.75 | 0.97 |
| Mind Blast | assassin | Echo | even | 1.07 | 1.03 | 1.05 |
| Mind Blast | assassin | Focus | boss | 0.64 | 1.70 | 1.04 |
| Shadow Master | assassin | Legion | horde | 1.11 | – | 1.11 |
| Shadow Master | assassin | Martyr ▷ | even | 1.00 | – | 1.00 |
| Shadow Master | assassin | Stalker | boss | 0.91 | – | 0.91 |
| Double Swing | barbarian | Earthsplit | even | 1.01 | 0.99 | 1.00 |
| Double Swing | barbarian | Headsman | boss | 0.78 | 1.35 | 1.02 |
| Double Swing | barbarian | Storm Edge ⚠ | even | 1.44 | 1.58 | 1.51 |
| Bash | barbarian | Hurl | even | 1.05 | 1.00 | 1.02 |
| Bash | barbarian | Pin | even | 1.00 | 1.02 | 1.01 |
| Bash | barbarian | Charged Blow ⚠ | even | 1.33 | 1.58 | 1.45 |
| Stun | barbarian | Concussion ⚠ | horde | 1.73 | 0.80 | 1.18 |
| Stun | barbarian | Crack ⚠ | boss | 1.28 | 1.12 | 1.20 |
| Stun | barbarian | Aftershock ⚠ | horde | 1.37 | 1.00 | 1.17 |
| Leap | barbarian | Gather | even | 0.96 | 0.95 | 0.95 |
| Leap | barbarian | Rumble | even | 0.94 | 1.21 | 1.07 |
| Leap | barbarian | Hammerfall | boss | 0.61 | 1.50 | 0.95 |
| Double Throw | barbarian | Return | even | 1.26 | 0.76 | 0.98 |
| Double Throw | barbarian | Great Axe | boss | 0.80 | 1.16 | 0.96 |
| Double Throw | barbarian | Venom ⚠ | even | 1.44 | 1.64 | 1.54 |
| Whirlwind | barbarian | Cyclone ⚠ | horde | 1.10 | 0.72 | 0.89 |
| Whirlwind | barbarian | Dervish ⚠ | even | 1.21 | 1.33 | 1.27 |
| Whirlwind | barbarian | Blazing Path ⚠ | even | 1.16 | 1.90 | 1.48 |
| War Cry | barbarian | Roar ⚠ | even | 1.14 | 1.50 | 1.31 |
| War Cry | barbarian | Bellow | boss | 0.76 | 1.70 | 1.14 |
| War Cry | barbarian | Thunder Cry | even | 1.51 | 1.05 | 1.26 |
| Frenzy | barbarian | Round Swing | horde | 1.10 | 0.85 | 0.97 |
| Frenzy | barbarian | Fixation | boss | 1.00 | 1.20 | 1.10 |
| Frenzy | barbarian | Flame Edge ⚠ | even | 1.13 | 1.58 | 1.34 |
| Concentrate | barbarian | Shatter | horde | 1.44 | 0.80 | 1.07 |
| Concentrate | barbarian | Crush | boss | 1.00 | 1.22 | 1.11 |
| Concentrate | barbarian | Storm Blow ⚠ | even | 1.40 | 1.58 | 1.49 |
| Berserk | barbarian | Gore ⚠ | horde | 1.92 | 0.85 | 1.28 |
| Berserk | barbarian | Overhead | boss | 0.94 | 1.12 | 1.02 |
| Berserk | barbarian | Blood Rage ▷ | even | 1.00 | 0.85 | 0.92 |
| Leap Attack | barbarian | Quake | horde | 1.18 | 0.87 | 1.02 |
| Leap Attack | barbarian | Hammerfall | boss | 1.00 | 1.22 | 1.10 |
| Leap Attack | barbarian | Storm Landing ⚠ | even | 1.24 | 1.58 | 1.40 |
| Lacerator | barbarian | Return | even | 1.26 | 0.85 | 1.04 |
| Lacerator | barbarian | Bullseye | boss | 1.11 | 1.12 | 1.11 |
| Lacerator | barbarian | Storm Axes ⚠ | even | 1.40 | 1.58 | 1.49 |
| Firestorm | druid | Wildfire | horde | 1.15 | 1.01 | 1.08 |
| Firestorm | druid | Firewall | even | 1.31 | 0.91 | 1.09 |
| Firestorm | druid | Frostfire ⚠ | even | 1.01 | 1.25 | 1.12 |
| Arctic Blast | druid | Wide Blast ⚠ | horde | 1.08 | 1.13 | 1.10 |
| Arctic Blast | druid | Ice Lance | even | 0.97 | 0.90 | 0.93 |
| Arctic Blast | druid | Dragon Breath ⚠ | even | 1.11 | 0.83 | 0.96 |
| Fissure | druid | Wide Fissure | horde | 1.16 | 1.11 | 1.13 |
| Fissure | druid | Rift ⚠ | boss | 0.60 | 1.20 | 0.85 |
| Fissure | druid | Quake ⚠ | even | 1.04 | 1.18 | 1.11 |
| Twister | druid | Gale ⚠ | horde | 1.06 | 0.93 | 0.99 |
| Twister | druid | Dust Devil | even | 1.08 | 0.92 | 1.00 |
| Twister | druid | Vortex | horde | 1.70 | 0.62 | 1.03 |
| Raven | druid | Murder | even | 0.94 | 0.97 | 0.95 |
| Raven | druid | Nightwing | even | 1.00 | 0.96 | 0.98 |
| Raven | druid | Blinding | even | 0.97 | 0.97 | 0.97 |
| Poison Creeper | druid | Thicket | boss | 0.66 | 1.20 | 0.89 |
| Poison Creeper | druid | Strangler ⚠ | horde | 1.41 | 1.39 | 1.40 |
| Poison Creeper | druid | Spores | even | 1.05 | 0.96 | 1.01 |
| Werewolf | druid | Rend | horde | 1.26 | 0.65 | 0.91 |
| Werewolf | druid | Jugular | boss | 0.65 | 1.20 | 0.88 |
| Werewolf | druid | Storm Claws | even | 1.04 | 1.00 | 1.02 |
| Werebear | druid | Wide Swipe | horde | 1.25 | 0.90 | 1.06 |
| Werebear | druid | Crushing | boss | 0.73 | 1.20 | 0.94 |
| Werebear | druid | Thick Hide ▷ | even | 0.89 | 0.82 | 0.85 |
| Molten Boulder | druid | Avalanche | even | 0.91 | 1.21 | 1.05 |
| Molten Boulder | druid | Magma Core | boss | 1.06 | 1.13 | 1.10 |
| Molten Boulder | druid | Rebound | even | 1.01 | 1.04 | 1.03 |
| Volcano | druid | Lava Bombs | horde | 1.16 | 0.92 | 1.03 |
| Volcano | druid | Caldera | boss | 0.86 | 1.45 | 1.11 |
| Volcano | druid | Lava Flow | even | 0.96 | 1.11 | 1.03 |
| Armageddon | druid | Scorched Earth | even | 0.88 | 1.09 | 0.98 |
| Armageddon | druid | Wrath | boss | 1.06 | 1.14 | 1.10 |
| Armageddon | druid | Hailstorm ⚠ | even | 1.03 | 1.25 | 1.13 |
| Tornado | druid | Maelstrom | horde | 1.48 | 0.60 | 0.94 |
| Tornado | druid | Eye of the Storm | boss | 1.00 | 1.30 | 1.14 |
| Tornado | druid | Firenado ⚠ | even | 1.46 | 1.35 | 1.40 |
| Hurricane | druid | Gale Force | even | 1.11 | 0.90 | 1.00 |
| Hurricane | druid | Eye Wall | boss | 0.90 | 1.20 | 1.04 |
| Hurricane | druid | Squall | even | 0.82 | 1.13 | 0.96 |
| Summon Spirit Wolf | druid | Legion | even | 1.00 | 1.01 | 1.00 |
| Summon Spirit Wolf | druid | Champion | even | 0.99 | 1.01 | 1.00 |
| Summon Spirit Wolf | druid | Frost Wolves ⚠ | even | 1.30 | 1.12 | 1.21 |
| Summon Dire Wolf | druid | Legion | even | 1.00 | 0.99 | 0.99 |
| Summon Dire Wolf | druid | Fenris | even | 1.00 | 1.07 | 1.03 |
| Summon Dire Wolf | druid | Frenzied | even | 0.90 | 0.99 | 0.95 |
| Summon Grizzly | druid | Wild Pack | even | 0.96 | 0.99 | 0.97 |
| Summon Grizzly | druid | Alpha | boss | 0.77 | 1.16 | 0.95 |
| Summon Grizzly | druid | Rabid Pack ⚠ | even | 0.90 | 0.86 | 0.88 |
| Carrion Vine | druid | Corpse Bloom ▷ | horde | 1.00 | 1.00 | 1.00 |
| Carrion Vine | druid | Nourish ▷ | even | 1.00 | 1.00 | 1.00 |
| Carrion Vine | druid | Hoard ▷ | even | 1.00 | 1.00 | 1.00 |
| Solar Creeper | druid | Sunburst ▷ | horde | 1.00 | 1.00 | 1.00 |
| Solar Creeper | druid | Long Day ▷ | boss | 1.00 | 1.00 | 1.00 |
| Solar Creeper | druid | Stillness ▷ | even | 1.00 | 1.00 | 1.00 |
| Fury | druid | Rampage | even | 1.20 | 0.90 | 1.04 |
| Fury | druid | Lacerate | boss | 1.00 | 1.19 | 1.09 |
| Fury | druid | Storm Fangs ⚠ | even | 0.93 | 0.67 | 0.79 |
| Maul | druid | Quake Paw | horde | 1.33 | 0.85 | 1.06 |
| Maul | druid | Grudge | boss | 0.71 | 1.25 | 0.94 |
| Maul | druid | Retaliate ▷ | even | 0.71 | 0.59 | 0.64 |
| Shock Wave | druid | Earthquake | even | 1.13 | 0.96 | 1.04 |
| Shock Wave | druid | Tremor | boss | 0.68 | 1.31 | 0.95 |
| Shock Wave | druid | Molten Stomp ⚠ | even | 1.03 | 1.12 | 1.07 |
| Teeth | necromancer | Barbed | horde | 1.86 | 0.62 | 1.07 |
| Teeth | necromancer | Clench | boss | 1.12 | 1.12 | 1.12 |
| Teeth | necromancer | Splinter | horde | 1.43 | 0.80 | 1.07 |
| Poison Dagger | necromancer | Venom Puff | horde | 1.49 | 0.78 | 1.08 |
| Poison Dagger | necromancer | Gut | boss | 1.09 | 1.11 | 1.10 |
| Poison Dagger | necromancer | Thrown | even | 0.95 | 0.95 | 0.95 |
| Raise Skeleton | necromancer | Legion | even | 1.05 | 1.06 | 1.06 |
| Raise Skeleton | necromancer | Champion | boss | 0.87 | 1.15 | 1.00 |
| Raise Skeleton | necromancer | Burning Dead ⚠ | even | 1.26 | 1.01 | 1.13 |
| Raise Skeletal Mage | necromancer | Legion | even | 1.01 | 1.05 | 1.03 |
| Raise Skeletal Mage | necromancer | Champion ⚠ | boss | 1.25 | 1.13 | 1.19 |
| Raise Skeletal Mage | necromancer | Attuned | even | 0.92 | 1.21 | 1.06 |
| Clay Golem | necromancer | Twins | even | 0.92 | 1.10 | 1.00 |
| Clay Golem | necromancer | Mire | even | 0.95 | 0.95 | 0.95 |
| Clay Golem | necromancer | Hulk | boss | 1.02 | 1.25 | 1.13 |
| Bone Spear | necromancer | Boomerang | even | 1.17 | 1.00 | 1.08 |
| Bone Spear | necromancer | Impaler | boss | 1.16 | 1.12 | 1.14 |
| Bone Spear | necromancer | Ossuary | even | 1.04 | 1.04 | 1.04 |
| Bone Spirit | necromancer | Restless | even | 1.00 | 0.90 | 0.95 |
| Bone Spirit | necromancer | Reaper | boss | 0.86 | 1.30 | 1.06 |
| Bone Spirit | necromancer | Spectral Fire | even | 1.49 | 1.00 | 1.22 |
| Poison Explosion | necromancer | Miasma ▷ | horde | – | – | – |
| Poison Explosion | necromancer | Vile Burst ▷ | boss | – | – | – |
| Poison Explosion | necromancer | Fester ▷ | even | – | – | – |
| Poison Nova | necromancer | Plague Wave | even | 0.95 | 0.95 | 0.95 |
| Poison Nova | necromancer | Venom Ring | boss | 1.07 | 1.13 | 1.10 |
| Poison Nova | necromancer | Bone Nova ⚠ | even | 1.15 | 1.32 | 1.23 |
| Revive | necromancer | Legion ▷ | horde | 1.00 | 1.00 | 1.00 |
| Revive | necromancer | Champion ▷ | boss | 1.00 | 1.00 | 1.00 |
| Revive | necromancer | Martyr ▷ | horde | 1.00 | 1.00 | 1.00 |
| Blood Golem | necromancer | Twins | even | 0.89 | 1.10 | 0.99 |
| Blood Golem | necromancer | Bloodbond ▷ | even | 1.00 | 1.00 | 1.00 |
| Blood Golem | necromancer | Grapple | boss | 0.96 | 1.15 | 1.05 |
| Iron Golem | necromancer | Taunt | even | 0.95 | 0.95 | 0.95 |
| Iron Golem | necromancer | Charged Iron ⚠ | even | 1.29 | 0.99 | 1.13 |
| Iron Golem | necromancer | Anvil | boss | 0.68 | 1.14 | 0.88 |
| Fire Golem | necromancer | Inferno | even | 1.11 | 0.86 | 0.98 |
| Fire Golem | necromancer | Forge | boss | 0.77 | 1.18 | 0.95 |
| Fire Golem | necromancer | Storm Golem ⚠ | even | 0.75 | 1.00 | 0.86 |

## Hell

| Skill | Class | Option | Lean | Horde × | Boss × | Overall × |
| -- | -- | -- | -- | --: | --: | --: |
| Magic Arrow | amazon | Ricochet | horde | 1.28 | 1.00 | 1.13 |
| Magic Arrow | amazon | Volley | even | 1.09 | 1.05 | 1.07 |
| Magic Arrow | amazon | Lance | even | 1.27 | 0.90 | 1.07 |
| Fire Arrow | amazon | Trail | even | 1.05 | 1.03 | 1.04 |
| Fire Arrow | amazon | Frostfire | even | 1.08 | 1.00 | 1.04 |
| Fire Arrow | amazon | Kindle | boss | 0.91 | 1.20 | 1.05 |
| Cold Arrow | amazon | Split | horde | 1.21 | 0.90 | 1.04 |
| Cold Arrow | amazon | Frostbite | even | 1.11 | 1.05 | 1.08 |
| Cold Arrow | amazon | Rime Trail | even | 1.00 | 1.00 | 1.00 |
| Exploding Arrow | amazon | Cluster | even | 0.98 | 1.00 | 0.99 |
| Exploding Arrow | amazon | Focused | boss | 0.76 | 1.35 | 1.01 |
| Exploding Arrow | amazon | Frostfire | even | 2.32 | 1.00 | 1.52 |
| Multiple Shot | amazon | Ring | horde | 1.93 | 0.62 | 1.09 |
| Multiple Shot | amazon | Narrow | boss | 0.76 | 1.16 | 0.94 |
| Multiple Shot | amazon | Return | even | 0.82 | 1.30 | 1.03 |
| Guided Arrow | amazon | Flock | even | 0.77 | 1.10 | 0.92 |
| Guided Arrow | amazon | Bounty | boss | 1.14 | 1.12 | 1.13 |
| Guided Arrow | amazon | Venom | even | 1.25 | 0.98 | 1.11 |
| Jab | amazon | Cleave | horde | 1.60 | 0.80 | 1.13 |
| Jab | amazon | Storm Edge | even | 0.99 | 1.01 | 1.00 |
| Jab | amazon | Heavy | even | 1.09 | 1.01 | 1.05 |
| Power Strike | amazon | Arc | horde | 1.42 | 0.75 | 1.03 |
| Power Strike | amazon | Frost Edge | even | 1.14 | 1.00 | 1.07 |
| Power Strike | amazon | Overcharge | boss | 0.80 | 1.20 | 0.98 |
| Poison Javelin | amazon | Lob | horde | 1.16 | 1.02 | 1.09 |
| Poison Javelin | amazon | Venom Tip | even | 1.06 | 1.03 | 1.04 |
| Poison Javelin | amazon | Blight | even | 0.94 | 1.10 | 1.02 |
| Impale | amazon | Skewer | horde | 1.53 | 0.85 | 1.14 |
| Impale | amazon | Venom Tip | even | 0.98 | 1.09 | 1.04 |
| Impale | amazon | Slayer | boss | 0.88 | 1.40 | 1.11 |
| Lightning Bolt | amazon | Fork | horde | 1.26 | 0.90 | 1.07 |
| Lightning Bolt | amazon | Frost Javelin | even | 1.30 | 1.00 | 1.14 |
| Lightning Bolt | amazon | Thunderbolt | boss | 1.01 | 1.28 | 1.14 |
| Valkyrie | amazon | Shieldmaidens ▷ | horde | – | – | – |
| Valkyrie | amazon | Huntress ▷ | boss | – | – | – |
| Valkyrie | amazon | Frost Maiden ▷ | even | – | – | – |
| Ice Arrow | amazon | Shatter | horde | 1.28 | 1.00 | 1.13 |
| Ice Arrow | amazon | Deep Freeze | boss | 0.97 | 1.15 | 1.05 |
| Ice Arrow | amazon | Frostburn | even | 1.86 | 1.00 | 1.37 |
| Strafe | amazon | Hail | even | 0.86 | 1.12 | 0.98 |
| Strafe | amazon | Bullseye | boss | 1.07 | 1.12 | 1.10 |
| Strafe | amazon | Frost Volley | even | 1.07 | 0.98 | 1.03 |
| Fend | amazon | Spearwind | horde | 1.42 | 0.75 | 1.03 |
| Fend | amazon | Onslaught | boss | 0.96 | 1.22 | 1.09 |
| Fend | amazon | Storm Edge | even | 1.10 | 1.01 | 1.05 |
| Charged Strike | amazon | Arc ⚠ | horde | 0.66 | 1.00 | 0.81 |
| Charged Strike | amazon | Grounded | boss | 0.78 | 1.15 | 0.95 |
| Charged Strike | amazon | Frost Charge | even | 1.51 | 1.00 | 1.23 |
| Lightning Strike | amazon | Branching | horde | 1.16 | 1.00 | 1.08 |
| Lightning Strike | amazon | Grounding | boss | 0.91 | 1.19 | 1.04 |
| Lightning Strike | amazon | Frost Edge | even | 1.40 | 1.00 | 1.18 |
| Plague Javelin | amazon | Lingering | horde | 1.24 | 1.04 | 1.14 |
| Plague Javelin | amazon | Concentrated | boss | 0.90 | 1.11 | 1.00 |
| Plague Javelin | amazon | Pyre | even | 1.12 | 1.03 | 1.08 |
| Lightning Fury | amazon | Chain | even | 0.95 | 1.00 | 0.97 |
| Lightning Fury | amazon | Thunderstrike | boss | 0.82 | 1.50 | 1.11 |
| Lightning Fury | amazon | Frost Fury | even | 3.10 | 1.00 | 1.76 |
| Freezing Arrow | amazon | Frost Field | boss | 0.60 | 1.33 | 0.90 |
| Freezing Arrow | amazon | Focused | boss | 0.79 | 1.25 | 0.99 |
| Freezing Arrow | amazon | Frostfire | even | 3.71 | 1.00 | 1.93 |
| Immolation Arrow | amazon | Firestorm | even | 1.22 | 0.93 | 1.06 |
| Immolation Arrow | amazon | Pyre | boss | 0.96 | 1.13 | 1.04 |
| Immolation Arrow | amazon | Frostfire | even | 3.16 | 1.00 | 1.78 |
| Widowmaker | amazon | Swarm | even | 0.79 | 1.14 | 0.95 |
| Widowmaker | amazon | Fixation | boss | 0.69 | 1.40 | 0.99 |
| Widowmaker | amazon | Black Arrow | even | 1.33 | 0.96 | 1.13 |
| Fire Bolt | sorceress | Split | horde | 1.52 | 0.70 | 1.03 |
| Fire Bolt | sorceress | Frostfire | even | 1.07 | 1.00 | 1.04 |
| Fire Bolt | sorceress | Heavy | boss | 1.02 | 1.15 | 1.08 |
| Ice Bolt | sorceress | Return | horde | 1.44 | 0.71 | 1.01 |
| Ice Bolt | sorceress | Frost Lance | boss | – | 1.10 | 1.10 |
| Ice Bolt | sorceress | Shatter | horde | 1.35 | 0.90 | 1.10 |
| Charged Bolt | sorceress | Lance | boss | 0.92 | 1.14 | 1.02 |
| Charged Bolt | sorceress | Split | horde | 1.42 | 0.79 | 1.05 |
| Charged Bolt | sorceress | Orbit | even | 0.90 | 1.11 | 1.00 |
| Nova | sorceress | Echo | even | 1.00 | 0.98 | 0.99 |
| Nova | sorceress | Cold Snap | even | 0.88 | 1.00 | 0.94 |
| Nova | sorceress | Pulse | even | 0.94 | 0.92 | 0.93 |
| Blaze | sorceress | Wider | horde | 0.91 | – | 0.91 |
| Blaze | sorceress | Frost Trail | even | 0.93 | – | 0.93 |
| Blaze | sorceress | Mantle ▷ | even | 4.94 | – | 4.94 |
| Inferno | sorceress | Fan | even | 1.03 | 1.00 | 1.01 |
| Inferno | sorceress | Napalm | even | 0.87 | 1.27 | 1.05 |
| Inferno | sorceress | Frost Breath | even | 0.98 | 1.00 | 0.99 |
| Hydra | sorceress | Legion | horde | 1.27 | 0.99 | 1.12 |
| Hydra | sorceress | Champion | boss | 0.94 | 1.21 | 1.07 |
| Hydra | sorceress | Tri Hydra | even | 1.00 | 0.98 | 0.99 |
| Lightning | sorceress | Fork | horde | 1.37 | 0.80 | 1.05 |
| Lightning | sorceress | Thunderbolt | boss | 0.88 | 1.15 | 1.00 |
| Lightning | sorceress | Firebrand | even | 1.05 | 1.00 | 1.03 |
| Frost Nova | sorceress | Echo | even | 1.03 | 1.00 | 1.02 |
| Frost Nova | sorceress | Deep Freeze | even | 1.02 | 1.00 | 1.01 |
| Frost Nova | sorceress | Pulse | even | 0.94 | 0.91 | 0.92 |
| Ice Blast | sorceress | Ricochet ▷ | horde | – | 0.65 | 0.65 |
| Ice Blast | sorceress | Glacier | boss | – | 1.13 | 1.13 |
| Ice Blast | sorceress | Hellfrost | even | – | 1.00 | 1.00 |
| Fire Ball | sorceress | Cluster | horde | 1.27 | 0.80 | 1.01 |
| Fire Ball | sorceress | Great Ball | boss | 1.15 | 1.15 | 1.15 |
| Fire Ball | sorceress | Frostfire | even | 1.27 | 1.00 | 1.13 |
| Meteor | sorceress | Shower | horde | 1.37 | 0.62 | 0.92 |
| Meteor | sorceress | Comet | boss | 0.62 | 1.65 | 1.01 |
| Meteor | sorceress | Cold Meteor | even | 1.53 | 1.00 | 1.24 |
| Frozen Orb | sorceress | Shatter | horde | 1.20 | 0.80 | 0.98 |
| Frozen Orb | sorceress | Return | boss | 0.88 | 1.20 | 1.03 |
| Frozen Orb | sorceress | Hellfrost | even | 0.83 | 1.00 | 0.91 |
| Chain Lightning | sorceress | Storm Chain | horde | 1.25 | 0.68 | 0.92 |
| Chain Lightning | sorceress | Tether | boss | 0.78 | 1.25 | 0.98 |
| Chain Lightning | sorceress | Fire Arc | even | 1.03 | 1.00 | 1.01 |
| Thunder Storm | sorceress | Wider | horde | 1.29 | 0.65 | 0.91 |
| Thunder Storm | sorceress | Wrath | boss | 0.61 | 1.40 | 0.93 |
| Thunder Storm | sorceress | Frost Storm | even | 0.87 | 1.00 | 0.93 |
| Fire Wall | sorceress | Frostfire | even | 1.07 | 1.00 | 1.03 |
| Fire Wall | sorceress | Crossfire | even | 1.00 | 1.00 | 1.00 |
| Fire Wall | sorceress | Pyre | boss | 0.73 | 1.50 | 1.05 |
| Glacial Spike | sorceress | Avalanche | horde | 1.15 | 1.00 | 1.07 |
| Glacial Spike | sorceress | Icicle | boss | 0.86 | 1.15 | 1.00 |
| Glacial Spike | sorceress | Hellfrost | even | 1.25 | 1.00 | 1.12 |
| Blizzard | sorceress | Hailstorm | boss | 0.77 | 1.70 | 1.14 |
| Blizzard | sorceress | Mantle | even | 0.96 | 1.08 | 1.02 |
| Blizzard | sorceress | Vortex | horde | 1.14 | 0.92 | 1.02 |
| Shiver Armor | sorceress | Reactive ▷ | horde | – | – | – |
| Shiver Armor | sorceress | Duel ▷ | boss | – | – | – |
| Shiver Armor | sorceress | Last Stand ▷ | even | – | – | – |
| Chilling Armor | sorceress | Frost Barrage ▷ | horde | – | – | – |
| Chilling Armor | sorceress | Duel ▷ | boss | – | – | – |
| Chilling Armor | sorceress | Last Stand ▷ | even | – | – | – |
| Blessed Hammer | paladin | Swarm | even | 1.10 | 1.10 | 1.10 |
| Blessed Hammer | paladin | Tight Orbit | even | 1.08 | 1.09 | 1.09 |
| Blessed Hammer | paladin | Return | even | 1.02 | 0.86 | 0.94 |
| Holy Bolt | paladin | Fan | horde | 1.14 | 1.12 | 1.13 |
| Holy Bolt | paladin | Lance | boss | 1.04 | 1.24 | 1.13 |
| Holy Bolt | paladin | Ricochet | even | 0.98 | 1.00 | 0.99 |
| Zeal | paladin | Cleave | horde | 1.20 | 0.80 | 0.98 |
| Zeal | paladin | Focus | boss | 1.04 | 1.15 | 1.09 |
| Zeal | paladin | Holy Edge | even | 1.16 | 0.92 | 1.03 |
| Charge | paladin | Arrival | horde | 1.21 | 0.74 | 0.95 |
| Charge | paladin | Lance | boss | 1.00 | 1.27 | 1.12 |
| Charge | paladin | Trail | even | 1.05 | 0.82 | 0.93 |
| Holy Shield | paladin | Retribution ▷ | horde | – | – | – |
| Holy Shield | paladin | Ward ▷ | even | – | – | – |
| Smite | paladin | Rebound | horde | 1.37 | 0.85 | 1.08 |
| Smite | paladin | Pin | even | 1.11 | 1.05 | 1.08 |
| Smite | paladin | Holy Edge | even | 1.25 | 0.92 | 1.07 |
| Sacrifice | paladin | Bloodletting | horde | 1.26 | 0.80 | 1.00 |
| Sacrifice | paladin | Martyr | even | 1.28 | 0.90 | 1.07 |
| Sacrifice | paladin | Atonement | even | 1.02 | 0.95 | 0.98 |
| Vengeance | paladin | Burst | horde | 1.24 | 1.00 | 1.11 |
| Vengeance | paladin | Focused | boss | 0.77 | 1.25 | 0.98 |
| Vengeance | paladin | Attuned | even | 1.30 | 0.85 | 1.05 |
| Zakarum's Hand | paladin | Swarm | even | 0.99 | 1.06 | 1.03 |
| Zakarum's Hand | paladin | Tight Orbit | boss | 0.92 | 1.35 | 1.12 |
| Zakarum's Hand | paladin | Hammerfall | even | 1.05 | 1.00 | 1.02 |
| Fist of the Heavens | paladin | Storm | horde | 1.32 | 0.75 | 0.99 |
| Fist of the Heavens | paladin | Judgement | boss | 0.83 | 1.11 | 0.96 |
| Fist of the Heavens | paladin | Twin Strike | even | 1.10 | 1.02 | 1.06 |
| Passion | paladin | Sweep | horde | 1.23 | 0.80 | 0.99 |
| Passion | paladin | Fervor | boss | 1.02 | 1.25 | 1.13 |
| Passion | paladin | Holy Edge | even | 0.99 | 1.08 | 1.04 |
| Herald of Zakarum | paladin | Crusade | even | 0.91 | 1.07 | 0.99 |
| Herald of Zakarum | paladin | Lance | boss | 1.00 | 1.23 | 1.11 |
| Herald of Zakarum | paladin | Trail | even | 0.99 | 1.08 | 1.03 |
| Exile | paladin | Echo | even | 1.04 | 1.11 | 1.08 |
| Exile | paladin | Focused | boss | 0.81 | 1.20 | 0.98 |
| Exile | paladin | Retribution ▷ | even | – | 0.00 | 0.00 |
| Rusthandle | paladin | Cascade | horde | 1.31 | 1.00 | 1.14 |
| Rusthandle | paladin | Duel | boss | 1.00 | 1.20 | 1.10 |
| Rusthandle | paladin | Attuned | even | 1.07 | 0.85 | 0.95 |
| Alma Negra | paladin | Wide Wave | horde | 1.18 | 1.00 | 1.09 |
| Alma Negra | paladin | Fault Line | even | 0.83 | 1.00 | 0.91 |
| Alma Negra | paladin | Holy Edge | even | 1.05 | 1.08 | 1.06 |
| Bloodrise | paladin | Whirl | horde | 1.24 | 1.00 | 1.12 |
| Bloodrise | paladin | Martyr | even | 1.06 | 0.90 | 0.97 |
| Bloodrise | paladin | Hemorrhage | even | 0.98 | 1.00 | 0.99 |
| Fire Blast | assassin | Cluster | horde | 1.24 | 0.70 | 0.93 |
| Fire Blast | assassin | Napalm | even | 0.98 | 1.10 | 1.04 |
| Fire Blast | assassin | Sticky | boss | 0.68 | 1.15 | 0.88 |
| Shock Web | assassin | Wide Net | horde | 1.14 | 0.78 | 0.94 |
| Shock Web | assassin | Creeping | even | 0.96 | 1.01 | 0.98 |
| Shock Web | assassin | Snare | boss | 1.06 | 1.12 | 1.09 |
| Charged Bolt Sentry | assassin | Legion | horde | 1.18 | 0.87 | 1.01 |
| Charged Bolt Sentry | assassin | Overload | even | 0.98 | 1.10 | 1.04 |
| Charged Bolt Sentry | assassin | Lance | even | 1.13 | 0.97 | 1.05 |
| Blade Sentinel | assassin | Twin | even | 0.98 | 0.95 | 0.96 |
| Blade Sentinel | assassin | Orbit | horde | 1.52 | 0.62 | 0.97 |
| Blade Sentinel | assassin | Keen Edge | boss | 0.65 | 1.20 | 0.88 |
| Tiger Strike | assassin | Shockwave | horde | 1.31 | 0.77 | 1.01 |
| Tiger Strike | assassin | Pounce | even | 0.79 | 1.06 | 0.92 |
| Tiger Strike | assassin | Patience | boss | 0.78 | 1.17 | 0.95 |
| Cobra Strike | assassin | Spit | horde | 1.17 | 1.00 | 1.08 |
| Cobra Strike | assassin | Quick Drain | even | 0.94 | 0.97 | 0.95 |
| Cobra Strike | assassin | Fang | boss | 0.89 | 1.23 | 1.05 |
| Fists of Fire | assassin | Flare | even | 1.10 | 0.97 | 1.03 |
| Fists of Fire | assassin | Embers | even | 1.11 | 0.90 | 1.00 |
| Fists of Fire | assassin | Sear | boss | 0.79 | 1.16 | 0.96 |
| Dragon Talon | assassin | Sweep | horde | 1.16 | 1.00 | 1.07 |
| Dragon Talon | assassin | Ember Heel | even | 0.81 | 1.02 | 0.91 |
| Dragon Talon | assassin | Crack | boss | 1.02 | 1.19 | 1.10 |
| Psychic Hammer | assassin | Quake | horde | 1.27 | 1.00 | 1.12 |
| Psychic Hammer | assassin | Echo | even | 0.96 | 0.96 | 0.96 |
| Psychic Hammer | assassin | Maul | boss | 1.04 | 1.18 | 1.11 |
| Shadow Warrior | assassin | Legion | horde | 0.91 | – | 0.91 |
| Shadow Warrior | assassin | Martyr ▷ | even | 1.00 | – | 1.00 |
| Shadow Warrior | assassin | Stalker | boss | 0.92 | – | 0.92 |
| Wake of Fire | assassin | Ring | horde | 1.81 | 0.65 | 1.09 |
| Wake of Fire | assassin | Overload | even | 1.09 | 0.90 | 0.99 |
| Wake of Fire | assassin | Tight Wave | boss | 0.73 | 1.35 | 1.00 |
| Wake of Inferno | assassin | Fan | even | 1.07 | 1.11 | 1.09 |
| Wake of Inferno | assassin | Brazier | even | 1.04 | 1.00 | 1.02 |
| Wake of Inferno | assassin | Blowtorch | even | 1.10 | 1.00 | 1.05 |
| Lightning Sentry | assassin | Fork | even | 1.08 | 0.98 | 1.02 |
| Lightning Sentry | assassin | Overload | even | 1.08 | 1.02 | 1.05 |
| Lightning Sentry | assassin | Hunter | even | 1.12 | 0.95 | 1.03 |
| Death Sentry | assassin | Chain Blast ▷ | horde | 1.00 | 1.00 | 1.00 |
| Death Sentry | assassin | Pyre | even | 1.19 | 0.94 | 1.06 |
| Death Sentry | assassin | Overcharge | boss | 1.07 | 1.15 | 1.11 |
| Blade Fury | assassin | Hail | even | 1.02 | 1.03 | 1.03 |
| Blade Fury | assassin | Return | even | 1.00 | 1.09 | 1.05 |
| Blade Fury | assassin | Bullseye | boss | 1.12 | 1.12 | 1.12 |
| Blade Shield | assassin | Storm | horde | 1.19 | 0.79 | 0.97 |
| Blade Shield | assassin | Burst | even | 1.11 | 1.09 | 1.10 |
| Blade Shield | assassin | Hunt | boss | 1.03 | 1.10 | 1.07 |
| Phoenix Strike | assassin | Tempest | horde | 1.21 | 0.94 | 1.07 |
| Phoenix Strike | assassin | Rebirth | even | 0.99 | 1.09 | 1.04 |
| Phoenix Strike | assassin | Ember | boss | 0.80 | 1.30 | 1.02 |
| Claws of Thunder | assassin | Chain | even | 1.05 | 0.97 | 1.01 |
| Claws of Thunder | assassin | Static | even | 0.98 | 0.96 | 0.97 |
| Claws of Thunder | assassin | Thunderclap | boss | 0.75 | 1.18 | 0.94 |
| Blades of Ice | assassin | Shards | horde | 1.15 | 1.00 | 1.07 |
| Blades of Ice | assassin | Frostfire | even | 1.22 | 1.04 | 1.12 |
| Blades of Ice | assassin | Deep Cold | boss | 0.76 | 1.14 | 0.93 |
| Dragon Claw | assassin | Cleave ⚠ | horde | 1.38 | 1.00 | 1.17 |
| Dragon Claw | assassin | Storm Claw | even | 1.72 | 1.02 | 1.33 |
| Dragon Claw | assassin | Slayer | boss | 1.06 | 1.20 | 1.13 |
| Dragon Tail | assassin | Wide Tail | horde | 1.21 | 0.97 | 1.08 |
| Dragon Tail | assassin | Searing | even | 0.82 | 1.15 | 0.97 |
| Dragon Tail | assassin | Focused Tail | boss | 0.63 | 1.38 | 0.93 |
| Dragon Flight | assassin | Arrival | horde | 1.21 | 0.80 | 0.99 |
| Dragon Flight | assassin | Twin Kick | even | 0.93 | 0.94 | 0.94 |
| Dragon Flight | assassin | Hunter | boss | 0.92 | 1.30 | 1.09 |
| Mind Blast | assassin | Wide Mind | horde | 1.25 | 0.75 | 0.97 |
| Mind Blast | assassin | Echo | even | 1.07 | 1.00 | 1.04 |
| Mind Blast | assassin | Focus | boss | 0.62 | 1.70 | 1.02 |
| Shadow Master | assassin | Legion | horde | 1.11 | – | 1.11 |
| Shadow Master | assassin | Martyr ▷ | even | 1.00 | – | 1.00 |
| Shadow Master | assassin | Stalker | boss | 0.86 | – | 0.86 |
| Double Swing | barbarian | Earthsplit | even | 0.99 | 1.02 | 1.01 |
| Double Swing | barbarian | Headsman | boss | 0.75 | 1.35 | 1.01 |
| Double Swing | barbarian | Storm Edge | even | 1.18 | 0.90 | 1.03 |
| Bash | barbarian | Hurl | even | 1.10 | 1.00 | 1.05 |
| Bash | barbarian | Pin | even | 1.09 | 1.02 | 1.06 |
| Bash | barbarian | Charged Blow | even | 1.19 | 0.90 | 1.04 |
| Stun | barbarian | Concussion | horde | 1.33 | 0.80 | 1.03 |
| Stun | barbarian | Crack | boss | 1.16 | 1.12 | 1.14 |
| Stun | barbarian | Aftershock | horde | 1.22 | 1.00 | 1.10 |
| Leap | barbarian | Gather | even | 0.96 | 0.95 | 0.96 |
| Leap | barbarian | Rumble | even | 0.78 | 1.20 | 0.96 |
| Leap | barbarian | Hammerfall | boss | 0.69 | 1.50 | 1.02 |
| Double Throw | barbarian | Return | even | 1.20 | 0.78 | 0.97 |
| Double Throw | barbarian | Great Axe | boss | 0.86 | 1.17 | 1.00 |
| Double Throw | barbarian | Venom | even | 1.11 | 0.94 | 1.02 |
| Whirlwind | barbarian | Cyclone | horde | 1.14 | 0.72 | 0.91 |
| Whirlwind | barbarian | Dervish | even | 1.09 | 1.05 | 1.07 |
| Whirlwind | barbarian | Blazing Path | even | 1.02 | 1.05 | 1.03 |
| War Cry | barbarian | Roar | even | 1.01 | 1.12 | 1.07 |
| War Cry | barbarian | Bellow | boss | 0.77 | 1.70 | 1.15 |
| War Cry | barbarian | Thunder Cry | even | 1.24 | 0.92 | 1.07 |
| Frenzy | barbarian | Round Swing | horde | 1.23 | 0.85 | 1.02 |
| Frenzy | barbarian | Fixation | boss | 0.99 | 1.20 | 1.09 |
| Frenzy | barbarian | Flame Edge | even | 1.15 | 0.90 | 1.02 |
| Concentrate | barbarian | Shatter | horde | 1.48 | 0.80 | 1.09 |
| Concentrate | barbarian | Crush | boss | 1.00 | 1.22 | 1.10 |
| Concentrate | barbarian | Storm Blow | even | 1.22 | 0.90 | 1.05 |
| Berserk | barbarian | Gore | horde | 1.17 | 0.85 | 1.00 |
| Berserk | barbarian | Overhead | boss | 0.95 | 1.21 | 1.07 |
| Berserk | barbarian | Blood Rage ▷ | even | 1.00 | 0.85 | 0.92 |
| Leap Attack | barbarian | Quake | horde | 1.20 | 0.97 | 1.08 |
| Leap Attack | barbarian | Hammerfall | boss | 1.02 | 1.22 | 1.11 |
| Leap Attack | barbarian | Storm Landing | even | 1.14 | 0.90 | 1.01 |
| Lacerator | barbarian | Return | even | 1.29 | 0.84 | 1.04 |
| Lacerator | barbarian | Bullseye | boss | 1.10 | 1.12 | 1.11 |
| Lacerator | barbarian | Storm Axes | even | 1.17 | 0.90 | 1.03 |
| Firestorm | druid | Wildfire | horde | 1.18 | 1.01 | 1.09 |
| Firestorm | druid | Firewall | even | 1.30 | 0.92 | 1.09 |
| Firestorm | druid | Frostfire | even | 0.79 | 1.00 | 0.89 |
| Arctic Blast | druid | Wide Blast | horde | 1.16 | 1.13 | 1.14 |
| Arctic Blast | druid | Ice Lance | even | 1.10 | 0.91 | 1.00 |
| Arctic Blast | druid | Dragon Breath | even | 1.71 | 1.00 | 1.31 |
| Fissure | druid | Wide Fissure | horde | 1.17 | 1.09 | 1.13 |
| Fissure | druid | Rift | boss | 0.69 | 1.20 | 0.91 |
| Fissure | druid | Quake | even | 1.05 | 1.14 | 1.10 |
| Twister | druid | Gale | horde | 1.13 | 0.91 | 1.01 |
| Twister | druid | Dust Devil | even | 1.07 | 0.93 | 1.00 |
| Twister | druid | Vortex | horde | 1.59 | 0.62 | 0.99 |
| Raven | druid | Murder | even | 0.98 | 1.00 | 0.99 |
| Raven | druid | Nightwing | even | 1.03 | 0.96 | 1.00 |
| Raven | druid | Blinding | even | 0.97 | 0.97 | 0.97 |
| Poison Creeper | druid | Thicket | boss | 0.90 | 1.39 | 1.12 |
| Poison Creeper | druid | Strangler | horde | 1.36 | 0.86 | 1.08 |
| Poison Creeper | druid | Spores | even | 1.14 | 0.98 | 1.06 |
| Werewolf | druid | Rend | horde | 1.18 | 0.65 | 0.88 |
| Werewolf | druid | Jugular | boss | 0.68 | 1.20 | 0.91 |
| Werewolf | druid | Storm Claws | even | 1.03 | 0.93 | 0.98 |
| Werebear | druid | Wide Swipe | horde | 1.36 | 0.90 | 1.11 |
| Werebear | druid | Crushing | boss | 0.76 | 1.20 | 0.95 |
| Werebear | druid | Thick Hide ▷ | even | 0.82 | 0.77 | 0.80 |
| Molten Boulder | druid | Avalanche | even | 0.90 | 1.20 | 1.04 |
| Molten Boulder | druid | Magma Core | boss | 1.06 | 1.13 | 1.09 |
| Molten Boulder | druid | Rebound | even | 1.02 | 1.04 | 1.03 |
| Volcano | druid | Lava Bombs | horde | 1.18 | 0.92 | 1.04 |
| Volcano | druid | Caldera | boss | 0.78 | 1.45 | 1.06 |
| Volcano | druid | Lava Flow | even | 0.96 | 0.98 | 0.97 |
| Armageddon | druid | Scorched Earth | even | 0.95 | 1.09 | 1.02 |
| Armageddon | druid | Wrath | boss | 1.13 | 1.14 | 1.14 |
| Armageddon | druid | Hailstorm | even | 1.11 | 1.00 | 1.05 |
| Tornado | druid | Maelstrom | horde | 2.01 | 0.60 | 1.10 |
| Tornado | druid | Eye of the Storm | boss | 1.00 | 1.28 | 1.13 |
| Tornado | druid | Firenado | even | 1.26 | 0.99 | 1.12 |
| Hurricane | druid | Gale Force | even | 0.96 | 0.90 | 0.93 |
| Hurricane | druid | Eye Wall | boss | 0.95 | 1.20 | 1.07 |
| Hurricane | druid | Squall | even | 0.82 | 0.99 | 0.90 |
| Summon Spirit Wolf | druid | Legion | even | 0.98 | 1.04 | 1.01 |
| Summon Spirit Wolf | druid | Champion | even | 0.96 | 1.00 | 0.98 |
| Summon Spirit Wolf | druid | Frost Wolves | even | 1.04 | 0.92 | 0.98 |
| Summon Dire Wolf | druid | Legion | even | 0.97 | 0.99 | 0.98 |
| Summon Dire Wolf | druid | Fenris | even | 1.00 | 1.05 | 1.03 |
| Summon Dire Wolf | druid | Frenzied | even | 0.96 | 0.99 | 0.98 |
| Summon Grizzly | druid | Wild Pack | even | 1.02 | 1.03 | 1.03 |
| Summon Grizzly | druid | Alpha | boss | 1.13 | 1.16 | 1.14 |
| Summon Grizzly | druid | Rabid Pack | even | 1.41 | 0.84 | 1.09 |
| Carrion Vine | druid | Corpse Bloom ▷ | horde | 1.00 | 1.00 | 1.00 |
| Carrion Vine | druid | Nourish ▷ | even | 1.00 | 1.00 | 1.00 |
| Carrion Vine | druid | Hoard ▷ | even | 1.00 | 1.00 | 1.00 |
| Solar Creeper | druid | Sunburst ▷ | horde | 1.00 | 1.00 | 1.00 |
| Solar Creeper | druid | Long Day ▷ | boss | 1.00 | 1.00 | 1.00 |
| Solar Creeper | druid | Stillness ▷ | even | 1.00 | 1.00 | 1.00 |
| Fury | druid | Rampage | even | 1.17 | 0.90 | 1.03 |
| Fury | druid | Lacerate | boss | 0.82 | 1.19 | 0.99 |
| Fury | druid | Storm Fangs | even | 0.90 | 1.03 | 0.96 |
| Maul | druid | Quake Paw | horde | 1.42 | 0.85 | 1.10 |
| Maul | druid | Grudge | boss | 0.68 | 1.26 | 0.93 |
| Maul | druid | Retaliate ▷ | even | 0.64 | 0.56 | 0.60 |
| Shock Wave | druid | Earthquake | even | 0.97 | 0.95 | 0.96 |
| Shock Wave | druid | Tremor | boss | 0.90 | 1.38 | 1.11 |
| Shock Wave | druid | Molten Stomp | even | 1.03 | 0.96 | 0.99 |
| Teeth | necromancer | Barbed | horde | 1.89 | 0.62 | 1.08 |
| Teeth | necromancer | Clench | boss | 1.12 | 1.12 | 1.12 |
| Teeth | necromancer | Splinter | horde | 1.45 | 0.80 | 1.08 |
| Poison Dagger | necromancer | Venom Puff | horde | 1.62 | 0.76 | 1.11 |
| Poison Dagger | necromancer | Gut | boss | 1.11 | 1.12 | 1.12 |
| Poison Dagger | necromancer | Thrown | even | 0.95 | 0.95 | 0.95 |
| Raise Skeleton | necromancer | Legion | even | 1.10 | 1.07 | 1.09 |
| Raise Skeleton | necromancer | Champion | boss | 0.85 | 1.16 | 0.99 |
| Raise Skeleton | necromancer | Burning Dead | even | 1.15 | 1.01 | 1.08 |
| Raise Skeletal Mage | necromancer | Legion | even | 1.05 | 1.03 | 1.04 |
| Raise Skeletal Mage | necromancer | Champion | boss | 1.09 | 1.19 | 1.14 |
| Raise Skeletal Mage | necromancer | Attuned | even | 1.04 | 1.06 | 1.05 |
| Clay Golem | necromancer | Twins | even | 0.89 | 1.10 | 0.99 |
| Clay Golem | necromancer | Mire | even | 0.95 | 0.95 | 0.95 |
| Clay Golem | necromancer | Hulk | boss | 1.02 | 1.25 | 1.13 |
| Bone Spear | necromancer | Boomerang | even | 1.11 | 1.00 | 1.05 |
| Bone Spear | necromancer | Impaler | boss | 0.98 | 1.13 | 1.06 |
| Bone Spear | necromancer | Ossuary | even | 0.93 | 1.04 | 0.98 |
| Bone Spirit | necromancer | Restless | even | 0.94 | 0.90 | 0.92 |
| Bone Spirit | necromancer | Reaper | boss | 0.78 | 1.30 | 1.01 |
| Bone Spirit | necromancer | Spectral Fire | even | 1.05 | 1.00 | 1.02 |
| Poison Explosion | necromancer | Miasma ▷ | horde | – | – | – |
| Poison Explosion | necromancer | Vile Burst ▷ | boss | – | – | – |
| Poison Explosion | necromancer | Fester ▷ | even | – | – | – |
| Poison Nova | necromancer | Plague Wave | even | 0.95 | 0.95 | 0.95 |
| Poison Nova | necromancer | Venom Ring | boss | 1.12 | 1.13 | 1.13 |
| Poison Nova | necromancer | Bone Nova | even | 1.08 | 0.84 | 0.95 |
| Revive | necromancer | Legion ▷ | horde | 1.00 | 1.00 | 1.00 |
| Revive | necromancer | Champion ▷ | boss | 1.00 | 1.00 | 1.00 |
| Revive | necromancer | Martyr ▷ | horde | 1.00 | 1.00 | 1.00 |
| Blood Golem | necromancer | Twins | even | 0.92 | 1.10 | 1.00 |
| Blood Golem | necromancer | Bloodbond ▷ | even | 1.00 | 1.00 | 1.00 |
| Blood Golem | necromancer | Grapple | boss | 1.03 | 1.15 | 1.09 |
| Iron Golem | necromancer | Taunt | even | 0.95 | 0.95 | 0.95 |
| Iron Golem | necromancer | Charged Iron | even | 1.06 | 0.98 | 1.02 |
| Iron Golem | necromancer | Anvil | boss | 0.78 | 1.14 | 0.94 |
| Fire Golem | necromancer | Inferno | even | 1.31 | 0.86 | 1.06 |
| Fire Golem | necromancer | Forge | boss | 0.75 | 1.18 | 0.94 |
| Fire Golem | necromancer | Storm Golem | even | 0.87 | 1.00 | 0.93 |

## Terror 1

| Skill | Class | Option | Lean | Horde × | Boss × | Overall × |
| -- | -- | -- | -- | --: | --: | --: |
| Magic Arrow | amazon | Ricochet | horde | 1.25 | 1.00 | 1.12 |
| Magic Arrow | amazon | Volley | even | 1.06 | 1.05 | 1.05 |
| Magic Arrow | amazon | Lance | even | 1.16 | 0.90 | 1.02 |
| Fire Arrow | amazon | Trail | even | 1.12 | 1.03 | 1.08 |
| Fire Arrow | amazon | Frostfire | even | 1.25 | 1.00 | 1.12 |
| Fire Arrow | amazon | Kindle | boss | 0.91 | 1.20 | 1.04 |
| Cold Arrow | amazon | Split | horde | 1.27 | 0.90 | 1.07 |
| Cold Arrow | amazon | Frostbite | even | 1.05 | 1.05 | 1.05 |
| Cold Arrow | amazon | Rime Trail | even | 1.09 | 1.00 | 1.04 |
| Exploding Arrow | amazon | Cluster | even | 0.93 | 1.04 | 0.98 |
| Exploding Arrow | amazon | Focused | boss | 0.71 | 1.35 | 0.98 |
| Exploding Arrow | amazon | Frostfire | even | 2.30 | 1.00 | 1.52 |
| Multiple Shot | amazon | Ring | horde | 1.95 | 0.62 | 1.10 |
| Multiple Shot | amazon | Narrow | boss | 0.75 | 1.18 | 0.94 |
| Multiple Shot | amazon | Return | even | 0.78 | 1.30 | 1.01 |
| Guided Arrow | amazon | Flock | even | 0.79 | 1.10 | 0.93 |
| Guided Arrow | amazon | Bounty | boss | 1.14 | 1.12 | 1.13 |
| Guided Arrow | amazon | Venom | even | 1.17 | 1.01 | 1.09 |
| Jab | amazon | Cleave | horde | 1.36 | 0.80 | 1.04 |
| Jab | amazon | Storm Edge | even | 0.90 | 1.00 | 0.95 |
| Jab | amazon | Heavy | even | 0.88 | 1.00 | 0.94 |
| Power Strike | amazon | Arc | horde | 1.63 | 0.75 | 1.11 |
| Power Strike | amazon | Frost Edge | even | 1.70 | 1.00 | 1.30 |
| Power Strike | amazon | Overcharge | boss | 1.00 | 1.20 | 1.10 |
| Poison Javelin | amazon | Lob | horde | 1.13 | 1.02 | 1.08 |
| Poison Javelin | amazon | Venom Tip | even | 1.01 | 1.03 | 1.02 |
| Poison Javelin | amazon | Blight | even | 1.01 | 1.10 | 1.05 |
| Impale | amazon | Skewer | horde | 1.28 | 0.85 | 1.04 |
| Impale | amazon | Venom Tip | even | 0.94 | 1.08 | 1.01 |
| Impale | amazon | Slayer | boss | 0.89 | 1.40 | 1.12 |
| Lightning Bolt | amazon | Fork | horde | 1.13 | 0.90 | 1.01 |
| Lightning Bolt | amazon | Frost Javelin | even | 1.42 | 1.00 | 1.19 |
| Lightning Bolt | amazon | Thunderbolt | boss | 0.93 | 1.25 | 1.08 |
| Valkyrie | amazon | Shieldmaidens ▷ | horde | – | – | – |
| Valkyrie | amazon | Huntress ▷ | boss | – | – | – |
| Valkyrie | amazon | Frost Maiden ▷ | even | – | – | – |
| Ice Arrow | amazon | Shatter | horde | 1.11 | 1.00 | 1.06 |
| Ice Arrow | amazon | Deep Freeze | boss | 1.02 | 1.15 | 1.09 |
| Ice Arrow | amazon | Frostburn | even | 2.29 | 1.00 | 1.51 |
| Strafe | amazon | Hail | even | 0.84 | 1.12 | 0.97 |
| Strafe | amazon | Bullseye | boss | 1.10 | 1.12 | 1.11 |
| Strafe | amazon | Frost Volley | even | 1.06 | 1.01 | 1.03 |
| Fend | amazon | Spearwind | horde | 1.44 | 0.75 | 1.04 |
| Fend | amazon | Onslaught | boss | 0.91 | 1.21 | 1.05 |
| Fend | amazon | Storm Edge | even | 1.08 | 1.00 | 1.04 |
| Charged Strike | amazon | Arc ⚠ | horde | 1.58 | 1.00 | 1.26 |
| Charged Strike | amazon | Grounded ⚠ | boss | 1.65 | 1.15 | 1.38 |
| Charged Strike | amazon | Frost Charge | even | 4.37 | 1.00 | 2.09 |
| Lightning Strike | amazon | Branching | horde | 1.21 | 1.00 | 1.10 |
| Lightning Strike | amazon | Grounding | boss | 1.06 | 1.21 | 1.13 |
| Lightning Strike | amazon | Frost Edge | even | 1.74 | 1.00 | 1.32 |
| Plague Javelin | amazon | Lingering | horde | 1.23 | 1.04 | 1.13 |
| Plague Javelin | amazon | Concentrated | boss | 0.89 | 1.11 | 0.99 |
| Plague Javelin | amazon | Pyre | even | 1.12 | 1.04 | 1.08 |
| Lightning Fury | amazon | Chain | even | 1.09 | 1.00 | 1.05 |
| Lightning Fury | amazon | Thunderstrike | boss | 0.71 | 1.50 | 1.03 |
| Lightning Fury | amazon | Frost Fury | even | 2.98 | 1.00 | 1.72 |
| Freezing Arrow | amazon | Frost Field | boss | 0.91 | 1.33 | 1.10 |
| Freezing Arrow | amazon | Focused | boss | 0.98 | 1.25 | 1.11 |
| Freezing Arrow | amazon | Frostfire | even | 6.58 | 1.00 | 2.57 |
| Immolation Arrow | amazon | Firestorm | even | 0.90 | 0.93 | 0.91 |
| Immolation Arrow | amazon | Pyre | boss | 0.81 | 1.13 | 0.96 |
| Immolation Arrow | amazon | Frostfire | even | 2.89 | 1.00 | 1.70 |
| Widowmaker | amazon | Swarm | even | 0.80 | 1.14 | 0.96 |
| Widowmaker | amazon | Fixation | boss | 0.71 | 1.38 | 0.99 |
| Widowmaker | amazon | Black Arrow | even | 1.46 | 0.99 | 1.20 |
| Fire Bolt | sorceress | Split | horde | 1.80 | 0.70 | 1.12 |
| Fire Bolt | sorceress | Frostfire | even | 1.43 | 1.00 | 1.20 |
| Fire Bolt | sorceress | Heavy | boss | 0.72 | 1.15 | 0.91 |
| Ice Bolt | sorceress | Return | horde | 1.44 | 0.71 | 1.01 |
| Ice Bolt | sorceress | Frost Lance | boss | – | 1.10 | 1.10 |
| Ice Bolt | sorceress | Shatter | horde | 1.35 | 0.90 | 1.10 |
| Charged Bolt | sorceress | Lance | boss | 0.74 | 1.14 | 0.92 |
| Charged Bolt | sorceress | Split | horde | 1.64 | 0.79 | 1.13 |
| Charged Bolt | sorceress | Orbit | even | 0.99 | 1.11 | 1.05 |
| Nova | sorceress | Echo | even | 1.00 | 0.98 | 0.99 |
| Nova | sorceress | Cold Snap | even | 0.89 | 1.00 | 0.94 |
| Nova | sorceress | Pulse | even | 0.94 | 0.92 | 0.93 |
| Blaze | sorceress | Wider ⚠ | horde | 1.18 | – | 1.18 |
| Blaze | sorceress | Frost Trail | even | 1.13 | – | 1.13 |
| Blaze | sorceress | Mantle ▷ | even | 5.63 | – | 5.63 |
| Inferno | sorceress | Fan | even | 0.99 | 1.00 | 0.99 |
| Inferno | sorceress | Napalm | even | 0.84 | 1.27 | 1.03 |
| Inferno | sorceress | Frost Breath | even | 1.05 | 1.00 | 1.03 |
| Hydra | sorceress | Legion | horde | 1.26 | 0.99 | 1.12 |
| Hydra | sorceress | Champion | boss | 0.95 | 1.21 | 1.07 |
| Hydra | sorceress | Tri Hydra | even | 0.99 | 0.96 | 0.97 |
| Lightning | sorceress | Fork | horde | 1.44 | 0.80 | 1.07 |
| Lightning | sorceress | Thunderbolt | boss | 1.06 | 1.15 | 1.10 |
| Lightning | sorceress | Firebrand | even | 1.17 | 1.00 | 1.08 |
| Frost Nova | sorceress | Echo | even | 1.03 | 1.00 | 1.02 |
| Frost Nova | sorceress | Deep Freeze | even | 1.02 | 1.00 | 1.01 |
| Frost Nova | sorceress | Pulse | even | 0.94 | 0.91 | 0.92 |
| Ice Blast | sorceress | Ricochet ▷ | horde | – | 0.65 | 0.65 |
| Ice Blast | sorceress | Glacier | boss | – | 1.13 | 1.13 |
| Ice Blast | sorceress | Hellfrost | even | – | 1.00 | 1.00 |
| Fire Ball | sorceress | Cluster | horde | 1.17 | 0.80 | 0.97 |
| Fire Ball | sorceress | Great Ball | boss | 1.03 | 1.15 | 1.09 |
| Fire Ball | sorceress | Frostfire | even | 1.38 | 1.00 | 1.17 |
| Meteor | sorceress | Shower | horde | 1.17 | 0.62 | 0.85 |
| Meteor | sorceress | Comet | boss | 0.68 | 1.65 | 1.06 |
| Meteor | sorceress | Cold Meteor | even | 1.20 | 1.00 | 1.09 |
| Frozen Orb | sorceress | Shatter | horde | 1.33 | 0.80 | 1.03 |
| Frozen Orb | sorceress | Return | boss | 0.92 | 1.20 | 1.05 |
| Frozen Orb | sorceress | Hellfrost | even | 0.93 | 1.00 | 0.96 |
| Chain Lightning | sorceress | Storm Chain | horde | 1.31 | 0.68 | 0.95 |
| Chain Lightning | sorceress | Tether | boss | 0.72 | 1.25 | 0.95 |
| Chain Lightning | sorceress | Fire Arc | even | 1.03 | 1.00 | 1.02 |
| Thunder Storm | sorceress | Wider | horde | 1.32 | 0.65 | 0.93 |
| Thunder Storm | sorceress | Wrath | boss | 0.66 | 1.40 | 0.96 |
| Thunder Storm | sorceress | Frost Storm | even | 0.93 | 1.00 | 0.97 |
| Fire Wall | sorceress | Frostfire | even | 1.37 | 1.00 | 1.17 |
| Fire Wall | sorceress | Crossfire | even | 1.11 | 1.00 | 1.06 |
| Fire Wall | sorceress | Pyre | boss | 0.82 | 1.50 | 1.11 |
| Glacial Spike | sorceress | Avalanche | horde | 1.14 | 1.00 | 1.07 |
| Glacial Spike | sorceress | Icicle | boss | 0.84 | 1.15 | 0.98 |
| Glacial Spike | sorceress | Hellfrost | even | 1.33 | 1.00 | 1.15 |
| Blizzard | sorceress | Hailstorm | boss | 0.74 | 1.70 | 1.12 |
| Blizzard | sorceress | Mantle | even | 0.87 | 1.08 | 0.97 |
| Blizzard | sorceress | Vortex | horde | 1.10 | 0.92 | 1.01 |
| Shiver Armor | sorceress | Reactive ▷ | horde | – | – | – |
| Shiver Armor | sorceress | Duel ▷ | boss | – | – | – |
| Shiver Armor | sorceress | Last Stand ▷ | even | – | – | – |
| Chilling Armor | sorceress | Frost Barrage ▷ | horde | – | – | – |
| Chilling Armor | sorceress | Duel ▷ | boss | – | – | – |
| Chilling Armor | sorceress | Last Stand ▷ | even | – | – | – |
| Blessed Hammer | paladin | Swarm | even | 1.07 | 1.10 | 1.08 |
| Blessed Hammer | paladin | Tight Orbit | even | 0.98 | 1.09 | 1.03 |
| Blessed Hammer | paladin | Return | even | 0.99 | 0.86 | 0.92 |
| Holy Bolt | paladin | Fan | horde | 1.11 | 1.12 | 1.12 |
| Holy Bolt | paladin | Lance | boss | 1.05 | 1.23 | 1.14 |
| Holy Bolt | paladin | Ricochet | even | 0.97 | 1.00 | 0.98 |
| Zeal | paladin | Cleave | horde | 1.22 | 0.80 | 0.99 |
| Zeal | paladin | Focus | boss | 1.05 | 1.15 | 1.10 |
| Zeal | paladin | Holy Edge | even | 1.19 | 0.94 | 1.06 |
| Charge | paladin | Arrival | horde | 1.17 | 0.74 | 0.93 |
| Charge | paladin | Lance | boss | 1.00 | 1.27 | 1.12 |
| Charge | paladin | Trail | even | 1.05 | 0.82 | 0.93 |
| Holy Shield | paladin | Retribution ▷ | horde | – | – | – |
| Holy Shield | paladin | Ward ▷ | even | – | – | – |
| Smite | paladin | Rebound | horde | 1.37 | 0.85 | 1.08 |
| Smite | paladin | Pin | even | 1.15 | 1.05 | 1.10 |
| Smite | paladin | Holy Edge | even | 1.26 | 0.94 | 1.09 |
| Sacrifice | paladin | Bloodletting | horde | 1.13 | 0.80 | 0.95 |
| Sacrifice | paladin | Martyr | even | 0.99 | 0.90 | 0.94 |
| Sacrifice | paladin | Atonement | even | 1.01 | 0.95 | 0.98 |
| Vengeance | paladin | Burst | horde | 1.24 | 1.00 | 1.11 |
| Vengeance | paladin | Focused | boss | 0.77 | 1.25 | 0.98 |
| Vengeance | paladin | Attuned | even | 1.30 | 0.85 | 1.05 |
| Zakarum's Hand | paladin | Swarm | even | 1.08 | 1.06 | 1.07 |
| Zakarum's Hand | paladin | Tight Orbit | boss | 0.96 | 1.35 | 1.14 |
| Zakarum's Hand | paladin | Hammerfall | even | 1.09 | 1.00 | 1.04 |
| Fist of the Heavens | paladin | Storm | horde | 1.36 | 0.75 | 1.01 |
| Fist of the Heavens | paladin | Judgement | boss | 0.84 | 1.11 | 0.97 |
| Fist of the Heavens | paladin | Twin Strike | even | 1.09 | 1.02 | 1.05 |
| Passion | paladin | Sweep | horde | 1.24 | 0.80 | 1.00 |
| Passion | paladin | Fervor | boss | 1.03 | 1.25 | 1.14 |
| Passion | paladin | Holy Edge | even | 0.99 | 1.07 | 1.03 |
| Herald of Zakarum | paladin | Crusade | even | 0.86 | 1.07 | 0.96 |
| Herald of Zakarum | paladin | Lance | boss | 1.00 | 1.23 | 1.11 |
| Herald of Zakarum | paladin | Trail | even | 0.92 | 1.07 | 0.99 |
| Exile | paladin | Echo | even | 1.04 | 1.11 | 1.08 |
| Exile | paladin | Focused | boss | 0.81 | 1.20 | 0.98 |
| Exile | paladin | Retribution ▷ | even | – | 0.00 | 0.00 |
| Rusthandle | paladin | Cascade | horde | 1.11 | 1.00 | 1.06 |
| Rusthandle | paladin | Duel | boss | 1.00 | 1.20 | 1.10 |
| Rusthandle | paladin | Attuned | even | 1.07 | 0.85 | 0.95 |
| Alma Negra | paladin | Wide Wave | horde | 1.21 | 1.00 | 1.10 |
| Alma Negra | paladin | Fault Line | even | 0.92 | 1.00 | 0.96 |
| Alma Negra | paladin | Holy Edge | even | 1.00 | 1.07 | 1.04 |
| Bloodrise | paladin | Whirl | horde | 1.24 | 1.00 | 1.12 |
| Bloodrise | paladin | Martyr | even | 1.08 | 0.90 | 0.98 |
| Bloodrise | paladin | Hemorrhage | even | 0.98 | 1.00 | 0.99 |
| Fire Blast | assassin | Cluster | horde | 1.24 | 0.70 | 0.93 |
| Fire Blast | assassin | Napalm | even | 0.98 | 1.10 | 1.04 |
| Fire Blast | assassin | Sticky | boss | 0.68 | 1.15 | 0.88 |
| Shock Web | assassin | Wide Net | horde | 1.16 | 0.78 | 0.95 |
| Shock Web | assassin | Creeping | even | 0.99 | 1.01 | 1.00 |
| Shock Web | assassin | Snare | boss | 1.10 | 1.12 | 1.11 |
| Charged Bolt Sentry | assassin | Legion | horde | 1.18 | 0.87 | 1.01 |
| Charged Bolt Sentry | assassin | Overload | even | 0.98 | 1.10 | 1.04 |
| Charged Bolt Sentry | assassin | Lance | even | 1.13 | 0.97 | 1.05 |
| Blade Sentinel | assassin | Twin | even | 0.94 | 0.95 | 0.94 |
| Blade Sentinel | assassin | Orbit | horde | 1.56 | 0.62 | 0.99 |
| Blade Sentinel | assassin | Keen Edge | boss | 0.65 | 1.20 | 0.88 |
| Tiger Strike | assassin | Shockwave | horde | 1.49 | 0.77 | 1.07 |
| Tiger Strike | assassin | Pounce | even | 0.79 | 1.03 | 0.90 |
| Tiger Strike | assassin | Patience | boss | 0.80 | 1.17 | 0.96 |
| Cobra Strike | assassin | Spit | horde | 1.18 | 1.00 | 1.09 |
| Cobra Strike | assassin | Quick Drain | even | 0.95 | 0.97 | 0.96 |
| Cobra Strike | assassin | Fang | boss | 0.90 | 1.23 | 1.05 |
| Fists of Fire | assassin | Flare | even | 1.12 | 0.97 | 1.04 |
| Fists of Fire | assassin | Embers | even | 1.11 | 0.90 | 1.00 |
| Fists of Fire | assassin | Sear | boss | 0.77 | 1.15 | 0.94 |
| Dragon Talon | assassin | Sweep | horde | 1.27 | 1.00 | 1.13 |
| Dragon Talon | assassin | Ember Heel | even | 0.91 | 0.99 | 0.95 |
| Dragon Talon | assassin | Crack | boss | 1.04 | 1.19 | 1.11 |
| Psychic Hammer | assassin | Quake | horde | 1.27 | 1.00 | 1.12 |
| Psychic Hammer | assassin | Echo | even | 0.96 | 0.96 | 0.96 |
| Psychic Hammer | assassin | Maul | boss | 1.04 | 1.18 | 1.11 |
| Shadow Warrior | assassin | Legion | horde | 0.91 | – | 0.91 |
| Shadow Warrior | assassin | Martyr ▷ | even | 1.00 | – | 1.00 |
| Shadow Warrior | assassin | Stalker | boss | 0.92 | – | 0.92 |
| Wake of Fire | assassin | Ring | horde | 1.81 | 0.65 | 1.09 |
| Wake of Fire | assassin | Overload | even | 1.09 | 0.90 | 0.99 |
| Wake of Fire | assassin | Tight Wave | boss | 0.73 | 1.35 | 1.00 |
| Wake of Inferno | assassin | Fan | even | 1.08 | 1.11 | 1.10 |
| Wake of Inferno | assassin | Brazier | even | 1.03 | 1.00 | 1.01 |
| Wake of Inferno | assassin | Blowtorch | even | 1.11 | 1.00 | 1.05 |
| Lightning Sentry | assassin | Fork | even | 1.11 | 0.98 | 1.04 |
| Lightning Sentry | assassin | Overload | even | 1.10 | 1.02 | 1.06 |
| Lightning Sentry | assassin | Hunter | even | 1.27 | 0.95 | 1.10 |
| Death Sentry | assassin | Chain Blast ▷ | horde | 1.00 | 1.00 | 1.00 |
| Death Sentry | assassin | Pyre | even | 1.22 | 0.94 | 1.07 |
| Death Sentry | assassin | Overcharge | boss | 1.10 | 1.15 | 1.12 |
| Blade Fury | assassin | Hail | even | 1.08 | 1.03 | 1.05 |
| Blade Fury | assassin | Return | even | 1.05 | 1.09 | 1.07 |
| Blade Fury | assassin | Bullseye | boss | 1.09 | 1.12 | 1.10 |
| Blade Shield | assassin | Storm | horde | 1.12 | 0.79 | 0.94 |
| Blade Shield | assassin | Burst | even | 1.08 | 1.09 | 1.09 |
| Blade Shield | assassin | Hunt | boss | 1.00 | 1.10 | 1.05 |
| Phoenix Strike | assassin | Tempest | horde | 1.18 | 0.95 | 1.06 |
| Phoenix Strike | assassin | Rebirth | even | 0.95 | 1.09 | 1.02 |
| Phoenix Strike | assassin | Ember | boss | 0.76 | 1.29 | 0.99 |
| Claws of Thunder | assassin | Chain | even | 0.93 | 0.97 | 0.95 |
| Claws of Thunder | assassin | Static | even | 0.89 | 0.96 | 0.92 |
| Claws of Thunder | assassin | Thunderclap | boss | 0.72 | 1.18 | 0.92 |
| Blades of Ice | assassin | Shards | horde | 1.18 | 1.00 | 1.09 |
| Blades of Ice | assassin | Frostfire | even | 1.21 | 1.03 | 1.12 |
| Blades of Ice | assassin | Deep Cold | boss | 0.74 | 1.14 | 0.92 |
| Dragon Claw | assassin | Cleave | horde | 1.13 | 1.00 | 1.06 |
| Dragon Claw | assassin | Storm Claw | even | 1.08 | 0.99 | 1.04 |
| Dragon Claw | assassin | Slayer | boss | 0.61 | 1.20 | 0.86 |
| Dragon Tail | assassin | Wide Tail | horde | 1.14 | 0.97 | 1.06 |
| Dragon Tail | assassin | Searing | even | 0.84 | 1.15 | 0.99 |
| Dragon Tail | assassin | Focused Tail | boss | 0.63 | 1.38 | 0.93 |
| Dragon Flight | assassin | Arrival | horde | 1.14 | 0.80 | 0.95 |
| Dragon Flight | assassin | Twin Kick | even | 1.28 | 0.94 | 1.10 |
| Dragon Flight | assassin | Hunter | boss | 0.85 | 1.30 | 1.05 |
| Mind Blast | assassin | Wide Mind | horde | 1.25 | 0.75 | 0.97 |
| Mind Blast | assassin | Echo | even | 1.07 | 1.00 | 1.04 |
| Mind Blast | assassin | Focus | boss | 0.62 | 1.70 | 1.02 |
| Shadow Master | assassin | Legion | horde | 1.11 | – | 1.11 |
| Shadow Master | assassin | Martyr ▷ | even | 1.00 | – | 1.00 |
| Shadow Master | assassin | Stalker | boss | 0.86 | – | 0.86 |
| Double Swing | barbarian | Earthsplit | even | 0.95 | 1.02 | 0.98 |
| Double Swing | barbarian | Headsman | boss | 0.75 | 1.35 | 1.00 |
| Double Swing | barbarian | Storm Edge | even | 1.12 | 0.92 | 1.02 |
| Bash | barbarian | Hurl | even | 0.96 | 1.00 | 0.98 |
| Bash | barbarian | Pin | even | 0.96 | 1.02 | 0.99 |
| Bash | barbarian | Charged Blow | even | 1.18 | 0.92 | 1.04 |
| Stun | barbarian | Concussion | horde | 1.42 | 0.80 | 1.06 |
| Stun | barbarian | Crack | boss | 1.16 | 1.12 | 1.14 |
| Stun | barbarian | Aftershock | horde | 1.15 | 1.00 | 1.07 |
| Leap | barbarian | Gather | even | 0.95 | 0.95 | 0.95 |
| Leap | barbarian | Rumble | even | 0.78 | 1.12 | 0.93 |
| Leap | barbarian | Hammerfall | boss | 0.68 | 1.50 | 1.01 |
| Double Throw | barbarian | Return | even | 1.21 | 0.80 | 0.99 |
| Double Throw | barbarian | Great Axe | boss | 0.83 | 1.22 | 1.01 |
| Double Throw | barbarian | Venom | even | 1.12 | 0.95 | 1.03 |
| Whirlwind | barbarian | Cyclone | horde | 1.11 | 0.72 | 0.89 |
| Whirlwind | barbarian | Dervish | even | 1.10 | 1.01 | 1.05 |
| Whirlwind | barbarian | Blazing Path | even | 1.07 | 1.08 | 1.07 |
| War Cry | barbarian | Roar | even | 0.92 | 1.17 | 1.03 |
| War Cry | barbarian | Bellow | boss | 0.74 | 1.70 | 1.12 |
| War Cry | barbarian | Thunder Cry | even | 1.23 | 0.92 | 1.06 |
| Frenzy | barbarian | Round Swing | horde | 1.18 | 0.85 | 1.00 |
| Frenzy | barbarian | Fixation | boss | 0.96 | 1.20 | 1.07 |
| Frenzy | barbarian | Flame Edge | even | 1.05 | 0.92 | 0.98 |
| Concentrate | barbarian | Shatter | horde | 1.49 | 0.80 | 1.09 |
| Concentrate | barbarian | Crush | boss | 0.99 | 1.23 | 1.10 |
| Concentrate | barbarian | Storm Blow | even | 1.24 | 0.92 | 1.07 |
| Berserk | barbarian | Gore | horde | 1.37 | 0.85 | 1.08 |
| Berserk | barbarian | Overhead | boss | 0.82 | 1.10 | 0.95 |
| Berserk | barbarian | Blood Rage ▷ | even | 1.00 | 0.85 | 0.92 |
| Leap Attack | barbarian | Quake | horde | 1.23 | 0.84 | 1.02 |
| Leap Attack | barbarian | Hammerfall | boss | 1.04 | 1.22 | 1.12 |
| Leap Attack | barbarian | Storm Landing | even | 1.17 | 0.92 | 1.04 |
| Lacerator | barbarian | Return | even | 1.21 | 0.81 | 0.99 |
| Lacerator | barbarian | Bullseye | boss | 1.05 | 1.12 | 1.09 |
| Lacerator | barbarian | Storm Axes | even | 1.08 | 0.92 | 1.00 |
| Firestorm | druid | Wildfire | horde | 1.13 | 1.01 | 1.07 |
| Firestorm | druid | Firewall | even | 1.28 | 0.92 | 1.08 |
| Firestorm | druid | Frostfire | even | 0.81 | 1.00 | 0.90 |
| Arctic Blast | druid | Wide Blast | horde | 1.15 | 1.12 | 1.14 |
| Arctic Blast | druid | Ice Lance | even | 1.10 | 0.92 | 1.01 |
| Arctic Blast | druid | Dragon Breath | even | 1.66 | 1.00 | 1.28 |
| Fissure | druid | Wide Fissure | horde | 1.14 | 1.15 | 1.15 |
| Fissure | druid | Rift | boss | 0.66 | 1.19 | 0.89 |
| Fissure | druid | Quake | even | 1.03 | 1.15 | 1.09 |
| Twister | druid | Gale | horde | 1.14 | 0.94 | 1.03 |
| Twister | druid | Dust Devil | even | 1.21 | 0.91 | 1.05 |
| Twister | druid | Vortex | horde | 1.63 | 0.62 | 1.01 |
| Raven | druid | Murder | even | 0.99 | 1.02 | 1.00 |
| Raven | druid | Nightwing | even | 1.06 | 0.96 | 1.01 |
| Raven | druid | Blinding | even | 0.97 | 0.97 | 0.97 |
| Poison Creeper | druid | Thicket | boss | 0.90 | 1.41 | 1.12 |
| Poison Creeper | druid | Strangler | horde | 1.23 | 0.84 | 1.02 |
| Poison Creeper | druid | Spores | even | 1.22 | 0.98 | 1.09 |
| Werewolf | druid | Rend | horde | 1.22 | 0.65 | 0.89 |
| Werewolf | druid | Jugular | boss | 0.65 | 1.20 | 0.89 |
| Werewolf | druid | Storm Claws | even | 1.04 | 0.95 | 0.99 |
| Werebear | druid | Wide Swipe | horde | 1.19 | 0.90 | 1.04 |
| Werebear | druid | Crushing | boss | 0.71 | 1.20 | 0.92 |
| Werebear | druid | Thick Hide ▷ | even | 0.87 | 0.81 | 0.84 |
| Molten Boulder | druid | Avalanche | even | 0.97 | 1.18 | 1.07 |
| Molten Boulder | druid | Magma Core | boss | 1.10 | 1.11 | 1.11 |
| Molten Boulder | druid | Rebound | even | 1.01 | 1.03 | 1.02 |
| Volcano | druid | Lava Bombs | horde | 1.15 | 0.96 | 1.05 |
| Volcano | druid | Caldera | boss | 0.72 | 1.55 | 1.05 |
| Volcano | druid | Lava Flow | even | 0.97 | 1.08 | 1.02 |
| Armageddon | druid | Scorched Earth | even | 1.00 | 1.09 | 1.04 |
| Armageddon | druid | Wrath | boss | 1.05 | 1.14 | 1.10 |
| Armageddon | druid | Hailstorm | even | 1.07 | 1.00 | 1.03 |
| Tornado | druid | Maelstrom | horde | 1.71 | 0.60 | 1.01 |
| Tornado | druid | Eye of the Storm | boss | 1.00 | 1.32 | 1.15 |
| Tornado | druid | Firenado | even | 1.17 | 1.04 | 1.11 |
| Hurricane | druid | Gale Force | even | 0.93 | 0.90 | 0.92 |
| Hurricane | druid | Eye Wall | boss | 0.90 | 1.20 | 1.04 |
| Hurricane | druid | Squall | even | 1.11 | 0.99 | 1.05 |
| Summon Spirit Wolf | druid | Legion | even | 1.13 | 1.05 | 1.09 |
| Summon Spirit Wolf | druid | Champion | even | 1.15 | 1.00 | 1.07 |
| Summon Spirit Wolf | druid | Frost Wolves | even | 1.06 | 0.92 | 0.99 |
| Summon Dire Wolf | druid | Legion | even | 0.98 | 1.00 | 0.99 |
| Summon Dire Wolf | druid | Fenris | even | 1.08 | 1.05 | 1.07 |
| Summon Dire Wolf | druid | Frenzied | even | 0.95 | 0.98 | 0.97 |
| Summon Grizzly | druid | Wild Pack | even | 0.92 | 1.05 | 0.98 |
| Summon Grizzly | druid | Alpha | boss | 1.11 | 1.16 | 1.13 |
| Summon Grizzly | druid | Rabid Pack | even | 1.02 | 0.84 | 0.93 |
| Carrion Vine | druid | Corpse Bloom ▷ | horde | 1.00 | 1.00 | 1.00 |
| Carrion Vine | druid | Nourish ▷ | even | 1.00 | 1.00 | 1.00 |
| Carrion Vine | druid | Hoard ▷ | even | 1.00 | 1.00 | 1.00 |
| Solar Creeper | druid | Sunburst ▷ | horde | 1.00 | 1.00 | 1.00 |
| Solar Creeper | druid | Long Day ▷ | boss | 1.00 | 1.00 | 1.00 |
| Solar Creeper | druid | Stillness ▷ | even | 1.00 | 1.00 | 1.00 |
| Fury | druid | Rampage | even | 1.22 | 0.90 | 1.05 |
| Fury | druid | Lacerate | boss | 0.95 | 1.19 | 1.06 |
| Fury | druid | Storm Fangs | even | 0.87 | 1.01 | 0.93 |
| Maul | druid | Quake Paw | horde | 1.40 | 0.85 | 1.09 |
| Maul | druid | Grudge | boss | 0.71 | 1.27 | 0.94 |
| Maul | druid | Retaliate ▷ | even | 0.65 | 0.56 | 0.60 |
| Shock Wave | druid | Earthquake | even | 1.07 | 0.95 | 1.01 |
| Shock Wave | druid | Tremor | boss | 0.86 | 1.39 | 1.09 |
| Shock Wave | druid | Molten Stomp | even | 1.15 | 0.91 | 1.02 |
| Teeth | necromancer | Barbed | horde | 1.88 | 0.62 | 1.08 |
| Teeth | necromancer | Clench | boss | 1.13 | 1.12 | 1.13 |
| Teeth | necromancer | Splinter | horde | 1.45 | 0.80 | 1.08 |
| Poison Dagger | necromancer | Venom Puff | horde | 1.61 | 0.76 | 1.11 |
| Poison Dagger | necromancer | Gut | boss | 1.11 | 1.12 | 1.12 |
| Poison Dagger | necromancer | Thrown | even | 0.95 | 0.95 | 0.95 |
| Raise Skeleton | necromancer | Legion | even | 1.03 | 1.06 | 1.05 |
| Raise Skeleton | necromancer | Champion | boss | 0.85 | 1.15 | 0.99 |
| Raise Skeleton | necromancer | Burning Dead | even | 1.08 | 1.01 | 1.04 |
| Raise Skeletal Mage | necromancer | Legion | even | 1.04 | 1.03 | 1.03 |
| Raise Skeletal Mage | necromancer | Champion | boss | 0.75 | 1.20 | 0.95 |
| Raise Skeletal Mage | necromancer | Attuned | even | 0.94 | 1.06 | 1.00 |
| Clay Golem | necromancer | Twins | even | 0.91 | 1.10 | 1.00 |
| Clay Golem | necromancer | Mire | even | 0.95 | 0.95 | 0.95 |
| Clay Golem | necromancer | Hulk | boss | 1.02 | 1.25 | 1.13 |
| Bone Spear | necromancer | Boomerang | even | 1.12 | 1.00 | 1.06 |
| Bone Spear | necromancer | Impaler | boss | 1.15 | 1.12 | 1.13 |
| Bone Spear | necromancer | Ossuary | even | 0.98 | 1.04 | 1.01 |
| Bone Spirit | necromancer | Restless | even | 0.92 | 0.90 | 0.91 |
| Bone Spirit | necromancer | Reaper | boss | 0.78 | 1.30 | 1.01 |
| Bone Spirit | necromancer | Spectral Fire | even | 1.01 | 1.00 | 1.00 |
| Poison Explosion | necromancer | Miasma ▷ | horde | – | – | – |
| Poison Explosion | necromancer | Vile Burst ▷ | boss | – | – | – |
| Poison Explosion | necromancer | Fester ▷ | even | – | – | – |
| Poison Nova | necromancer | Plague Wave | even | 0.95 | 0.95 | 0.95 |
| Poison Nova | necromancer | Venom Ring | boss | 1.12 | 1.13 | 1.13 |
| Poison Nova | necromancer | Bone Nova | even | 1.13 | 0.85 | 0.98 |
| Revive | necromancer | Legion ▷ | horde | 1.00 | 1.00 | 1.00 |
| Revive | necromancer | Champion ▷ | boss | 1.00 | 1.00 | 1.00 |
| Revive | necromancer | Martyr ▷ | horde | 1.00 | 1.00 | 1.00 |
| Blood Golem | necromancer | Twins | even | 0.91 | 1.10 | 1.00 |
| Blood Golem | necromancer | Bloodbond ▷ | even | 1.00 | 1.00 | 1.00 |
| Blood Golem | necromancer | Grapple | boss | 1.03 | 1.15 | 1.09 |
| Iron Golem | necromancer | Taunt | even | 0.95 | 0.95 | 0.95 |
| Iron Golem | necromancer | Charged Iron | even | 1.06 | 0.98 | 1.02 |
| Iron Golem | necromancer | Anvil | boss | 0.78 | 1.14 | 0.94 |
| Fire Golem | necromancer | Inferno | even | 1.37 | 0.86 | 1.09 |
| Fire Golem | necromancer | Forge | boss | 0.83 | 1.18 | 0.99 |
| Fire Golem | necromancer | Storm Golem | even | 1.02 | 1.00 | 1.01 |

## Terror 4

| Skill | Class | Option | Lean | Horde × | Boss × | Overall × |
| -- | -- | -- | -- | --: | --: | --: |
| Magic Arrow | amazon | Ricochet ⚠ | horde | 1.37 | 1.00 | 1.17 |
| Magic Arrow | amazon | Volley | even | 1.05 | 1.05 | 1.05 |
| Magic Arrow | amazon | Lance | even | 1.20 | 0.90 | 1.04 |
| Fire Arrow | amazon | Trail | even | 1.11 | 1.03 | 1.07 |
| Fire Arrow | amazon | Frostfire | even | 1.23 | 1.00 | 1.11 |
| Fire Arrow | amazon | Kindle | boss | 1.08 | 1.20 | 1.14 |
| Cold Arrow | amazon | Split ⚠ | horde | 1.53 | 0.90 | 1.17 |
| Cold Arrow | amazon | Frostbite | even | 0.94 | 1.05 | 0.99 |
| Cold Arrow | amazon | Rime Trail | even | 1.15 | 1.00 | 1.07 |
| Exploding Arrow | amazon | Cluster | even | 0.81 | 1.04 | 0.92 |
| Exploding Arrow | amazon | Focused | boss | 0.79 | 1.35 | 1.03 |
| Exploding Arrow | amazon | Frostfire | even | 2.32 | 1.00 | 1.52 |
| Multiple Shot | amazon | Ring | horde | 1.97 | 0.62 | 1.10 |
| Multiple Shot | amazon | Narrow | boss | 0.75 | 1.18 | 0.94 |
| Multiple Shot | amazon | Return | even | 0.78 | 1.30 | 1.01 |
| Guided Arrow | amazon | Flock | even | 0.77 | 1.10 | 0.92 |
| Guided Arrow | amazon | Bounty ⚠ | boss | 1.21 | 1.12 | 1.16 |
| Guided Arrow | amazon | Venom | even | 1.31 | 1.01 | 1.15 |
| Jab | amazon | Cleave | horde | 1.35 | 0.80 | 1.04 |
| Jab | amazon | Storm Edge | even | 0.82 | 1.00 | 0.90 |
| Jab | amazon | Heavy | even | 0.81 | 1.00 | 0.90 |
| Power Strike | amazon | Arc ⚠ | horde | 1.87 | 0.75 | 1.18 |
| Power Strike | amazon | Frost Edge | even | 1.85 | 1.00 | 1.36 |
| Power Strike | amazon | Overcharge | boss | 1.01 | 1.20 | 1.10 |
| Poison Javelin | amazon | Lob | horde | 1.13 | 1.02 | 1.08 |
| Poison Javelin | amazon | Venom Tip | even | 1.03 | 1.03 | 1.03 |
| Poison Javelin | amazon | Blight | even | 0.96 | 1.10 | 1.03 |
| Impale | amazon | Skewer | horde | 1.32 | 0.85 | 1.06 |
| Impale | amazon | Venom Tip ⚠ | even | 0.71 | 1.08 | 0.88 |
| Impale | amazon | Slayer | boss | 0.88 | 1.40 | 1.11 |
| Lightning Bolt | amazon | Fork | horde | 1.19 | 0.90 | 1.04 |
| Lightning Bolt | amazon | Frost Javelin | even | 1.52 | 1.00 | 1.23 |
| Lightning Bolt | amazon | Thunderbolt | boss | 1.02 | 1.25 | 1.13 |
| Valkyrie | amazon | Shieldmaidens ▷ | horde | – | – | – |
| Valkyrie | amazon | Huntress ▷ | boss | – | – | – |
| Valkyrie | amazon | Frost Maiden ▷ | even | – | – | – |
| Ice Arrow | amazon | Shatter | horde | 1.31 | 1.00 | 1.14 |
| Ice Arrow | amazon | Deep Freeze | boss | 1.00 | 1.15 | 1.07 |
| Ice Arrow | amazon | Frostburn | even | 2.05 | 1.00 | 1.43 |
| Strafe | amazon | Hail | even | 0.86 | 1.12 | 0.98 |
| Strafe | amazon | Bullseye | boss | 1.12 | 1.12 | 1.12 |
| Strafe | amazon | Frost Volley | even | 1.06 | 1.01 | 1.03 |
| Fend | amazon | Spearwind | horde | 1.31 | 0.75 | 0.99 |
| Fend | amazon | Onslaught | boss | 0.83 | 1.21 | 1.00 |
| Fend | amazon | Storm Edge | even | 1.01 | 1.00 | 1.00 |
| Charged Strike | amazon | Arc ⚠ | horde | 2.24 | 1.00 | 1.50 |
| Charged Strike | amazon | Grounded ⚠ | boss | 1.66 | 1.15 | 1.38 |
| Charged Strike | amazon | Frost Charge | even | 3.98 | 1.00 | 1.99 |
| Lightning Strike | amazon | Branching | horde | 1.21 | 1.00 | 1.10 |
| Lightning Strike | amazon | Grounding | boss | 1.07 | 1.21 | 1.13 |
| Lightning Strike | amazon | Frost Edge | even | 1.66 | 1.00 | 1.29 |
| Plague Javelin | amazon | Lingering | horde | 1.17 | 1.04 | 1.11 |
| Plague Javelin | amazon | Concentrated | boss | 0.86 | 1.11 | 0.98 |
| Plague Javelin | amazon | Pyre | even | 1.13 | 1.04 | 1.09 |
| Lightning Fury | amazon | Chain | even | 0.99 | 1.00 | 1.00 |
| Lightning Fury | amazon | Thunderstrike | boss | 0.69 | 1.50 | 1.02 |
| Lightning Fury | amazon | Frost Fury | even | 2.86 | 1.00 | 1.69 |
| Freezing Arrow | amazon | Frost Field ⚠ | boss | 0.57 | 1.33 | 0.87 |
| Freezing Arrow | amazon | Focused | boss | 0.97 | 1.25 | 1.10 |
| Freezing Arrow | amazon | Frostfire | even | 6.42 | 1.00 | 2.53 |
| Immolation Arrow | amazon | Firestorm | even | 0.98 | 0.93 | 0.96 |
| Immolation Arrow | amazon | Pyre | boss | 0.96 | 1.13 | 1.04 |
| Immolation Arrow | amazon | Frostfire | even | 3.10 | 1.00 | 1.76 |
| Widowmaker | amazon | Swarm | even | 0.77 | 1.14 | 0.94 |
| Widowmaker | amazon | Fixation | boss | 0.68 | 1.38 | 0.97 |
| Widowmaker | amazon | Black Arrow | even | 1.40 | 0.99 | 1.18 |
| Fire Bolt | sorceress | Split ⚠ | horde | 1.95 | 0.70 | 1.17 |
| Fire Bolt | sorceress | Frostfire | even | 1.36 | 1.00 | 1.17 |
| Fire Bolt | sorceress | Heavy | boss | 0.73 | 1.15 | 0.92 |
| Ice Bolt | sorceress | Return | horde | 1.44 | 0.71 | 1.01 |
| Ice Bolt | sorceress | Frost Lance | boss | – | 1.10 | 1.10 |
| Ice Bolt | sorceress | Shatter | horde | 1.35 | 0.90 | 1.10 |
| Charged Bolt | sorceress | Lance | boss | 0.96 | 1.14 | 1.05 |
| Charged Bolt | sorceress | Split | horde | 1.34 | 0.79 | 1.03 |
| Charged Bolt | sorceress | Orbit | even | 0.91 | 1.11 | 1.01 |
| Nova | sorceress | Echo | even | 1.00 | 0.98 | 0.99 |
| Nova | sorceress | Cold Snap | even | 0.89 | 1.00 | 0.94 |
| Nova | sorceress | Pulse | even | 0.94 | 0.92 | 0.93 |
| Blaze | sorceress | Wider | horde | 1.09 | – | 1.09 |
| Blaze | sorceress | Frost Trail | even | 1.08 | – | 1.08 |
| Blaze | sorceress | Mantle ▷ | even | 5.79 | – | 5.79 |
| Inferno | sorceress | Fan | even | 0.99 | 1.00 | 1.00 |
| Inferno | sorceress | Napalm | even | 0.83 | 1.27 | 1.03 |
| Inferno | sorceress | Frost Breath | even | 1.14 | 1.00 | 1.07 |
| Hydra | sorceress | Legion | horde | 1.26 | 0.99 | 1.12 |
| Hydra | sorceress | Champion | boss | 0.95 | 1.21 | 1.07 |
| Hydra | sorceress | Tri Hydra | even | 0.99 | 0.96 | 0.97 |
| Lightning | sorceress | Fork | horde | 1.42 | 0.80 | 1.06 |
| Lightning | sorceress | Thunderbolt | boss | 0.99 | 1.15 | 1.07 |
| Lightning | sorceress | Firebrand | even | 1.12 | 1.00 | 1.06 |
| Frost Nova | sorceress | Echo | even | 1.03 | 1.00 | 1.02 |
| Frost Nova | sorceress | Deep Freeze | even | 1.02 | 1.00 | 1.01 |
| Frost Nova | sorceress | Pulse | even | 0.94 | 0.91 | 0.92 |
| Ice Blast | sorceress | Ricochet ▷ | horde | – | 0.65 | 0.65 |
| Ice Blast | sorceress | Glacier | boss | – | 1.13 | 1.13 |
| Ice Blast | sorceress | Hellfrost | even | – | 1.00 | 1.00 |
| Fire Ball | sorceress | Cluster | horde | 1.32 | 0.80 | 1.03 |
| Fire Ball | sorceress | Great Ball | boss | 1.09 | 1.15 | 1.12 |
| Fire Ball | sorceress | Frostfire | even | 1.46 | 1.00 | 1.21 |
| Meteor | sorceress | Shower | horde | 1.42 | 0.62 | 0.94 |
| Meteor | sorceress | Comet | boss | 0.71 | 1.65 | 1.08 |
| Meteor | sorceress | Cold Meteor | even | 1.27 | 1.00 | 1.13 |
| Frozen Orb | sorceress | Shatter | horde | 1.22 | 0.80 | 0.99 |
| Frozen Orb | sorceress | Return | boss | 0.89 | 1.20 | 1.03 |
| Frozen Orb | sorceress | Hellfrost | even | 0.87 | 1.00 | 0.93 |
| Chain Lightning | sorceress | Storm Chain | horde | 1.36 | 0.68 | 0.96 |
| Chain Lightning | sorceress | Tether | boss | 0.75 | 1.25 | 0.97 |
| Chain Lightning | sorceress | Fire Arc | even | 1.08 | 1.00 | 1.04 |
| Thunder Storm | sorceress | Wider | horde | 1.29 | 0.65 | 0.92 |
| Thunder Storm | sorceress | Wrath | boss | 0.67 | 1.40 | 0.97 |
| Thunder Storm | sorceress | Frost Storm | even | 0.92 | 1.00 | 0.96 |
| Fire Wall | sorceress | Frostfire | even | 1.13 | 1.00 | 1.06 |
| Fire Wall | sorceress | Crossfire | even | 0.99 | 1.00 | 1.00 |
| Fire Wall | sorceress | Pyre | boss | 0.78 | 1.50 | 1.08 |
| Glacial Spike | sorceress | Avalanche | horde | 1.25 | 1.00 | 1.12 |
| Glacial Spike | sorceress | Icicle | boss | 0.91 | 1.15 | 1.03 |
| Glacial Spike | sorceress | Hellfrost | even | 1.35 | 1.00 | 1.16 |
| Blizzard | sorceress | Hailstorm | boss | 0.74 | 1.70 | 1.12 |
| Blizzard | sorceress | Mantle | even | 0.96 | 1.08 | 1.02 |
| Blizzard | sorceress | Vortex | horde | 1.12 | 0.92 | 1.02 |
| Shiver Armor | sorceress | Reactive ▷ | horde | – | – | – |
| Shiver Armor | sorceress | Duel ▷ | boss | – | – | – |
| Shiver Armor | sorceress | Last Stand ▷ | even | – | – | – |
| Chilling Armor | sorceress | Frost Barrage ▷ | horde | – | – | – |
| Chilling Armor | sorceress | Duel ▷ | boss | – | – | – |
| Chilling Armor | sorceress | Last Stand ▷ | even | – | – | – |
| Blessed Hammer | paladin | Swarm | even | 1.05 | 1.10 | 1.07 |
| Blessed Hammer | paladin | Tight Orbit | even | 1.01 | 1.09 | 1.05 |
| Blessed Hammer | paladin | Return | even | 0.97 | 0.86 | 0.92 |
| Holy Bolt | paladin | Fan | horde | 1.12 | 1.12 | 1.12 |
| Holy Bolt | paladin | Lance | boss | 1.05 | 1.24 | 1.14 |
| Holy Bolt | paladin | Ricochet | even | 0.97 | 1.00 | 0.98 |
| Zeal | paladin | Cleave | horde | 1.19 | 0.80 | 0.97 |
| Zeal | paladin | Focus | boss | 1.08 | 1.15 | 1.12 |
| Zeal | paladin | Holy Edge | even | 1.18 | 0.94 | 1.05 |
| Charge | paladin | Arrival | horde | 1.22 | 0.74 | 0.95 |
| Charge | paladin | Lance | boss | 1.00 | 1.27 | 1.12 |
| Charge | paladin | Trail | even | 1.12 | 0.82 | 0.96 |
| Holy Shield | paladin | Retribution ▷ | horde | – | – | – |
| Holy Shield | paladin | Ward ▷ | even | – | – | – |
| Smite | paladin | Rebound | horde | 1.37 | 0.85 | 1.08 |
| Smite | paladin | Pin | even | 1.15 | 1.05 | 1.10 |
| Smite | paladin | Holy Edge | even | 1.26 | 0.94 | 1.09 |
| Sacrifice | paladin | Bloodletting ⚠ | horde | 0.99 | 0.80 | 0.89 |
| Sacrifice | paladin | Martyr | even | 0.99 | 0.90 | 0.94 |
| Sacrifice | paladin | Atonement ⚠ | even | 0.85 | 0.95 | 0.90 |
| Vengeance | paladin | Burst | horde | 1.24 | 1.00 | 1.11 |
| Vengeance | paladin | Focused | boss | 0.77 | 1.25 | 0.98 |
| Vengeance | paladin | Attuned | even | 1.30 | 0.85 | 1.05 |
| Zakarum's Hand | paladin | Swarm | even | 1.09 | 1.06 | 1.07 |
| Zakarum's Hand | paladin | Tight Orbit | boss | 0.96 | 1.35 | 1.14 |
| Zakarum's Hand | paladin | Hammerfall | even | 1.06 | 1.00 | 1.03 |
| Fist of the Heavens | paladin | Storm | horde | 1.29 | 0.75 | 0.98 |
| Fist of the Heavens | paladin | Judgement | boss | 0.78 | 1.11 | 0.93 |
| Fist of the Heavens | paladin | Twin Strike | even | 1.04 | 1.02 | 1.03 |
| Passion | paladin | Sweep | horde | 1.29 | 0.80 | 1.02 |
| Passion | paladin | Fervor | boss | 1.04 | 1.25 | 1.14 |
| Passion | paladin | Holy Edge | even | 0.94 | 1.07 | 1.01 |
| Herald of Zakarum | paladin | Crusade | even | 1.01 | 1.07 | 1.04 |
| Herald of Zakarum | paladin | Lance | boss | 1.00 | 1.23 | 1.11 |
| Herald of Zakarum | paladin | Trail | even | 1.07 | 1.07 | 1.07 |
| Exile | paladin | Echo | even | 1.04 | 1.11 | 1.08 |
| Exile | paladin | Focused | boss | 0.81 | 1.20 | 0.98 |
| Exile | paladin | Retribution ▷ | even | – | 0.00 | 0.00 |
| Rusthandle | paladin | Cascade | horde | 1.20 | 1.00 | 1.10 |
| Rusthandle | paladin | Duel | boss | 1.00 | 1.20 | 1.10 |
| Rusthandle | paladin | Attuned | even | 1.12 | 0.85 | 0.97 |
| Alma Negra | paladin | Wide Wave | horde | 1.11 | 1.00 | 1.06 |
| Alma Negra | paladin | Fault Line | even | 0.87 | 1.00 | 0.93 |
| Alma Negra | paladin | Holy Edge | even | 0.97 | 1.07 | 1.02 |
| Bloodrise | paladin | Whirl | horde | 1.22 | 1.00 | 1.11 |
| Bloodrise | paladin | Martyr | even | 1.11 | 0.90 | 1.00 |
| Bloodrise | paladin | Hemorrhage | even | 0.98 | 1.00 | 0.99 |
| Fire Blast | assassin | Cluster | horde | 1.24 | 0.70 | 0.93 |
| Fire Blast | assassin | Napalm | even | 0.98 | 1.10 | 1.04 |
| Fire Blast | assassin | Sticky | boss | 0.68 | 1.15 | 0.88 |
| Shock Web | assassin | Wide Net | horde | 1.15 | 0.78 | 0.95 |
| Shock Web | assassin | Creeping | even | 0.98 | 1.01 | 0.99 |
| Shock Web | assassin | Snare | boss | 1.08 | 1.12 | 1.10 |
| Charged Bolt Sentry | assassin | Legion | horde | 1.18 | 0.87 | 1.01 |
| Charged Bolt Sentry | assassin | Overload | even | 0.98 | 1.10 | 1.04 |
| Charged Bolt Sentry | assassin | Lance | even | 1.13 | 0.97 | 1.05 |
| Blade Sentinel | assassin | Twin | even | 0.95 | 0.95 | 0.95 |
| Blade Sentinel | assassin | Orbit | horde | 1.50 | 0.62 | 0.97 |
| Blade Sentinel | assassin | Keen Edge | boss | 0.62 | 1.20 | 0.86 |
| Tiger Strike | assassin | Shockwave ⚠ | horde | 1.79 | 0.77 | 1.17 |
| Tiger Strike | assassin | Pounce | even | 0.96 | 1.03 | 1.00 |
| Tiger Strike | assassin | Patience | boss | 0.96 | 1.17 | 1.06 |
| Cobra Strike | assassin | Spit | horde | 1.20 | 1.00 | 1.10 |
| Cobra Strike | assassin | Quick Drain | even | 0.98 | 0.97 | 0.98 |
| Cobra Strike | assassin | Fang | boss | 0.91 | 1.23 | 1.06 |
| Fists of Fire | assassin | Flare | even | 1.04 | 0.97 | 1.00 |
| Fists of Fire | assassin | Embers | even | 1.11 | 0.90 | 1.00 |
| Fists of Fire | assassin | Sear | boss | 0.81 | 1.15 | 0.97 |
| Dragon Talon | assassin | Sweep | horde | 1.16 | 1.00 | 1.08 |
| Dragon Talon | assassin | Ember Heel | even | 0.83 | 0.99 | 0.91 |
| Dragon Talon | assassin | Crack | boss | 1.02 | 1.19 | 1.10 |
| Psychic Hammer | assassin | Quake | horde | 1.27 | 1.00 | 1.12 |
| Psychic Hammer | assassin | Echo | even | 0.96 | 0.96 | 0.96 |
| Psychic Hammer | assassin | Maul | boss | 1.04 | 1.18 | 1.11 |
| Shadow Warrior | assassin | Legion | horde | 0.91 | – | 0.91 |
| Shadow Warrior | assassin | Martyr ▷ | even | 1.00 | – | 1.00 |
| Shadow Warrior | assassin | Stalker | boss | 0.92 | – | 0.92 |
| Wake of Fire | assassin | Ring | horde | 1.81 | 0.65 | 1.09 |
| Wake of Fire | assassin | Overload | even | 1.09 | 0.90 | 0.99 |
| Wake of Fire | assassin | Tight Wave | boss | 0.73 | 1.35 | 1.00 |
| Wake of Inferno | assassin | Fan | even | 1.06 | 1.11 | 1.09 |
| Wake of Inferno | assassin | Brazier | even | 0.94 | 1.00 | 0.97 |
| Wake of Inferno | assassin | Blowtorch | even | 1.08 | 1.00 | 1.04 |
| Lightning Sentry | assassin | Fork | even | 1.08 | 0.98 | 1.03 |
| Lightning Sentry | assassin | Overload | even | 1.05 | 1.02 | 1.03 |
| Lightning Sentry | assassin | Hunter | even | 1.08 | 0.95 | 1.01 |
| Death Sentry | assassin | Chain Blast ▷ | horde | 1.00 | 1.00 | 1.00 |
| Death Sentry | assassin | Pyre | even | 1.21 | 0.94 | 1.06 |
| Death Sentry | assassin | Overcharge | boss | 1.06 | 1.15 | 1.10 |
| Blade Fury | assassin | Hail | even | 1.09 | 1.03 | 1.06 |
| Blade Fury | assassin | Return | even | 0.98 | 1.09 | 1.03 |
| Blade Fury | assassin | Bullseye | boss | 1.07 | 1.12 | 1.10 |
| Blade Shield | assassin | Storm | horde | 1.14 | 0.79 | 0.95 |
| Blade Shield | assassin | Burst | even | 1.07 | 1.09 | 1.08 |
| Blade Shield | assassin | Hunt | boss | 1.03 | 1.10 | 1.07 |
| Phoenix Strike | assassin | Tempest | horde | 1.23 | 0.95 | 1.08 |
| Phoenix Strike | assassin | Rebirth | even | 1.01 | 1.09 | 1.05 |
| Phoenix Strike | assassin | Ember | boss | 0.80 | 1.29 | 1.02 |
| Claws of Thunder | assassin | Chain | even | 1.03 | 0.97 | 1.00 |
| Claws of Thunder | assassin | Static | even | 0.94 | 0.96 | 0.95 |
| Claws of Thunder | assassin | Thunderclap | boss | 0.78 | 1.18 | 0.96 |
| Blades of Ice | assassin | Shards ⚠ | horde | 1.09 | 1.00 | 1.04 |
| Blades of Ice | assassin | Frostfire | even | 1.16 | 1.03 | 1.09 |
| Blades of Ice | assassin | Deep Cold | boss | 0.73 | 1.14 | 0.91 |
| Dragon Claw | assassin | Cleave ⚠ | horde | 1.00 | 1.00 | 1.00 |
| Dragon Claw | assassin | Storm Claw | even | 1.16 | 0.99 | 1.07 |
| Dragon Claw | assassin | Slayer | boss | 0.62 | 1.20 | 0.86 |
| Dragon Tail | assassin | Wide Tail | horde | 1.12 | 0.97 | 1.04 |
| Dragon Tail | assassin | Searing | even | 0.88 | 1.15 | 1.01 |
| Dragon Tail | assassin | Focused Tail | boss | 0.60 | 1.38 | 0.91 |
| Dragon Flight | assassin | Arrival ⚠ | horde | 1.09 | 0.80 | 0.93 |
| Dragon Flight | assassin | Twin Kick | even | 1.10 | 0.94 | 1.02 |
| Dragon Flight | assassin | Hunter | boss | 0.85 | 1.30 | 1.05 |
| Mind Blast | assassin | Wide Mind | horde | 1.25 | 0.75 | 0.97 |
| Mind Blast | assassin | Echo | even | 1.07 | 1.00 | 1.04 |
| Mind Blast | assassin | Focus | boss | 0.62 | 1.70 | 1.02 |
| Shadow Master | assassin | Legion | horde | 1.11 | – | 1.11 |
| Shadow Master | assassin | Martyr ▷ | even | 1.00 | – | 1.00 |
| Shadow Master | assassin | Stalker | boss | 0.86 | – | 0.86 |
| Double Swing | barbarian | Earthsplit | even | 0.99 | 1.02 | 1.00 |
| Double Swing | barbarian | Headsman | boss | 0.75 | 1.35 | 1.01 |
| Double Swing | barbarian | Storm Edge | even | 1.16 | 0.92 | 1.03 |
| Bash | barbarian | Hurl | even | 0.94 | 1.00 | 0.97 |
| Bash | barbarian | Pin | even | 0.87 | 1.02 | 0.94 |
| Bash | barbarian | Charged Blow | even | 1.18 | 0.92 | 1.04 |
| Stun | barbarian | Concussion | horde | 1.42 | 0.80 | 1.06 |
| Stun | barbarian | Crack | boss | 1.16 | 1.12 | 1.14 |
| Stun | barbarian | Aftershock | horde | 1.15 | 1.00 | 1.07 |
| Leap | barbarian | Gather | even | 0.95 | 0.95 | 0.95 |
| Leap | barbarian | Rumble | even | 0.78 | 1.12 | 0.93 |
| Leap | barbarian | Hammerfall | boss | 0.68 | 1.50 | 1.01 |
| Double Throw | barbarian | Return | even | 1.20 | 0.80 | 0.98 |
| Double Throw | barbarian | Great Axe | boss | 0.82 | 1.22 | 1.00 |
| Double Throw | barbarian | Venom | even | 1.12 | 0.95 | 1.03 |
| Whirlwind | barbarian | Cyclone ⚠ | horde | 1.10 | 0.72 | 0.89 |
| Whirlwind | barbarian | Dervish | even | 1.02 | 1.01 | 1.01 |
| Whirlwind | barbarian | Blazing Path | even | 1.01 | 1.08 | 1.04 |
| War Cry | barbarian | Roar | even | 0.92 | 1.17 | 1.03 |
| War Cry | barbarian | Bellow | boss | 0.74 | 1.70 | 1.12 |
| War Cry | barbarian | Thunder Cry | even | 1.23 | 0.92 | 1.06 |
| Frenzy | barbarian | Round Swing | horde | 1.14 | 0.85 | 0.98 |
| Frenzy | barbarian | Fixation | boss | 1.00 | 1.20 | 1.09 |
| Frenzy | barbarian | Flame Edge | even | 1.11 | 0.92 | 1.01 |
| Concentrate | barbarian | Shatter | horde | 1.52 | 0.80 | 1.10 |
| Concentrate | barbarian | Crush | boss | 1.00 | 1.22 | 1.11 |
| Concentrate | barbarian | Storm Blow | even | 1.27 | 0.92 | 1.08 |
| Berserk | barbarian | Gore | horde | 1.35 | 0.85 | 1.07 |
| Berserk | barbarian | Overhead | boss | 0.83 | 1.10 | 0.96 |
| Berserk | barbarian | Blood Rage ▷ | even | 1.00 | 0.85 | 0.92 |
| Leap Attack | barbarian | Quake | horde | 1.21 | 0.84 | 1.01 |
| Leap Attack | barbarian | Hammerfall | boss | 1.04 | 1.22 | 1.13 |
| Leap Attack | barbarian | Storm Landing | even | 1.09 | 0.92 | 1.00 |
| Lacerator | barbarian | Return | even | 1.28 | 0.81 | 1.02 |
| Lacerator | barbarian | Bullseye | boss | 1.11 | 1.12 | 1.11 |
| Lacerator | barbarian | Storm Axes | even | 1.16 | 0.92 | 1.03 |
| Firestorm | druid | Wildfire | horde | 1.15 | 1.01 | 1.08 |
| Firestorm | druid | Firewall | even | 1.30 | 0.92 | 1.09 |
| Firestorm | druid | Frostfire | even | 0.80 | 1.00 | 0.89 |
| Arctic Blast | druid | Wide Blast ⚠ | horde | 1.09 | 1.12 | 1.11 |
| Arctic Blast | druid | Ice Lance | even | 1.08 | 0.92 | 1.00 |
| Arctic Blast | druid | Dragon Breath | even | 1.59 | 1.00 | 1.26 |
| Fissure | druid | Wide Fissure | horde | 1.14 | 1.15 | 1.15 |
| Fissure | druid | Rift | boss | 0.66 | 1.19 | 0.89 |
| Fissure | druid | Quake | even | 1.03 | 1.15 | 1.09 |
| Twister | druid | Gale | horde | 1.14 | 0.94 | 1.03 |
| Twister | druid | Dust Devil | even | 1.21 | 0.91 | 1.05 |
| Twister | druid | Vortex | horde | 1.63 | 0.62 | 1.01 |
| Raven | druid | Murder | even | 0.99 | 1.01 | 1.00 |
| Raven | druid | Nightwing | even | 1.06 | 0.96 | 1.01 |
| Raven | druid | Blinding | even | 0.97 | 0.97 | 0.97 |
| Poison Creeper | druid | Thicket | boss | 0.90 | 1.41 | 1.13 |
| Poison Creeper | druid | Strangler | horde | 1.23 | 0.84 | 1.01 |
| Poison Creeper | druid | Spores | even | 1.22 | 0.98 | 1.09 |
| Werewolf | druid | Rend | horde | 1.18 | 0.65 | 0.88 |
| Werewolf | druid | Jugular | boss | 0.67 | 1.20 | 0.90 |
| Werewolf | druid | Storm Claws | even | 1.03 | 0.95 | 0.99 |
| Werebear | druid | Wide Swipe | horde | 1.29 | 0.90 | 1.08 |
| Werebear | druid | Crushing | boss | 0.80 | 1.20 | 0.98 |
| Werebear | druid | Thick Hide ▷ | even | 0.90 | 0.81 | 0.85 |
| Molten Boulder | druid | Avalanche | even | 0.93 | 1.18 | 1.05 |
| Molten Boulder | druid | Magma Core | boss | 1.08 | 1.11 | 1.09 |
| Molten Boulder | druid | Rebound | even | 0.95 | 1.03 | 0.99 |
| Volcano | druid | Lava Bombs | horde | 1.15 | 0.96 | 1.05 |
| Volcano | druid | Caldera | boss | 0.71 | 1.55 | 1.05 |
| Volcano | druid | Lava Flow | even | 0.96 | 1.08 | 1.02 |
| Armageddon | druid | Scorched Earth | even | 0.92 | 1.09 | 1.00 |
| Armageddon | druid | Wrath | boss | 1.03 | 1.14 | 1.09 |
| Armageddon | druid | Hailstorm | even | 1.08 | 1.00 | 1.04 |
| Tornado | druid | Maelstrom ⚠ | horde | 1.73 | 0.60 | 1.02 |
| Tornado | druid | Eye of the Storm | boss | 1.00 | 1.32 | 1.15 |
| Tornado | druid | Firenado | even | 1.15 | 1.04 | 1.10 |
| Hurricane | druid | Gale Force ⚠ | even | 0.84 | 0.90 | 0.87 |
| Hurricane | druid | Eye Wall | boss | 0.91 | 1.20 | 1.05 |
| Hurricane | druid | Squall ⚠ | even | 0.80 | 0.99 | 0.89 |
| Summon Spirit Wolf | druid | Legion | even | 1.12 | 1.05 | 1.08 |
| Summon Spirit Wolf | druid | Champion | even | 1.16 | 1.00 | 1.08 |
| Summon Spirit Wolf | druid | Frost Wolves | even | 1.06 | 0.92 | 0.99 |
| Summon Dire Wolf | druid | Legion | even | 1.00 | 1.00 | 1.00 |
| Summon Dire Wolf | druid | Fenris | even | 1.10 | 1.05 | 1.08 |
| Summon Dire Wolf | druid | Frenzied | even | 1.01 | 0.98 | 0.99 |
| Summon Grizzly | druid | Wild Pack | even | 0.90 | 1.05 | 0.97 |
| Summon Grizzly | druid | Alpha ⚠ | boss | 1.24 | 1.16 | 1.20 |
| Summon Grizzly | druid | Rabid Pack | even | 1.03 | 0.84 | 0.93 |
| Carrion Vine | druid | Corpse Bloom ▷ | horde | 1.00 | 1.00 | 1.00 |
| Carrion Vine | druid | Nourish ▷ | even | 1.00 | 1.00 | 1.00 |
| Carrion Vine | druid | Hoard ▷ | even | 1.00 | 1.00 | 1.00 |
| Solar Creeper | druid | Sunburst ▷ | horde | 1.00 | 1.00 | 1.00 |
| Solar Creeper | druid | Long Day ▷ | boss | 1.00 | 1.00 | 1.00 |
| Solar Creeper | druid | Stillness ▷ | even | 1.00 | 1.00 | 1.00 |
| Fury | druid | Rampage | even | 1.19 | 0.90 | 1.03 |
| Fury | druid | Lacerate | boss | 0.86 | 1.19 | 1.01 |
| Fury | druid | Storm Fangs | even | 0.89 | 1.01 | 0.95 |
| Maul | druid | Quake Paw | horde | 1.33 | 0.85 | 1.06 |
| Maul | druid | Grudge | boss | 0.69 | 1.27 | 0.93 |
| Maul | druid | Retaliate ▷ | even | 0.62 | 0.56 | 0.59 |
| Shock Wave | druid | Earthquake | even | 1.03 | 0.95 | 0.99 |
| Shock Wave | druid | Tremor | boss | 0.87 | 1.39 | 1.10 |
| Shock Wave | druid | Molten Stomp | even | 1.10 | 0.91 | 1.00 |
| Teeth | necromancer | Barbed | horde | 1.87 | 0.62 | 1.08 |
| Teeth | necromancer | Clench | boss | 1.12 | 1.12 | 1.12 |
| Teeth | necromancer | Splinter | horde | 1.45 | 0.80 | 1.08 |
| Poison Dagger | necromancer | Venom Puff | horde | 1.61 | 0.76 | 1.11 |
| Poison Dagger | necromancer | Gut | boss | 1.11 | 1.12 | 1.12 |
| Poison Dagger | necromancer | Thrown | even | 0.95 | 0.95 | 0.95 |
| Raise Skeleton | necromancer | Legion | even | 1.04 | 1.06 | 1.05 |
| Raise Skeleton | necromancer | Champion | boss | 0.82 | 1.15 | 0.97 |
| Raise Skeleton | necromancer | Burning Dead | even | 1.08 | 1.01 | 1.04 |
| Raise Skeletal Mage | necromancer | Legion | even | 0.96 | 1.03 | 1.00 |
| Raise Skeletal Mage | necromancer | Champion | boss | 0.67 | 1.20 | 0.90 |
| Raise Skeletal Mage | necromancer | Attuned | even | 0.98 | 1.06 | 1.02 |
| Clay Golem | necromancer | Twins | even | 0.91 | 1.10 | 1.00 |
| Clay Golem | necromancer | Mire | even | 0.95 | 0.95 | 0.95 |
| Clay Golem | necromancer | Hulk | boss | 1.02 | 1.25 | 1.13 |
| Bone Spear | necromancer | Boomerang | even | 1.13 | 1.00 | 1.07 |
| Bone Spear | necromancer | Impaler | boss | 1.05 | 1.12 | 1.08 |
| Bone Spear | necromancer | Ossuary | even | 0.98 | 1.04 | 1.01 |
| Bone Spirit | necromancer | Restless | even | 0.92 | 0.90 | 0.91 |
| Bone Spirit | necromancer | Reaper | boss | 0.73 | 1.30 | 0.97 |
| Bone Spirit | necromancer | Spectral Fire | even | 0.99 | 1.00 | 1.00 |
| Poison Explosion | necromancer | Miasma ▷ | horde | – | – | – |
| Poison Explosion | necromancer | Vile Burst ▷ | boss | – | – | – |
| Poison Explosion | necromancer | Fester ▷ | even | – | – | – |
| Poison Nova | necromancer | Plague Wave | even | 0.95 | 0.95 | 0.95 |
| Poison Nova | necromancer | Venom Ring | boss | 1.12 | 1.13 | 1.13 |
| Poison Nova | necromancer | Bone Nova | even | 1.13 | 0.85 | 0.98 |
| Revive | necromancer | Legion ▷ | horde | 1.00 | 1.00 | 1.00 |
| Revive | necromancer | Champion ▷ | boss | 1.00 | 1.00 | 1.00 |
| Revive | necromancer | Martyr ▷ | horde | 1.00 | 1.00 | 1.00 |
| Blood Golem | necromancer | Twins | even | 0.91 | 1.10 | 1.00 |
| Blood Golem | necromancer | Bloodbond ▷ | even | 1.00 | 1.00 | 1.00 |
| Blood Golem | necromancer | Grapple | boss | 1.03 | 1.15 | 1.09 |
| Iron Golem | necromancer | Taunt | even | 0.95 | 0.95 | 0.95 |
| Iron Golem | necromancer | Charged Iron | even | 1.06 | 0.98 | 1.02 |
| Iron Golem | necromancer | Anvil | boss | 0.78 | 1.14 | 0.94 |
| Fire Golem | necromancer | Inferno | even | 1.19 | 0.86 | 1.01 |
| Fire Golem | necromancer | Forge | boss | 0.77 | 1.18 | 0.95 |
| Fire Golem | necromancer | Storm Golem | even | 1.03 | 1.00 | 1.02 |


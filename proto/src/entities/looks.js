// Looks: what Hearthlight's painters draw for each kind of character (proto/DESIGN.md §5.2).
// BASE gives a placeholder set; each builder adds the looks of its own characters in its own
// files (FIGHT: the goblin and the warm-up foes; PEOPLE: the three people) and may override
// these. A look is plain data for render/sheets.js:
//   { kind: 'humanoid', id, appearance: { …src/art/characters_appearance.js fields… } }
//   { kind: 'creature', id, key: <a CREATURE_SPRITES key> }
//   optional: scale (world size), shadow (metres), anims (subset), ring (outline on/off)
// Never the series' characters or its drawing style (round white heads, stick limbs): our art is
// Hearthlight's.

import { PLAYER_APPEARANCE } from '../../../src/art/characters_appearance.js';

export const LOOKS = {
  // The traveller the player plays (Hearthlight's own hero art).
  player: {
    kind: 'humanoid',
    id: 'tw-player',
    appearance: { ...PLAYER_APPEARANCE, key: 'tw-player' },
  },
  // A Thornwood goblin: small, green, big ears, a dagger (FIGHT owns the final look).
  goblin: {
    kind: 'humanoid',
    id: 'tw-goblin',
    scale: 0.92,
    appearance: {
      key: 'tw-goblin',
      skin: '#7fa04e',
      build: 'small',
      bigEars: true,
      held: 'dagger',
      hairStyle: 'bald',
      top: 'leather',
      bottom: 'dark_leather',
      shoes: 'dark_leather',
      eyes: '#f0c040',
      rust: true,
    },
  },
  // A warm-up foe (FIGHT picks the creature; a dark wolf reads well at dusk).
  bramble: { kind: 'creature', id: 'tw-bramble', key: 'wolf_dark', scale: 0.8 },
  // A placeholder person at the village edge (PEOPLE replaces with the hunter, bandit, peddler).
  person: {
    kind: 'humanoid',
    id: 'tw-person',
    appearance: {
      key: 'tw-person',
      skin: 'tan',
      hair: 'auburn',
      hairStyle: 'ponytail',
      outfit: 'tunic',
      top: 'olive',
      bottom: 'dark_leather',
      cloak: 'moss',
      held: 'bow',
      build: 'slim',
      eyes: '#2a2130',
    },
  },
};

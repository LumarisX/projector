import type {Data} from '@pkmn/data';
import {Generation, Generations} from '@pkmn/data';
import {modded} from './mods';

export const CONTROL_MOD = 'projectorcontrol';

export const CONTROL_SPECIES = 'Control Dummy';

const CONTROL_ID = 'controldummy';

const NO_ABILITY = 'noability';

const CONTROL_DATA = {
  Species: {
    [CONTROL_ID]: {
      num: -1,
      name: CONTROL_SPECIES,
      types: ['Normal'],
      baseStats: {hp: 255, atk: 100, def: 100, spa: 100, spd: 100, spe: 100},
      abilities: {0: 'No Ability'},
      heightm: 1,
      weightkg: 100,
      color: 'White',
      gender: 'N',
      eggGroups: ['Undiscovered'],
    },
  },
  Abilities: {[NO_ABILITY]: {inherit: true, isNonstandard: null}},
  Scripts: {gen: 9, inherit: 'gen9'},
};

function admits(data: Data): boolean {
  if (data.kind === 'Species' && data.id === CONTROL_ID) return true;
  if (data.kind === 'Ability' && data.id === NO_ABILITY) return true;
  return Generations.DEFAULT_EXISTS(data);
}

export const controlGen: Generation = modded(CONTROL_MOD, CONTROL_DATA, admits);

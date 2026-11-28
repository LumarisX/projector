import type {Data, Generation} from '@pkmn/data';
import {Generations} from '@pkmn/data';
import {modded} from './mods';

export const UNKNOWN_MOD = 'projectorunknown';

export const UNKNOWN_ABILITY = 'Unmodelled Trait';

const UNKNOWN_ID = 'unmodelledtrait';

const UNKNOWN_DATA = {
  Abilities: {[UNKNOWN_ID]: {num: -1, name: UNKNOWN_ABILITY, rating: 0, flags: {}}},
  Scripts: {gen: 9, inherit: 'gen9'},
};

function admits(data: Data): boolean {
  if (data.kind === 'Ability' && data.id === UNKNOWN_ID) return true;
  return Generations.DEFAULT_EXISTS(data);
}

export const unknownGen: Generation = modded(UNKNOWN_MOD, UNKNOWN_DATA, admits);

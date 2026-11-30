import type {ID, TypeName} from '@pkmn/data';
import type {ConditionScalar} from '../state';
import type {Knobs} from './layers';

export const BURN = 'brn' as ID;

export const PARALYSIS = 'par' as ID;

export const POISON = 'psn' as ID;

export const TOXIC = 'tox' as ID;

export const SLEEP = 'slp' as ID;

export const FREEZE = 'frz' as ID;

export const STATUS_IDS: readonly ID[] = [BURN, PARALYSIS, POISON, TOXIC, SLEEP, FREEZE];

export const SANDSTORM = 'sandstorm' as ID;

export const HAIL = 'hail' as ID;

export const SUN: readonly ID[] = ['sunnyday', 'desolateland'] as ID[];

export const RAIN: readonly ID[] = ['raindance', 'primordialsea'] as ID[];

export const SAND: readonly ID[] = [SANDSTORM];

export const SNOW: readonly ID[] = [HAIL, 'snowscape' as ID];

export const STRONG_WEATHERS: readonly ID[] = ['desolateland', 'primordialsea', 'deltastream'] as ID[];

export const PRANKSTER = 'prankster' as ID;

export const POWDER = 'powder' as ID;

export const TRAPPED = 'trapped' as ID;

export function typeBlocks(knobs: Knobs, id: ID, types: readonly TypeName[]): boolean {
  const immune = knobs.typeImmunities[id];
  return immune !== undefined && types.some(type => immune.includes(type));
}

export const CONFUSION = 'confusion' as ID;

const CONFUSION_TURNS: readonly number[] = [2, 3, 4, 5];

export function statusStates(knobs: Knobs, status: ID): readonly {readonly [key: string]: ConditionScalar}[] {
  if (status === SLEEP) return knobs.sleepTurns.map(time => ({startTime: time, time}));
  if (status === FREEZE && knobs.freeze.kind === 'countdown') return [{startTime: knobs.freeze.turns, time: knobs.freeze.turns}];
  if (status === TOXIC) return [{stage: 0}];
  return [{}];
}

export function openingStates(knobs: Knobs, id: ID): readonly {readonly [key: string]: ConditionScalar}[] {
  if (id === CONFUSION) return CONFUSION_TURNS.map(time => ({time}));
  return statusStates(knobs, id);
}

export const SAMPLED_STATUS: {readonly [id: string]: readonly ID[]} = {
  triattack: [BURN, PARALYSIS, FREEZE],
  direclaw: [POISON, PARALYSIS, SLEEP],
};

import type {Generation, ID, TypeName} from '@pkmn/data';
import type {ConditionScalar} from '../state';
import {CHAMPIONS_FREEZE_TURNS, CHAMPIONS_SLEEP_TURNS, playsChampions} from './rules';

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

type Immunity = {readonly types: readonly TypeName[]; readonly since: number};

const IMMUNE: {readonly [id: string]: Immunity} = {
  [BURN]: {types: ['Fire'], since: 1},
  [PARALYSIS]: {types: ['Electric'], since: 6},
  [POISON]: {types: ['Poison', 'Steel'], since: 1},
  [TOXIC]: {types: ['Poison', 'Steel'], since: 1},
  [FREEZE]: {types: ['Ice'], since: 1},
  [SANDSTORM]: {types: ['Ground', 'Rock', 'Steel'], since: 2},
  [HAIL]: {types: ['Ice'], since: 3},
  [PRANKSTER]: {types: ['Dark'], since: 7},
  [POWDER]: {types: ['Grass'], since: 6},
};

export function typeBlocks(gen: number, id: ID, types: readonly TypeName[]): boolean {
  const immunity = IMMUNE[id];
  if (immunity === undefined || gen < immunity.since) return false;
  return types.some(type => immunity.types.includes(type));
}

export const IMMUNITIES: {readonly [id: string]: readonly TypeName[]} = Object.fromEntries(
  Object.entries(IMMUNE).map(([id, immunity]) => [id, immunity.types])
);

export const CONFUSION = 'confusion' as ID;

const SLEEP_TURNS: readonly number[] = [2, 3, 4];

const CONFUSION_TURNS: readonly number[] = [2, 3, 4, 5];

export function statusStates(gen: Generation, status: ID): readonly {readonly [key: string]: ConditionScalar}[] {
  const champions = playsChampions(gen);
  if (status === SLEEP) return (champions ? CHAMPIONS_SLEEP_TURNS : SLEEP_TURNS).map(time => ({startTime: time, time}));
  if (status === FREEZE && champions) return [{startTime: CHAMPIONS_FREEZE_TURNS, time: CHAMPIONS_FREEZE_TURNS}];
  if (status === TOXIC) return [{stage: 0}];
  return [{}];
}

export function openingStates(gen: Generation, id: ID): readonly {readonly [key: string]: ConditionScalar}[] {
  if (id === CONFUSION) return CONFUSION_TURNS.map(time => ({time}));
  return statusStates(gen, id);
}

export const SAMPLED_STATUS: {readonly [id: string]: readonly ID[]} = {
  triattack: [BURN, PARALYSIS, FREEZE],
  direclaw: [POISON, PARALYSIS, SLEEP],
};

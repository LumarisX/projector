import type {Generation, ID, Move, TypeName} from '@pkmn/data';
import type {StatSystemId} from '@pdz/sets';
import type {Weighted} from '../probability';
import {refuse} from '../refuse';
import type {Breach, Chance} from './hooks';

export type Freezing =
  | {readonly kind: 'chance'; readonly staysFrozen: Chance}
  | {readonly kind: 'countdown'; readonly turns: number; readonly staysFrozen: Chance};

export type CritTable = {readonly ceiling: number; readonly multipliers: readonly number[]};

export type Knobs = {
  readonly statSystem: StatSystemId;
  readonly level: number;
  readonly statsAtLevel: number | null;
  readonly maxPP: (move: Move) => number;
  readonly fullParalysis: Chance;
  readonly sleepTurns: readonly number[];
  readonly freeze: Freezing;
  readonly unseenFist: Breach;
  readonly terastallizes: boolean;
  readonly firstTurnOnly: readonly string[];
  readonly snowWarning: ID;
  readonly soulDewBoostsMoves: boolean;
  readonly ownAbilityKept: boolean;
  readonly toxicSure: boolean;
  readonly checksFoesRemain: boolean;
  readonly facadeIgnoresBurn: boolean;
  readonly weatherUpdates: boolean;
  readonly dynamicSpeed: boolean;
  readonly drainRounds: boolean;
  readonly crit: CritTable;
  readonly multiHitSpread: readonly Weighted<number>[];
  readonly typeImmunities: {readonly [id: string]: readonly TypeName[]};
};

export type Layer = {
  readonly id: string;
  readonly knobs?: Partial<Knobs>;
};

export type Mechanics = {
  readonly layers: readonly string[];
  readonly knobs: Knobs;
};

function boostedPP(move: Move): number {
  return move.noPPBoosts ? move.pp : Math.floor((move.pp * 8) / 5);
}

const CHAMPIONS_PP_CEILING = 20;

function championsPP(move: Move): number {
  const pp = Math.min(move.pp, CHAMPIONS_PP_CEILING);
  return move.noPPBoosts ? pp : (pp / 5 + 1) * 4;
}

const GEN9_KNOBS: Knobs = {
  statSystem: 'evs',
  level: 100,
  statsAtLevel: null,
  maxPP: boostedPP,
  fullParalysis: [1, 4],
  sleepTurns: [2, 3, 4],
  freeze: {kind: 'chance', staysFrozen: [4, 5]},
  unseenFist: 'whole',
  terastallizes: true,
  firstTurnOnly: [],
  snowWarning: 'snowscape' as ID,
  soulDewBoostsMoves: true,
  ownAbilityKept: true,
  toxicSure: true,
  checksFoesRemain: true,
  facadeIgnoresBurn: true,
  weatherUpdates: true,
  dynamicSpeed: true,
  drainRounds: true,
  crit: {ceiling: 4, multipliers: [0, 24, 8, 2, 1]},
  multiHitSpread: [
    {value: 2, weight: 7n},
    {value: 3, weight: 7n},
    {value: 4, weight: 3n},
    {value: 5, weight: 3n},
  ],
  typeImmunities: {
    brn: ['Fire'],
    par: ['Electric'],
    psn: ['Poison', 'Steel'],
    tox: ['Poison', 'Steel'],
    frz: ['Ice'],
    sandstorm: ['Ground', 'Rock', 'Steel'],
    hail: ['Ice'],
    prankster: ['Dark'],
    powder: ['Grass'],
    trapped: ['Ghost'],
  },
};

const GEN7_KNOBS: Knobs = {
  ...GEN9_KNOBS,
  terastallizes: false,
  snowWarning: 'hail' as ID,
  ownAbilityKept: false,
  toxicSure: false,
  dynamicSpeed: false,
};

const {prankster: _prankster, ...BEFORE_PRANKSTER} = GEN9_KNOBS.typeImmunities;

const GEN6_KNOBS: Knobs = {
  ...GEN7_KNOBS,
  soulDewBoostsMoves: false,
  weatherUpdates: false,
  crit: {ceiling: 4, multipliers: [0, 16, 8, 2, 1]},
  typeImmunities: BEFORE_PRANKSTER,
};

export const GENERATIONS: {readonly [id: string]: Knobs} = {
  gen9: GEN9_KNOBS,
  gen7: GEN7_KNOBS,
  gen6: GEN6_KNOBS,
};

export const LAYERS: {readonly [id: string]: Layer} = {
  champions: {
    id: 'champions',
    knobs: {
      statSystem: 'statPoints',
      level: 50,
      statsAtLevel: 50,
      maxPP: championsPP,
      fullParalysis: [1, 8],
      sleepTurns: [2, 3, 3],
      freeze: {kind: 'countdown', turns: 3, staysFrozen: [3, 4]},
      unseenFist: 'quarter',
      terastallizes: false,
      firstTurnOnly: ['fakeout', 'firstimpression'],
    },
  },
};

export function mechanicsOf(layers: readonly string[]): Mechanics {
  const [base, ...over] = layers;
  const knobs = base === undefined ? undefined : GENERATIONS[base];
  if (knobs === undefined) refuse(`a ruleset starts from a generation layer, and "${base ?? ''}" is not one that is built`);
  let merged: Knobs = knobs;
  for (const id of over) {
    const layer = LAYERS[id];
    if (layer === undefined) refuse(`there is no mechanics layer "${id}"`);
    merged = {...merged, ...layer.knobs};
  }
  return {layers, knobs: merged};
}

const CHAMPIONS_MOD = 'champions';

export function inferredLayers(gen: Generation): readonly string[] {
  const base = `gen${gen.num}`;
  if (GENERATIONS[base] === undefined) refuse(`no mechanics layer is built for generation ${gen.num} yet`);
  const modid = (gen.dex as unknown as {readonly modid?: unknown}).modid;
  return typeof modid === 'string' && modid.startsWith(CHAMPIONS_MOD) ? [base, CHAMPIONS_MOD] : [base];
}

export function knobsOf(state: {readonly build: {readonly mechanics: Mechanics}}): Knobs {
  return state.build.mechanics.knobs;
}

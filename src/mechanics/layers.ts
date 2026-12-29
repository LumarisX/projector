import type {ID, Move, TypeName} from '@pkmn/data';
import type {StatSystemId} from '@pdz/sets';
import type {Weighted} from '../probability';
import type {Modify} from '../turn/modify';
import type {Power} from '../turn/power';
import type {Performed} from '../turn/statusmoves';
import type {Try} from '../turn/try';
import type {Breach, Chance, Participation, Table} from './hooks';

export type Freezing =
  | {readonly kind: 'chance'; readonly staysFrozen: Chance}
  | {readonly kind: 'countdown'; readonly turns: number; readonly staysFrozen: Chance};

export type CritTable = {readonly ceiling: number; readonly multipliers: readonly number[]};

export type Stellar = 'refused' | 'boosts' | 'spent';

export type Order = 'speed' | 'first' | 'last';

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
  readonly stellar: Stellar;
  readonly repeats: number;
  readonly unseenActs: boolean;
  readonly order: Order;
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

export type Entry<T> = T extends (...args: never[]) => unknown ? T | null : T | (T & {readonly inherit: true}) | null;

export type Patch<T> = {readonly [id: string]: Entry<T>};

export type MoveTables = {
  readonly performed: {readonly [id: string]: Performed};
  readonly powers: {readonly [id: string]: Power};
  readonly modifies: {readonly [id: string]: Modify};
  readonly tries: {readonly [id: string]: Try};
};

export type Tables = {
  readonly abilities: Table;
  readonly items: Table;
  readonly conditions: Table;
};

export type MovePatch = {readonly [K in keyof MoveTables]?: Patch<MoveTables[K][string]>};

export type Layer = {
  readonly id: string;
  readonly knobs?: Partial<Knobs>;
  readonly abilities?: Patch<Participation>;
  readonly items?: Patch<Participation>;
  readonly conditions?: Patch<Participation>;
  readonly moves?: MovePatch;
};

export type Mechanics = {
  readonly layers: readonly string[];
  readonly knobs: Knobs;
  readonly tables: Tables;
  readonly moves: MoveTables;
};

const KEEPS_FIVE_PP = 'trumpcard';

function unboosted(move: Move): boolean {
  return move.noPPBoosts === true || move.id === KEEPS_FIVE_PP;
}

function boostedPP(move: Move): number {
  return unboosted(move) ? move.pp : Math.floor((move.pp * 8) / 5);
}

const CHAMPIONS_PP_CEILING = 20;

function championsPP(move: Move): number {
  const pp = Math.min(move.pp, CHAMPIONS_PP_CEILING);
  return unboosted(move) ? pp : (pp / 5 + 1) * 4;
}

export const GEN9_KNOBS: Knobs = {
  statSystem: 'evs',
  level: 100,
  statsAtLevel: null,
  maxPP: boostedPP,
  fullParalysis: [1, 4],
  sleepTurns: [2, 3, 4],
  freeze: {kind: 'chance', staysFrozen: [4, 5]},
  unseenFist: 'whole',
  terastallizes: true,
  stellar: 'refused',
  repeats: 0,
  unseenActs: true,
  order: 'speed',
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

export const GEN7_KNOBS: Knobs = {
  ...GEN9_KNOBS,
  terastallizes: false,
  snowWarning: 'hail' as ID,
  ownAbilityKept: false,
  toxicSure: false,
  dynamicSpeed: false,
};

const {prankster: _prankster, ...BEFORE_PRANKSTER} = GEN9_KNOBS.typeImmunities;

export const GEN6_KNOBS: Knobs = {
  ...GEN7_KNOBS,
  soulDewBoostsMoves: false,
  weatherUpdates: false,
  crit: {ceiling: 4, multipliers: [0, 16, 8, 2, 1]},
  typeImmunities: BEFORE_PRANKSTER,
};

export const CHAMPIONS_KNOBS: Partial<Knobs> = {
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
};

export function knobsOf(state: Mechanical): Knobs {
  return state.build.mechanics.knobs;
}

type Mechanical = {readonly build: {readonly mechanics: Mechanics}};

export function tablesOf(state: Mechanical): Tables {
  return state.build.mechanics.tables;
}

export function movesOf(state: Mechanical): MoveTables {
  return state.build.mechanics.moves;
}

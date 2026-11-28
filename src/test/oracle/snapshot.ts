import type {Battle, Pokemon, Side} from '@pkmn/sim';
import {PARTNER, SPENT_FLAGS, TRACKED_ABILITY_STATE, UNSET_WHEN_FALSE, trackedHome} from './scenario';

export type Scalar = string | number | boolean;

export type EffectSnapshot = {
  readonly id: string;
  readonly state: {readonly [key: string]: Scalar};
  readonly opaque: readonly string[];
};

export type MoveSlotSnapshot = {
  readonly id: string;
  readonly pp: number;
  readonly maxpp: number;
  readonly disabled: boolean;
};

export type BoostsSnapshot = {
  readonly atk: number;
  readonly def: number;
  readonly spa: number;
  readonly spd: number;
  readonly spe: number;
  readonly accuracy: number;
  readonly evasion: number;
};

export type PokemonSnapshot = {
  readonly species: string;
  readonly active: boolean;
  readonly hp: number;
  readonly maxhp: number;
  readonly fainted: boolean;
  readonly status: string;
  readonly statusState: EffectSnapshot | null;
  readonly boosts: BoostsSnapshot;
  readonly ability: string;
  readonly item: string;
  readonly lastItem: string;
  readonly types: readonly string[];
  readonly terastallized: string | null;
  readonly volatiles: readonly EffectSnapshot[];
  readonly activeTurns: number;
  readonly hurtThisTurn: boolean;
  readonly usedItemThisTurn: boolean;
  readonly chewing: string;
  readonly lastMove: string;
  readonly busted: boolean;
  readonly spent: readonly string[];
  readonly abilityState: {readonly [key: string]: Scalar};
  readonly moves: readonly MoveSlotSnapshot[];
};

export type SideSnapshot = {
  readonly id: string;
  readonly pokemon: readonly PokemonSnapshot[];
  readonly conditions: readonly EffectSnapshot[];
};

export type FieldSnapshot = {
  readonly weather: EffectSnapshot | null;
  readonly terrain: EffectSnapshot | null;
  readonly pseudoWeather: readonly EffectSnapshot[];
};

export type BattleSnapshot = {
  readonly turn: number;
  readonly ended: boolean;
  readonly winner: string | null;
  readonly field: FieldSnapshot;
  readonly sides: readonly SideSnapshot[];
};

const BOOST_IDS = ['atk', 'def', 'spa', 'spd', 'spe', 'accuracy', 'evasion'] as const;

const NON_STATE_KEYS = new Set(['id', 'name', 'target', 'source', 'sourceSlot', 'sourceEffect', 'effectOrder']);

function isScalar(value: unknown): value is Scalar {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

const SOURCED = new Set(['attract']);

type Placed = {readonly side: {readonly n: number}; readonly position: number};

function placeOf(value: unknown): string | null {
  const placed = value as Placed | undefined;
  return placed?.side === undefined || typeof placed.position !== 'number' ? null : `${placed.side.n}:${placed.position}`;
}

function effectSnapshot(id: string, state: {readonly [key: string]: unknown}): EffectSnapshot {
  const scalars: {[key: string]: Scalar} = {};
  const opaque: string[] = [];
  const source = SOURCED.has(id) ? placeOf(state['source']) : null;
  if (source !== null) scalars['source'] = source;
  for (const key of Object.keys(state).sort()) {
    if (NON_STATE_KEYS.has(key)) continue;
    const value = state[key];
    if (isScalar(value)) {
      scalars[key] = value;
    } else if (value !== undefined && value !== null) {
      opaque.push(key);
    }
  }
  return {id, state: scalars, opaque};
}

function abilityStateOf(pokemon: Pokemon): {[key: string]: Scalar} {
  const tracked: {[key: string]: Scalar} = {};
  for (const key of TRACKED_ABILITY_STATE[pokemon.ability] ?? []) {
    const value = trackedHome(pokemon, key)[key];
    if (value === false && UNSET_WHEN_FALSE.includes(key)) continue;
    if (isScalar(value)) tracked[key] = value;
  }
  return tracked;
}

type ChewState ={readonly berry?: {readonly id: string}; readonly counter?: number};

function chewingOf(pokemon: Pokemon): string {
  const held = pokemon.abilityState as unknown as ChewState;
  return held.berry === undefined ? '' : `${held.berry.id}:${held.counter ?? 0}`;
}

function pokemonSnapshot(pokemon: Pokemon): PokemonSnapshot {
  const boosts = {} as {[K in (typeof BOOST_IDS)[number]]: number};
  for (const id of BOOST_IDS) boosts[id] = pokemon.boosts[id];
  return {
    species: pokemon.species.name,
    active: pokemon.isActive,
    hp: pokemon.hp,
    maxhp: pokemon.maxhp,
    fainted: pokemon.fainted,
    status: pokemon.status,
    statusState: pokemon.status ? effectSnapshot(pokemon.status, pokemon.statusState) : null,
    boosts,
    ability: pokemon.ability,
    item: pokemon.item,
    lastItem: pokemon.lastItem,
    types: pokemon.terastallized !== undefined && pokemon.terastallized !== 'Stellar' ? [pokemon.terastallized] : [...pokemon.types],
    terastallized: pokemon.terastallized ?? null,
    volatiles: Object.keys(pokemon.volatiles)
      .sort()
      .map(id => {
        const state = pokemon.volatiles[id];
        return effectSnapshot(id, state ?? {});
      }),
    activeTurns: pokemon.activeTurns,
    hurtThisTurn: Boolean(pokemon.hurtThisTurn),
    usedItemThisTurn: pokemon.usedItemThisTurn,
    chewing: chewingOf(pokemon),
    lastMove: pokemon.lastMove?.id ?? '',
    busted: (pokemon.abilityState as unknown as {readonly busted?: boolean}).busted === true,
    spent: Object.entries(SPENT_FLAGS)
      .filter(([, flag]) => (pokemon as unknown as {readonly [flag: string]: unknown})[flag] === true)
      .map(([ability]) => ability)
      .sort(),
    abilityState: abilityStateOf(pokemon),
    moves: pokemon.moveSlots.map(slot => ({
      id: slot.id,
      pp: slot.pp,
      maxpp: slot.maxpp,
      disabled: slot.disabled !== false,
    })),
  };
}

function sideSnapshot(side: Side): SideSnapshot {
  return {
    id: side.id,
    pokemon: side.pokemon.filter(pokemon => pokemon.name !== PARTNER).map(pokemonSnapshot),
    conditions: Object.keys(side.sideConditions)
      .sort()
      .map(id => effectSnapshot(id, side.sideConditions[id] ?? {})),
  };
}

export function snapshotBattle(battle: Battle): BattleSnapshot {
  const field = battle.field;
  return {
    turn: battle.turn,
    ended: battle.ended,
    winner: battle.winner ?? null,
    field: {
      weather: field.weather ? effectSnapshot(field.weather, field.weatherState) : null,
      terrain: field.terrain ? effectSnapshot(field.terrain, field.terrainState) : null,
      pseudoWeather: Object.keys(field.pseudoWeather)
        .sort()
        .map(id => effectSnapshot(id, field.pseudoWeather[id] ?? {})),
    },
    sides: battle.sides.map(sideSnapshot),
  };
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as {[key: string]: unknown})
    .filter(([, entry]) => entry !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`);
  return `{${entries.join(',')}}`;
}

export function snapshotKey(snapshot: BattleSnapshot): string {
  return stableStringify(snapshot);
}

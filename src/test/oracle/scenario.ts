import {Battle, toID} from '@pkmn/sim';
import type {ID, PokemonSet, SparseBoostsTable, StatsTable} from '@pkmn/sim';

export type OracleSet = {
  readonly name: string;
  readonly species: string;
  readonly item: string;
  readonly ability: string;
  readonly moves: readonly string[];
  readonly nature: string;
  readonly gender: string;
  readonly evs: StatsTable;
  readonly ivs: StatsTable;
  readonly level: number;
  readonly happiness: number;
  readonly teraType: string;
};

export type VolatileScalar = number | boolean | string;

export type OracleVolatile = {
  readonly id: string;
  readonly state?: {readonly [key: string]: VolatileScalar};
};

export type ActiveState = {
  readonly hp?: number;
  readonly status?: string;
  readonly boosts?: SparseBoostsTable;
  readonly volatiles?: readonly OracleVolatile[];
};

export const SOURCE_DEPENDENT: readonly string[] = [
  'attract',
  'auroraveil',
  'counter',
  'followme',
  'imprison',
  'lightscreen',
  'lockon',
  'magiccoat',
  'magicroom',
  'mirrorcoat',
  'octolock',
  'partiallytrapped',
  'ragepowder',
  'reflect',
  'skydrop',
  'snatch',
  'spotlight',
  'syrupbomb',
  'uproar',
  'wish',
  'yawn',
];

export type OracleSide = {
  readonly team: readonly OracleSet[];
  readonly state?: ActiveState;
  readonly conditions?: readonly string[];
};

export type OracleField = {
  readonly weather?: string;
  readonly terrain?: string;
  readonly pseudoWeather?: readonly string[];
};

export type OracleScenario = {
  readonly formatid?: string;
  readonly p1: OracleSide;
  readonly p2: OracleSide;
  readonly field?: OracleField;
  readonly choices: readonly [string, string];
};

const SEED = 'sodium,0000000000000000000000000000000000000000000000000000000000000000' as const;

const DEFAULT_FORMAT = 'gen9anythinggoes';

const PROVENANCE = new Set(['id', 'name', 'target', 'source', 'sourceSlot', 'sourceEffect', 'effectOrder']);

function toPokemonSet(set: OracleSet): PokemonSet {
  return {
    name: set.name,
    species: set.species,
    item: set.item,
    ability: set.ability,
    moves: [...set.moves],
    nature: set.nature,
    gender: set.gender,
    evs: {...set.evs},
    ivs: {...set.ivs},
    level: set.level,
    happiness: set.happiness,
    teraType: set.teraType,
  };
}

function applyActiveState(battle: Battle, side: 'p1' | 'p2', state: ActiveState): void {
  const pokemon = battle[side].active[0];
  if (!pokemon) throw new Error(`oracle setup: ${side} has no active Pokemon`);

  if (state.hp !== undefined) {
    pokemon.hp = state.hp;
    if (pokemon.hp !== state.hp) {
      throw new Error(`oracle setup: ${side} hp is ${pokemon.hp} after setting ${state.hp}`);
    }
  }

  if (state.status !== undefined) {
    if (!battle.dex.conditions.get(state.status).exists) {
      throw new Error(`oracle setup: "${state.status}" is not a condition this generation knows`);
    }
    pokemon.setStatus(state.status, null, null, true);
    if (pokemon.status !== toID(state.status)) {
      throw new Error(`oracle setup: ${side} status is "${pokemon.status}" after setting "${state.status}"`);
    }
  }

  if (state.volatiles !== undefined) applyVolatiles(battle, side, state.volatiles);

  if (state.boosts !== undefined) {
    pokemon.setBoost(state.boosts);
    for (const [id, wanted] of Object.entries(state.boosts)) {
      const applied = pokemon.boosts[id as keyof SparseBoostsTable];
      if (applied !== wanted) {
        throw new Error(`oracle setup: ${side} ${id} boost is ${applied} after setting ${wanted}`);
      }
    }
  }
}

function applyVolatiles(battle: Battle, side: 'p1' | 'p2', volatiles: readonly OracleVolatile[]): void {
  const pokemon = battle[side].active[0];
  if (!pokemon) throw new Error(`oracle setup: ${side} has no active Pokemon`);
  for (const volatile of volatiles) {
    const id = toID(volatile.id);
    if (!battle.dex.conditions.get(id).exists) {
      throw new Error(`oracle setup: "${volatile.id}" is not a condition this generation knows`);
    }
    if (SOURCE_DEPENDENT.includes(id)) {
      throw new Error(`oracle setup: the volatile "${id}" behaves differently depending on who applied it, which a scenario cannot say`);
    }
    pokemon.addVolatile(id);
    const applied = pokemon.volatiles[id] as {[key: string]: unknown} | undefined;
    if (applied === undefined) throw new Error(`oracle setup: ${side} has no "${id}" after adding it`);
    const named = volatile.state ?? {};
    for (const [key, wanted] of Object.entries(named)) {
      applied[key] = wanted;
      if (applied[key] !== wanted) {
        throw new Error(`oracle setup: ${side} "${id}" ${key} is ${String(applied[key])} after setting ${String(wanted)}`);
      }
    }
    const unasked = Object.keys(applied).filter(key => !PROVENANCE.has(key) && !(key in named));
    if (unasked.length > 0) {
      throw new Error(`oracle setup: applying "${id}" gave it ${unasked.sort().join(', ')}, which the spec did not set`);
    }
  }
}

function applySideConditions(battle: Battle, side: 'p1' | 'p2', conditions: readonly string[]): void {
  for (const name of conditions) {
    if (!battle.dex.conditions.get(name).exists) {
      throw new Error(`oracle setup: "${name}" is not a condition this generation knows`);
    }
    battle[side].addSideCondition(name, 'debug');
    if (!(toID(name) in battle[side].sideConditions)) {
      throw new Error(`oracle setup: ${side} has no "${name}" after adding it`);
    }
  }
}

function applyField(battle: Battle, field: OracleField): void {
  if (field.weather !== undefined) {
    battle.field.setWeather(field.weather, 'debug');
    if (battle.field.weather !== toID(field.weather)) {
      throw new Error(`oracle setup: weather is "${battle.field.weather}" after setting "${field.weather}"`);
    }
  }
  if (field.terrain !== undefined) {
    battle.field.setTerrain(field.terrain, 'debug');
    if (battle.field.terrain !== toID(field.terrain)) {
      throw new Error(`oracle setup: terrain is "${battle.field.terrain}" after setting "${field.terrain}"`);
    }
  }
  for (const name of field.pseudoWeather ?? []) {
    if (!battle.dex.conditions.get(name).exists) {
      throw new Error(`oracle setup: "${name}" is not a condition this generation knows`);
    }
    battle.field.addPseudoWeather(name, 'debug');
    if (!(toID(name) in battle.field.pseudoWeather)) {
      throw new Error(`oracle setup: the field has no "${name}" after adding it`);
    }
  }
}

export function buildBattle(scenario: OracleScenario): Battle {
  const battle = new Battle({
    formatid: toID(scenario.formatid ?? DEFAULT_FORMAT),
    seed: SEED,
    strictChoices: true,
    p1: {name: 'p1', team: scenario.p1.team.map(toPokemonSet)},
    p2: {name: 'p2', team: scenario.p2.team.map(toPokemonSet)},
  });

  if (battle.requestState === 'teampreview') battle.makeChoices('default', 'default');
  if (battle.requestState !== 'move') {
    throw new Error(`oracle setup: battle is awaiting "${battle.requestState}" rather than a move`);
  }

  if (scenario.p1.state) applyActiveState(battle, 'p1', scenario.p1.state);
  if (scenario.p2.state) applyActiveState(battle, 'p2', scenario.p2.state);
  if (scenario.p1.conditions) applySideConditions(battle, 'p1', scenario.p1.conditions);
  if (scenario.p2.conditions) applySideConditions(battle, 'p2', scenario.p2.conditions);
  if (scenario.field) applyField(battle, scenario.field);

  return battle;
}

export const FORMAT_ID: ID = toID(DEFAULT_FORMAT);

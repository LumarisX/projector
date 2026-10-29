import {Battle, Dex, toID} from '@pkmn/sim';
import type {Format, ID, PokemonSet, SparseBoostsTable, StatsTable} from '@pkmn/sim';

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

export type ConditionScalar = number | boolean | string;

export type OracleCondition = {
  readonly id: string;
  readonly state?: {readonly [key: string]: ConditionScalar};
};

export type ActiveState = {
  readonly hp?: number;
  readonly status?: OracleCondition;
  readonly boosts?: SparseBoostsTable;
  readonly volatiles?: readonly OracleCondition[];
  readonly pp?: readonly number[];
  readonly activeTurns?: number;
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
  readonly conditions?: readonly OracleCondition[];
};

export type OracleField = {
  readonly weather?: OracleCondition;
  readonly terrain?: OracleCondition;
  readonly pseudoWeather?: readonly OracleCondition[];
};

export type OracleScenario = {
  readonly formatid?: string;
  readonly mod?: string;
  readonly gameType?: 'doubles';
  readonly turn?: number;
  readonly p1: OracleSide;
  readonly p2: OracleSide;
  readonly field?: OracleField;
  readonly choices: readonly [string, string];
};

const SEED = 'sodium,0000000000000000000000000000000000000000000000000000000000000000' as const;

const DEFAULT_FORMAT = 'gen9anythinggoes';

const DOUBLES_FORMAT = 'gen9doublescustomgame';

export const PARTNER = 'Partner';

const STILL: StatsTable = {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0};

const PERFECT: StatsTable = {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31};

function partner(level: number): OracleSet {
  return {
    name: PARTNER,
    species: 'Shuckle',
    item: '',
    ability: 'Ball Fetch',
    moves: ['Protect'],
    nature: 'Serious',
    gender: 'M',
    evs: STILL,
    ivs: PERFECT,
    level,
    happiness: 255,
    teraType: 'Bug',
  };
}

export const PARTNER_CHOICE = 'move 1';

const SLOWEST_PARTNER = 1;

const SLOWER_PARTNER = 50;

function withPartner(team: readonly OracleSet[], level: number): readonly OracleSet[] {
  const [lead, ...bench] = team;
  if (lead === undefined) throw new Error('oracle setup: a doubles side needs a lead before its partner');
  return [lead, partner(level), ...bench];
}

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
    const id = known(battle, state.status);
    pokemon.setStatus(id, null, null, true);
    if (pokemon.status !== id) {
      throw new Error(`oracle setup: ${side} status is "${pokemon.status}" after setting "${id}"`);
    }
    readBack(pokemon.statusState as {[key: string]: unknown}, state.status, side);
  }

  if (state.pp !== undefined) {
    state.pp.forEach((remaining, index) => {
      const slot = pokemon.moveSlots[index];
      if (slot === undefined) throw new Error(`oracle setup: ${side} has no move in slot ${index}`);
      slot.pp = remaining;
      if (slot.pp !== remaining) {
        throw new Error(`oracle setup: ${side} ${slot.id} has ${slot.pp} pp after setting ${remaining}`);
      }
    });
  }

  if (state.activeTurns !== undefined) {
    pokemon.activeTurns = state.activeTurns;
    pokemon.activeMoveActions = state.activeTurns - 1;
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

function readBack(applied: {[key: string]: unknown} | undefined, wanted: OracleCondition, where: string): void {
  if (applied === undefined) throw new Error(`oracle setup: ${where} has no "${wanted.id}" after adding it`);
  const named = wanted.state ?? {};
  for (const [key, value] of Object.entries(named)) {
    applied[key] = value;
    if (applied[key] !== value) {
      throw new Error(`oracle setup: ${where} "${wanted.id}" ${key} is ${String(applied[key])} after setting ${String(value)}`);
    }
  }
  const unasked = Object.keys(applied).filter(key => !PROVENANCE.has(key) && !(key in named));
  if (unasked.length > 0) {
    throw new Error(`oracle setup: applying "${wanted.id}" gave it ${unasked.sort().join(', ')}, which the spec did not set`);
  }
}

function applyVolatiles(battle: Battle, side: 'p1' | 'p2', volatiles: readonly OracleCondition[]): void {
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
    const named = volatile.state?.['move'];
    const previous = battle.activeMove;
    if (typeof named === 'string') battle.activeMove = battle.dex.getActiveMove(named);
    pokemon.addVolatile(id);
    battle.activeMove = previous;
    readBack(pokemon.volatiles[id] as {[key: string]: unknown} | undefined, volatile, side);
  }
}

function known(battle: Battle, wanted: OracleCondition): ID {
  if (!battle.dex.conditions.get(wanted.id).exists) {
    throw new Error(`oracle setup: "${wanted.id}" is not a condition this generation knows`);
  }
  return toID(wanted.id);
}

function applySideConditions(battle: Battle, side: 'p1' | 'p2', conditions: readonly OracleCondition[]): void {
  for (const wanted of conditions) {
    const id = known(battle, wanted);
    battle[side].addSideCondition(id, 'debug');
    readBack(battle[side].sideConditions[id] as {[key: string]: unknown} | undefined, wanted, side);
  }
}

function applyField(battle: Battle, field: OracleField): void {
  if (field.weather !== undefined) {
    const id = known(battle, field.weather);
    battle.field.setWeather(id, 'debug');
    if (battle.field.weather !== id) {
      throw new Error(`oracle setup: weather is "${battle.field.weather}" after setting "${id}"`);
    }
    readBack(battle.field.weatherState as {[key: string]: unknown}, field.weather, 'the field');
  }
  if (field.terrain !== undefined) {
    const id = known(battle, field.terrain);
    battle.field.setTerrain(id, 'debug');
    if (battle.field.terrain !== id) {
      throw new Error(`oracle setup: terrain is "${battle.field.terrain}" after setting "${id}"`);
    }
    readBack(battle.field.terrainState as {[key: string]: unknown}, field.terrain, 'the field');
  }
  for (const wanted of field.pseudoWeather ?? []) {
    const id = known(battle, wanted);
    battle.field.addPseudoWeather(id, 'debug');
    readBack(battle.field.pseudoWeather[id] as {[key: string]: unknown} | undefined, wanted, 'the field');
  }
}

const DRAWN_AT_RANDOM = 'randomNormal';

function placeholderTargetsWithoutChance(battle: Battle): void {
  const drawn = battle.getRandomTarget.bind(battle);
  battle.getRandomTarget = (pokemon, move) => {
    const aim = typeof move === 'string' ? battle.dex.moves.get(move).target : move.target;
    if (aim === DRAWN_AT_RANDOM) return drawn(pokemon, move);
    return pokemon.side.foe.active.find(foe => foe !== null && !foe.fainted) ?? drawn(pokemon, move);
  };
}

function formatOf(scenario: OracleScenario): {formatid: ID; format?: Format} {
  const formatid = toID(scenario.formatid ?? (scenario.gameType === 'doubles' ? DOUBLES_FORMAT : DEFAULT_FORMAT));
  if (scenario.mod === undefined) return {formatid};
  const mod = toID(scenario.mod);
  if (Dex.dexes[mod] === undefined) {
    throw new Error(`oracle setup: no mod "${scenario.mod}" is registered with the sim`);
  }
  return {formatid, format: {...Dex.formats.get(formatid), mod} as Format};
}

export function buildBattle(scenario: OracleScenario): Battle {
  const doubles = scenario.gameType === 'doubles';
  const p1 = doubles ? withPartner(scenario.p1.team, SLOWEST_PARTNER) : scenario.p1.team;
  const p2 = doubles ? withPartner(scenario.p2.team, SLOWER_PARTNER) : scenario.p2.team;
  const battle = new Battle({
    ...formatOf(scenario),
    seed: SEED,
    strictChoices: true,
    p1: {name: 'p1', team: p1.map(toPokemonSet)},
    p2: {name: 'p2', team: p2.map(toPokemonSet)},
  });
  if (doubles && battle.gameType !== 'doubles') throw new Error(`oracle setup: "${battle.format.id}" is not a doubles format`);
  if (doubles) placeholderTargetsWithoutChance(battle);

  if (battle.requestState === 'teampreview') battle.makeChoices('default', 'default');
  if (battle.requestState !== 'move') {
    throw new Error(`oracle setup: battle is awaiting "${battle.requestState}" rather than a move`);
  }

  if (scenario.p1.state) applyActiveState(battle, 'p1', scenario.p1.state);
  if (scenario.p2.state) applyActiveState(battle, 'p2', scenario.p2.state);
  if (scenario.p1.conditions) applySideConditions(battle, 'p1', scenario.p1.conditions);
  if (scenario.p2.conditions) applySideConditions(battle, 'p2', scenario.p2.conditions);
  if (scenario.field) applyField(battle, scenario.field);
  if (scenario.turn !== undefined) battle.turn = scenario.turn;

  return battle;
}

export const FORMAT_ID: ID = toID(DEFAULT_FORMAT);

import type {SparseBoostsTable} from '@pkmn/sim';
import type {Battle, BattleVitals, PokemonBuild, PokemonVitals} from '../../state';
import {BOOST_IDS} from '../../state';
import type {ActiveState, OracleField, OracleScenario, OracleSet, OracleSide, OracleVolatile, VolatileScalar} from './scenario';

function unsupported(what: string): never {
  throw new Error(`the oracle cannot set up ${what}`);
}

function oracleSet(build: PokemonBuild, vitals: PokemonVitals): OracleSet {
  if (build.moves.length === 0) unsupported(`${build.species.name} with no moves`);
  if (vitals.ability.id !== build.baseAbility.id) unsupported('an ability changed away from the set');
  if (vitals.lastItem !== null) unsupported('an already consumed item');
  if (vitals.terastallized !== null) unsupported('a terastallised Pokemon');
  if (vitals.types.join('/') !== build.species.types.join('/')) unsupported('types changed away from the species');
  build.moves.forEach((slot, index) => {
    if (vitals.pp[index] !== slot.maxpp) unsupported(`${slot.move.name} at ${vitals.pp[index]} of ${slot.maxpp} pp`);
  });
  return {
    name: build.species.name,
    species: build.species.name,
    item: vitals.item?.name ?? '',
    ability: build.baseAbility.name,
    moves: build.moves.map(slot => slot.move.name),
    nature: build.nature.name,
    gender: build.gender,
    evs: build.evs,
    ivs: build.ivs,
    level: build.level,
    happiness: build.happiness,
    teraType: build.teraType,
  };
}

function oracleVolatiles(vitals: PokemonVitals): readonly OracleVolatile[] {
  return vitals.volatiles.map(entry => {
    const state: {[key: string]: VolatileScalar} = {};
    for (const [key, value] of Object.entries(entry.state)) state[key] = value;
    return Object.keys(state).length > 0 ? {id: entry.id, state} : {id: entry.id};
  });
}

function activeState(build: PokemonBuild, vitals: PokemonVitals): ActiveState | undefined {
  const state: {hp?: number; status?: string; boosts?: SparseBoostsTable; volatiles?: readonly OracleVolatile[]} = {};
  if (vitals.volatiles.length > 0) state.volatiles = oracleVolatiles(vitals);
  if (vitals.hp !== build.stats.hp) state.hp = vitals.hp;
  if (vitals.status !== null) {
    if (Object.keys(vitals.status.state).length > 0) unsupported(`the status "${vitals.status.id}" with its counters set`);
    state.status = vitals.status.id;
  }
  const boosts: SparseBoostsTable = {};
  for (const id of BOOST_IDS) if (vitals.boosts[id] !== 0) boosts[id] = vitals.boosts[id];
  if (Object.keys(boosts).length > 0) state.boosts = boosts;
  return Object.keys(state).length > 0 ? state : undefined;
}

function untouched(build: PokemonBuild, vitals: PokemonVitals): boolean {
  return activeState(build, vitals) === undefined;
}

function oracleSide(battle: Battle, side: 0 | 1): OracleSide {
  const build = battle.build.sides[side];
  const vitals = battle.vitals.sides[side];
  if (vitals.active.length !== 1 || vitals.active[0] !== 0) unsupported('an active that is not the lead');
  for (const condition of vitals.conditions) {
    if (Object.keys(condition.state).length > 0) unsupported(`the side condition "${condition.id}" with its counters set`);
  }
  const team = build.team.map((member, index) => {
    const memberVitals = vitals.pokemon[index]!;
    if (index > 0 && !untouched(member, memberVitals)) unsupported(`${member.species.name} on the bench in a state of its own`);
    return oracleSet(member, memberVitals);
  });
  const state = activeState(build.team[0]!, vitals.pokemon[0]!);
  const conditions = vitals.conditions.map(condition => condition.id);
  const built = conditions.length > 0 ? {team, conditions} : {team};
  return state === undefined ? built : {...built, state};
}

function oracleField(field: BattleVitals['field']): OracleField | undefined {
  const spec: {weather?: string; terrain?: string; pseudoWeather?: readonly string[]} = {};
  for (const condition of field.pseudoWeather) {
    if (Object.keys(condition.state).length > 0) unsupported(`the field condition "${condition.id}" with its counters set`);
  }
  if (field.pseudoWeather.length > 0) spec.pseudoWeather = field.pseudoWeather.map(condition => condition.id);
  for (const [entry, name] of [
    [field.weather, 'weather'],
    [field.terrain, 'terrain'],
  ] as const) {
    if (entry === null) continue;
    if (Object.keys(entry.state).length > 0) unsupported(`${name} "${entry.id}" with its counters set`);
    spec[name] = entry.id;
  }
  return Object.keys(spec).length > 0 ? spec : undefined;
}

function choice(battle: Battle, side: 0 | 1): string {
  const action = battle.commitment[side][0];
  if (action === undefined) unsupported(`side ${side} with no action`);
  if (battle.commitment[side].length > 1) unsupported('more than one action a side');
  return `move ${action.slot + 1}`;
}

export function oracleScenario(battle: Battle): OracleScenario {
  if (battle.vitals.turn !== 1) unsupported(`a battle already on turn ${battle.vitals.turn}`);
  const field = oracleField(battle.vitals.field);
  const scenario = {
    p1: oracleSide(battle, 0),
    p2: oracleSide(battle, 1),
    choices: [choice(battle, 0), choice(battle, 1)] as [string, string],
  };
  return field === undefined ? scenario : {...scenario, field};
}

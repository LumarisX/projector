import type {SparseBoostsTable} from '@pkmn/sim';
import type {Battle, BattleVitals, ConditionSet, ConditionState, PokemonBuild, PokemonVitals} from '../../state';
import {BOOST_IDS} from '../../state';
import type {ActiveState, ConditionScalar, OracleCondition, OracleField, OracleScenario, OracleSet, OracleSide} from './scenario';

function unsupported(what: string): never {
  throw new Error(`the oracle cannot set up ${what}`);
}

function spentPP(build: PokemonBuild, vitals: PokemonVitals): boolean {
  return build.moves.some((slot, index) => vitals.pp[index] !== slot.maxpp);
}

function oracleSet(build: PokemonBuild, vitals: PokemonVitals): OracleSet {
  if (build.moves.length === 0) unsupported(`${build.species.name} with no moves`);
  if (vitals.ability.id !== build.baseAbility.id) unsupported('an ability changed away from the set');
  if (vitals.lastItem !== null) unsupported('an already consumed item');
  if (vitals.terastallized !== null) unsupported('a terastallised Pokemon');
  if (vitals.types.join('/') !== build.species.types.join('/')) unsupported('types changed away from the species');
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

function oracleCondition(entry: ConditionState): OracleCondition {
  const state: {[key: string]: ConditionScalar} = {};
  for (const [key, value] of Object.entries(entry.state)) state[key] = value;
  return Object.keys(state).length > 0 ? {id: entry.id, state} : {id: entry.id};
}

function oracleConditions(set: ConditionSet): readonly OracleCondition[] {
  return set.map(oracleCondition);
}

function activeState(build: PokemonBuild, vitals: PokemonVitals): ActiveState | undefined {
  const state: {
    hp?: number;
    status?: OracleCondition;
    boosts?: SparseBoostsTable;
    volatiles?: readonly OracleCondition[];
    pp?: readonly number[];
  } = {};
  if (vitals.volatiles.length > 0) state.volatiles = oracleConditions(vitals.volatiles);
  if (spentPP(build, vitals)) state.pp = build.moves.map((_slot, index) => vitals.pp[index]!);
  if (vitals.hp !== build.stats.hp) state.hp = vitals.hp;
  if (vitals.status !== null) state.status = oracleCondition(vitals.status);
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
  const team = build.team.map((member, index) => {
    const memberVitals = vitals.pokemon[index]!;
    if (index > 0 && !untouched(member, memberVitals)) unsupported(`${member.species.name} on the bench in a state of its own`);
    return oracleSet(member, memberVitals);
  });
  const state = activeState(build.team[0]!, vitals.pokemon[0]!);
  const conditions = oracleConditions(vitals.conditions);
  const built = conditions.length > 0 ? {team, conditions} : {team};
  return state === undefined ? built : {...built, state};
}

function oracleField(field: BattleVitals['field']): OracleField | undefined {
  const spec: {weather?: OracleCondition; terrain?: OracleCondition; pseudoWeather?: readonly OracleCondition[]} = {};
  if (field.pseudoWeather.length > 0) spec.pseudoWeather = oracleConditions(field.pseudoWeather);
  if (field.weather !== null) spec.weather = oracleCondition(field.weather);
  if (field.terrain !== null) spec.terrain = oracleCondition(field.terrain);
  return Object.keys(spec).length > 0 ? spec : undefined;
}

const AIMED_IN_DOUBLES: readonly string[] = ['normal', 'any', 'adjacentFoe'];

const FOE_IN_FRONT = 1;

function choice(battle: Battle, side: 0 | 1): string {
  const action = battle.commitment[side][0];
  if (action === undefined) unsupported(`side ${side} with no action`);
  if (battle.commitment[side].length > 1) unsupported('more than one action a side');
  const evolving = action.mega ? ' mega' : '';
  if (battle.build.gameType !== 'doubles') return `move ${action.slot + 1}${evolving}`;
  const move = battle.build.sides[side].team[0]!.moves[action.slot]!.move;
  const aimed = AIMED_IN_DOUBLES.includes(move.target) ? ` ${FOE_IN_FRONT}` : '';
  return `move ${action.slot + 1}${aimed}${evolving}`;
}

export function oracleScenario(battle: Battle, mod?: string): OracleScenario {
  if (battle.vitals.turn !== 1) unsupported(`a battle already on turn ${battle.vitals.turn}`);
  const field = oracleField(battle.vitals.field);
  const scenario = {
    p1: oracleSide(battle, 0),
    p2: oracleSide(battle, 1),
    choices: [choice(battle, 0), choice(battle, 1)] as [string, string],
    ...(mod === undefined ? {} : {mod}),
    ...(battle.build.gameType === 'doubles' ? {gameType: 'doubles' as const} : {}),
  };
  return field === undefined ? scenario : {...scenario, field};
}

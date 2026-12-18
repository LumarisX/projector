import type {ID} from '@pkmn/data';
import type {SparseBoostsTable} from '@pkmn/sim';
import type {Action, Battle, BattleVitals, ConditionSet, ConditionState, Participant, PokemonBuild, PokemonVitals} from '../../state';
import {ABILITIES} from '../../mechanics';
import {BOOST_IDS, hasCondition, shownBuild, vitalsAt} from '../../state';
import type {ActiveState, BenchState, ConditionScalar, OracleCondition, OracleField, OracleScenario, OracleSet, OracleSide} from './scenario';
import {TRACKED_ABILITY_STATE} from './scenario';

const MIMICRY = 'mimicry';

const COMMANDING = 'commanding' as ID;

function unsupported(what: string): never {
  throw new Error(`the oracle cannot set up ${what}`);
}

function spentPP(build: PokemonBuild, vitals: PokemonVitals): boolean {
  return build.moves.some((slot, index) => vitals.pp[index] !== slot.maxpp);
}

function oracleSet(build: PokemonBuild, vitals: PokemonVitals): OracleSet {
  if (build.moves.length === 0) unsupported(`${build.species.name} with no moves`);
  if (vitals.ability.id !== build.baseAbility.id) unsupported('an ability changed away from the set');
  if (vitals.terastallized === null && vitals.types.join('/') !== shownBuild(build, vitals).species.types.join('/') && vitals.ability.id !== MIMICRY) {
    unsupported('types changed away from the species');
  }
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

const LEAD_TURNS = 1;

const BENCH_TURNS = 0;

function activeState(build: PokemonBuild, vitals: PokemonVitals, turns: number): ActiveState | undefined {
  const state: {
    hp?: number;
    status?: OracleCondition;
    boosts?: SparseBoostsTable;
    volatiles?: readonly OracleCondition[];
    pp?: readonly number[];
    activeTurns?: number;
    lastItem?: string;
    chewing?: {berry: string; counter: number};
    lastMove?: string;
    abilityState?: {readonly [key: string]: string | number | boolean};
    spent?: readonly string[];
    species?: string;
    terastallized?: string;
  } = {};
  if (vitals.terastallized !== null) state.terastallized = vitals.terastallized;
  const entrySpent = vitals.activeTurns > 0 && ABILITIES[build.baseAbility.id]?.oncePerBattle === true ? [build.baseAbility.id] : [];
  if (vitals.spent.join(',') !== entrySpent.join(',')) state.spent = vitals.spent;
  if (vitals.hurtThisTurn) throw new Error('the oracle cannot start a turn on a Pokemon already hurt this turn');
  if (vitals.usedItemThisTurn) throw new Error('the oracle cannot start a turn on a Pokemon that already used its item this turn');
  if (vitals.lastItem !== null) state.lastItem = vitals.lastItem.id;
  if (vitals.chewing !== null) state.chewing = {berry: vitals.chewing.berry.id, counter: vitals.chewing.counter};
  if (vitals.lastMove !== null) state.lastMove = vitals.lastMove;
  if (vitals.activeTurns > 0 && TRACKED_ABILITY_STATE[vitals.ability.id] !== undefined) state.abilityState = vitals.abilityState;
  if (vitals.forme !== null && vitals.forme.permanent) throw new Error('the oracle cannot start a turn on a Pokemon that changed forme for good in battle');
  if (vitals.forme !== null) state.species = build.formes[vitals.forme.id]?.species.name ?? vitals.forme.id;
  else if (vitals.activeTurns > 0 && Object.keys(build.formes).length > 0) state.species = build.species.name;
  if (vitals.busted) throw new Error('the oracle cannot start a turn on a broken disguise');
  if (vitals.activeTurns !== turns) state.activeTurns = vitals.activeTurns;
  if (vitals.volatiles.length > 0) state.volatiles = oracleConditions(vitals.volatiles);
  if (spentPP(build, vitals)) state.pp = build.moves.map((_slot, index) => vitals.pp[index]!);
  if (vitals.hp !== build.stats.hp) state.hp = vitals.hp;
  if (vitals.status !== null) state.status = oracleCondition(vitals.status);
  const boosts: SparseBoostsTable = {};
  for (const id of BOOST_IDS) if (vitals.boosts[id] !== 0) boosts[id] = vitals.boosts[id];
  if (Object.keys(boosts).length > 0) state.boosts = boosts;
  return Object.keys(state).length > 0 ? state : undefined;
}

const SET_ON_THE_BENCH: readonly string[] = ['hp', 'status'];

function benchState(build: PokemonBuild, vitals: PokemonVitals): BenchState | undefined {
  const state = activeState(build, vitals, BENCH_TURNS);
  if (state === undefined) return undefined;
  const unset = Object.keys(state).filter(key => !SET_ON_THE_BENCH.includes(key));
  if (unset.length > 0) unsupported(`${build.species.name} on the bench with ${unset.sort().join(', ')} of its own`);
  return state;
}

function partneredSide(battle: Battle, side: 0 | 1): boolean {
  return battle.build.gameType === 'doubles' && battle.vitals.sides[side].active.length < 2;
}

function simIndex(battle: Battle, side: 0 | 1, index: number): number {
  return partneredSide(battle, side) && index >= 1 ? index + 1 : index;
}

function leads(battle: Battle, side: 0 | 1): number {
  const active = battle.vitals.sides[side].active;
  const most = battle.build.gameType === 'doubles' ? 2 : 1;
  if (active.length > most || active.some((index, position) => index !== position)) unsupported('an active that is not a lead');
  return active.length;
}

function oracleSide(battle: Battle, side: 0 | 1): OracleSide {
  const build = battle.build.sides[side];
  const vitals = battle.vitals.sides[side];
  const fielded = leads(battle, side);
  const bench: {readonly index: number; readonly state: BenchState}[] = [];
  const team = build.team.map((member, index) => {
    const memberVitals = vitals.pokemon[index]!;
    const held = index >= fielded ? benchState(member, memberVitals) : undefined;
    if (held !== undefined) bench.push({index: simIndex(battle, side, index), state: held});
    return oracleSet(member, memberVitals);
  });
  const state = activeState(build.team[0]!, vitals.pokemon[0]!, LEAD_TURNS);
  const allyState = fielded > 1 ? activeState(build.team[1]!, vitals.pokemon[1]!, LEAD_TURNS) : undefined;
  const conditions = oracleConditions(vitals.conditions);
  return {
    team,
    ...(conditions.length > 0 ? {conditions} : {}),
    ...(state === undefined ? {} : {state}),
    ...(allyState === undefined ? {} : {allyState}),
    ...(fielded > 1 ? {paired: true} : {}),
    ...(bench.length > 0 ? {bench} : {}),
  };
}

function oracleField(field: BattleVitals['field']): OracleField | undefined {
  const spec: {weather?: OracleCondition; terrain?: OracleCondition; pseudoWeather?: readonly OracleCondition[]} = {};
  if (field.pseudoWeather.length > 0) spec.pseudoWeather = oracleConditions(field.pseudoWeather);
  if (field.weather !== null) spec.weather = oracleCondition(field.weather);
  if (field.terrain !== null) spec.terrain = oracleCondition(field.terrain);
  return Object.keys(spec).length > 0 ? spec : undefined;
}

const AT_A_FOE: readonly string[] = ['normal', 'any', 'adjacentFoe'];

const AT_AN_ALLY: readonly string[] = ['adjacentAlly'];

const AT_ITSELF: readonly string[] = ['adjacentAllyOrSelf'];

function location(side: 0 | 1, place: Participant): number {
  return place.side === side ? -(place.position + 1) : place.position + 1;
}

function defaultLocation(target: string, position: number): number | null {
  if (AT_A_FOE.includes(target)) return 1;
  if (AT_AN_ALLY.includes(target)) return -(2 - position);
  return AT_ITSELF.includes(target) ? -(position + 1) : null;
}

function choiceAt(battle: Battle, side: 0 | 1, position: number, action: Action): string {
  if (hasCondition(vitalsAt(battle, {side, position}).volatiles, COMMANDING)) return 'pass';
  if (action.kind === 'switch') return `switch ${simIndex(battle, side, action.to) + 1}`;
  const evolving = action.mega ? ' mega' : '';
  if (battle.build.gameType !== 'doubles') return `move ${action.slot + 1}${evolving}`;
  const move = battle.build.sides[side].team[position]!.moves[action.slot]!.move;
  const declared = action.declaredTarget === null ? defaultLocation(move.target, position) : location(side, action.declaredTarget);
  const aimed = declared === null ? '' : ` ${declared}`;
  return `move ${action.slot + 1}${aimed}${evolving}`;
}

function choice(battle: Battle, side: 0 | 1): string {
  const actions = battle.commitment[side];
  if (actions.length === 0) unsupported(`side ${side} with no action`);
  return actions.map((action, position) => choiceAt(battle, side, position, action)).join(', ');
}

function replacementsOf(battle: Battle, side: 0 | 1): readonly (string | null)[] {
  const vitals = battle.vitals.sides[side];
  const team = battle.build.sides[side].team;
  const able = vitals.pokemon.flatMap((member, index) => (!vitals.active.includes(index) && member.hp > 0 ? [index] : []));
  return battle.commitment[side].map((action, position) => {
    const left = action.kind === 'switch' ? [...able.filter(index => index !== action.to), vitals.active[position]!] : able;
    const declared = action.kind === 'move' ? action.replacement : undefined;
    const index = declared ?? (left.length === 1 ? left[0] : undefined);
    return index === undefined ? null : team[index]!.species.name;
  });
}

type Replacements = NonNullable<OracleScenario['replacements']>;

function replacements(battle: Battle): {readonly replacements: Replacements} | Record<string, never> {
  const declared: Replacements = [replacementsOf(battle, 0), replacementsOf(battle, 1)];
  return declared.some(side => side.some(name => name !== null)) ? {replacements: declared} : {};
}

export function oracleScenario(battle: Battle, mod?: string): OracleScenario {
  const field = oracleField(battle.vitals.field);
  const scenario = {
    p1: oracleSide(battle, 0),
    p2: oracleSide(battle, 1),
    choices: [choice(battle, 0), choice(battle, 1)] as [string, string],
    ...replacements(battle),
    ...(mod === undefined ? {} : {mod}),
    ...(battle.build.gameType === 'doubles' ? {gameType: 'doubles' as const} : {}),
    ...(battle.vitals.turn === 1 ? {} : {turn: battle.vitals.turn}),
  };
  return field === undefined ? scenario : {...scenario, field};
}

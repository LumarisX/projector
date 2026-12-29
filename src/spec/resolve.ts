import type {GenderName, Generation, ID, SideID, Specie, StatsTable} from '@pkmn/data';
import {toID} from '@pkmn/data';
import {ENDING, maxPPFor, openingStates, statsFor} from '../mechanics';
import type {Knobs, Tables} from '../mechanics';
import {inferredLayers, mechanicsOf} from './mechanics';
import {known, refuse} from '../refuse';
import {battleFormesOf, settledSpec, speciesNamed} from './formes';
import {entered} from '../turn/forme';
import type {
  AbilityState,
  Action,
  Battle,
  BattleBuild,
  BattleVitals,
  Chewing,
  Commitment,
  ConditionSet,
  ConditionState,
  GameType,
  MoveBuild,
  Participant,
  PokemonBuild,
  PokemonVitals,
  SideBuild,
  SideIndex,
  SideVitals,
} from '../state';
import {
  NO_ABILITY_STATE,
  NO_BOOSTS,
  NO_CONDITIONS,
  SIDE_IDS,
  buildAt,
  condition,
  conditionSet,
  fresh,
  moveAction,
  places,
  slotAt,
  switchAction,
} from '../state';
import type {ActionSpec, BattleSpec, ConditionSpec, FieldSpec, PokemonSpec, SideActionSpec, SideSpec, SwitchSpec} from './types';

const NATURE = 'Serious';
const EV = 0;
const IV = 31;
const HAPPINESS = 255;
const GENDER: GenderName = 'M';
const TURN = 1;

const GAME_TYPE: GameType = 'singles';

type Ruled = {
  readonly gen: Generation;
  readonly knobs: Knobs;
  readonly tables: Tables;
};

function conditionState({gen, knobs}: Ruled, spec: ConditionSpec, what: string): ConditionState {
  const name = typeof spec === 'string' ? spec : spec.id;
  known(gen.conditions.get(name), `${what} "${name}"`);
  const id = toID(name);
  const stated = typeof spec === 'string' ? {} : (spec.state ?? {});
  const opened = fresh(gen, id).state;
  if (Object.keys(stated).length > 0) return condition(id, {...opened, ...stated});
  const opening = openingStates(knobs, id);
  if (opening.length > 1) refuse(`the ${what} "${name}" starts in ${opening.length} different states, one of which the spec has to name`);
  return condition(id, {...opened, ...(opening[0] ?? {})});
}

function statusState(ruled: Ruled, spec: ConditionSpec): ConditionState {
  const name = typeof spec === 'string' ? spec : spec.id;
  const found = known(ruled.gen.conditions.get(name), `status "${name}"`);
  if (found.effectType !== 'Status') refuse(`"${name}" is a ${found.effectType}, not a status`);
  return conditionState(ruled, spec, 'status');
}

function conditions(ruled: Ruled, specs: readonly ConditionSpec[] | undefined, what: string): ConditionSet {
  if (specs === undefined) return NO_CONDITIONS;
  return conditionSet(specs.map(spec => conditionState(ruled, spec, what)));
}

type Declared = ActionSpec | SwitchSpec;

function actionSpecs(side: SideActionSpec): readonly Declared[] {
  const declared = Array.isArray(side) ? side : [side as Declared | string];
  return declared.map(entry => (typeof entry === 'string' ? {move: entry} : entry));
}

function switches(spec: Declared): spec is SwitchSpec {
  return 'switch' in spec;
}

function teamSpecs(side: SideSpec): readonly PokemonSpec[] {
  return Array.isArray(side.team) ? side.team : [side.team as PokemonSpec];
}

function movesFor(spec: PokemonSpec, named: readonly string[]): readonly string[] {
  if (spec.moves !== undefined) return spec.moves;
  const unique: string[] = [];
  for (const name of named) if (!unique.some(seen => toID(seen) === toID(name))) unique.push(name);
  return unique;
}

function reaches(spec: PokemonSpec, species: Specie, forme: Specie): boolean {
  const stated = Object.keys(spec.stats ?? {}) as (keyof StatsTable)[];
  return stated.every(stat => species.baseStats[stat] === forme.baseStats[stat]);
}

function pokemonBuild({gen, knobs}: Ruled, spec: PokemonSpec, named: readonly string[]): PokemonBuild {
  const species = known(speciesNamed(gen, spec.species), `species "${spec.species}"`);
  const level = spec.level ?? knobs.level;
  const nature = known(gen.natures.get(spec.nature ?? NATURE), `nature "${spec.nature ?? NATURE}"`);
  const evs = gen.stats.fill({...spec.evs}, EV);
  const ivs = gen.stats.fill({...spec.ivs}, IV);
  const abilityName = spec.ability ?? species.abilities[0];
  const teraName = spec.teraType ?? species.types[0];
  const moves: readonly MoveBuild[] = movesFor(spec, named).map(name => {
    const move = known(gen.moves.get(name), `move "${name}"`);
    return {move, maxpp: maxPPFor(knobs, move)};
  });
  const build: PokemonBuild = {
    species,
    level,
    nature,
    evs,
    ivs,
    gender: spec.gender ?? species.gender ?? GENDER,
    happiness: spec.happiness ?? HAPPINESS,
    baseAbility: known(gen.abilities.get(abilityName), `ability "${abilityName}"`),
    teraType: known(gen.types.get(teraName), `type "${teraName}"`).name,
    stats: {...statsFor(knobs, gen, species, level, nature, evs, ivs), ...spec.stats},
    moves,
    mega: null,
    formes: {},
  };
  const formes: {[id: string]: PokemonBuild} = {};
  for (const other of battleFormesOf(gen, species)) {
    if (!reaches(spec, species, other)) continue;
    formes[other.id] = {...build, species: other, stats: {...statsFor(knobs, gen, other, level, nature, evs, ivs), ...spec.stats}};
  }
  const withFormes = {...build, formes};
  const forme = megaFormeOf(gen, spec, species);
  if (forme === null || !reaches(spec, species, forme)) return withFormes;
  const megaAbility = forme.abilities[0];
  return {
    ...withFormes,
    mega: {
      ...build,
      species: forme,
      baseAbility: known(gen.abilities.get(megaAbility), `ability "${megaAbility}"`),
      stats: {...statsFor(knobs, gen, forme, level, nature, evs, ivs), ...spec.stats},
    },
  };
}

type MegaStone = {readonly megaStone?: string | {readonly [species: string]: string}; readonly megaEvolves?: string};

function megaFormeOf(gen: Generation, spec: PokemonSpec, species: Specie): Specie | null {
  if (spec.item === undefined) return null;
  const item = gen.items.get(spec.item) as unknown as MegaStone | undefined;
  const stone = item?.megaStone;
  if (stone === undefined) return null;
  const forme = typeof stone === 'string' ? (item?.megaEvolves === species.name ? stone : undefined) : stone[species.name];
  return forme === undefined ? null : known(gen.species.get(forme), `species "${forme}"`);
}

function activeTurnsOf(spec: PokemonSpec, build: PokemonBuild, active: boolean, turn: number): number {
  if (!active) {
    if (spec.activeTurns !== undefined) refuse(`${build.species.name} is on the bench, so it has no turns active`);
    return 0;
  }
  const turns = spec.activeTurns ?? turn;
  if (!Number.isInteger(turns) || turns < 1 || turns > turn) {
    refuse(`${build.species.name} cannot have been active for ${turns} turns on turn ${turn}`);
  }
  return turns;
}

const MOST_CHEWED = 2;

function chewingOf(gen: Generation, spec: PokemonSpec, build: PokemonBuild): Chewing | null {
  if (spec.chewing === undefined) return null;
  const berry = known(gen.items.get(spec.chewing.berry), `item "${spec.chewing.berry}"`);
  if (berry.isBerry !== true) refuse(`${build.species.name} cannot be chewing "${berry.name}", which is not a berry`);
  const counter = spec.chewing.counter;
  if (!Number.isInteger(counter) || counter < 1 || counter > MOST_CHEWED) refuse(`${build.species.name} cannot be ${counter} turns from chewing again`);
  return {berry, counter};
}

function lastMoveOf(spec: PokemonSpec, build: PokemonBuild, activeTurns: number): ID | null {
  if (spec.lastMove === undefined) return null;
  if (activeTurns === 0) refuse(`${build.species.name} is on the bench, which clears the last move it used`);
  const id = toID(spec.lastMove);
  if (!build.moves.some(slot => slot.move.id === id)) refuse(`${build.species.name} cannot have last used "${spec.lastMove}", which it does not know`);
  return id;
}

function abilityStateOf(ruled: Ruled, spec: PokemonSpec, build: PokemonBuild, activeTurns: number): AbilityState {
  const tracked = ruled.tables.abilities[build.baseAbility.id]?.tracks;
  const given = spec.abilityState ?? {};
  if (tracked === undefined || activeTurns === 0) {
    if (Object.keys(given).length > 0) refuse(`${build.species.name} keeps no ability state here to set`);
    return NO_ABILITY_STATE;
  }
  const state: {[key: string]: string | number | boolean} = {};
  for (const [key, value] of Object.entries(tracked)) if (value !== null) state[key] = value;
  for (const [key, value] of Object.entries(given)) {
    if (!(key in tracked)) refuse(`${build.species.name}'s ability keeps no "${key}"`);
    state[key] = value;
  }
  return state;
}

const NEUTRALIZING_GAS = 'neutralizinggas';

const GASTRO_ACID = 'gastroacid';

function gasEnded(vitals: PokemonVitals): PokemonVitals {
  if (vitals.ability.id !== NEUTRALIZING_GAS || !vitals.volatiles.some(held => held.id === GASTRO_ACID)) return vitals;
  return {...vitals, abilityState: {...vitals.abilityState, [ENDING]: true}};
}

function spentOf(ruled: Ruled, spec: PokemonSpec, build: PokemonBuild, activeTurns: number): readonly ID[] {
  if (spec.spent === undefined) return activeTurns > 0 && ruled.tables.abilities[build.baseAbility.id]?.oncePerBattle === true ? [build.baseAbility.id] : [];
  const spent = spec.spent.map(name => {
    const ability = known(ruled.gen.abilities.get(name), `ability "${name}"`);
    if (ruled.tables.abilities[ability.id]?.oncePerBattle !== true) refuse(`${build.species.name} cannot have spent "${ability.name}", which acts more than once a battle`);
    return ability.id;
  });
  return [...new Set(spent)].sort();
}

function pokemonVitals(ruled: Ruled, spec: PokemonSpec, build: PokemonBuild, activeTurns: number): PokemonVitals {
  const gen = ruled.gen;
  if (spec.terastallized === true && !ruled.knobs.terastallizes) refuse(`${build.species.name} cannot terastallize under these rules`);
  const terastallized = spec.terastallized === true ? build.teraType : null;
  const pp = spec.pp ?? build.moves.map(slot => slot.maxpp);
  if (pp.length !== build.moves.length) refuse(`${build.species.name} has ${build.moves.length} moves but ${pp.length} pp entries`);
  const hp = spec.hp ?? build.stats.hp;
  if (hp < 0 || hp > build.stats.hp) refuse(`${build.species.name} has ${build.stats.hp} max hp and cannot be at ${hp}`);
  return {
    hp,
    status: spec.status === undefined ? null : statusState(ruled, spec.status),
    boosts: {...NO_BOOSTS, ...spec.boosts},
    ability: build.baseAbility,
    item: spec.item === undefined ? null : known(gen.items.get(spec.item), `item "${spec.item}"`),
    lastItem: spec.lastItem === undefined ? null : known(gen.items.get(spec.lastItem), `item "${spec.lastItem}"`),
    types: terastallized === null || terastallized === 'Stellar' ? build.species.types : [terastallized],
    terastallized,
    megaEvolved: false,
    activeTurns,
    hurtThisTurn: false,
    usedItemThisTurn: false,
    chewing: chewingOf(gen, spec, build),
    lastMove: lastMoveOf(spec, build, activeTurns),
    forme: null,
    busted: false,
    spent: spentOf(ruled, spec, build, activeTurns),
    abilityState: abilityStateOf(ruled, spec, build, activeTurns),
    volatiles: conditions(ruled, spec.volatiles, 'volatile'),
    pp,
  };
}

function activeIndices(side: SideSpec, team: readonly PokemonSpec[]): readonly number[] {
  const active = side.active ?? [0];
  for (const index of active) {
    if (team[index] === undefined) refuse(`a side of ${team.length} has nothing at team index ${index}`);
  }
  return active;
}

function movesNamedAt(side: SideSpec, active: readonly number[], index: number): readonly string[] {
  const declared = actionSpecs(side.action);
  const named: string[] = [];
  for (let position = 0; position < active.length; position++) {
    if (active[position] !== index) continue;
    const action = declared[position];
    if (action === undefined) refuse(`a side with ${active.length} active declared ${declared.length} actions`);
    if (!switches(action)) named.push(action.move);
  }
  return named;
}

function target(spec: ActionSpec): Participant | null {
  if (spec.target === undefined) return null;
  return {side: spec.target.side, position: spec.target.position ?? 0};
}

export function slotOf(build: PokemonBuild, name: string): number {
  const wanted = toID(name);
  const named = build.moves.findIndex(entry => toID(entry.move.name) === wanted);
  const slot = named >= 0 ? named : build.moves.findIndex(entry => entry.move.id === wanted);
  if (slot < 0) refuse(`${build.species.name} has no move "${name}" to use`);
  return slot;
}

function switchedTo(side: SideIndex, builds: readonly PokemonBuild[], vitals: SideVitals, index: number): Action {
  const build = builds[index];
  const member = vitals.pokemon[index];
  if (build === undefined || member === undefined) refuse(`side ${SIDE_IDS[side]} has nothing at team index ${index} to switch in`);
  if (vitals.active.includes(index)) refuse(`${build.species.name} is already active, so side ${SIDE_IDS[side]} cannot switch it in`);
  if (member.hp <= 0) refuse(`${build.species.name} has fainted, so side ${SIDE_IDS[side]} cannot switch it in`);
  return switchAction(index);
}

export function sideActions(spec: SideActionSpec, side: SideIndex, builds: readonly PokemonBuild[], vitals: SideVitals): readonly Action[] {
  const declared = actionSpecs(spec);
  if (declared.length !== vitals.active.length) refuse(`side ${SIDE_IDS[side]} has ${vitals.active.length} active and ${declared.length} actions`);
  const evolved = vitals.pokemon.some(member => member.megaEvolved);
  const incoming = declared.filter(switches).map(action => action.switch);
  if (new Set(incoming).size !== incoming.length) refuse(`side ${SIDE_IDS[side]} sends the same Pokemon in twice`);
  return declared.map((action, position) => {
    const index = vitals.active[position];
    const build = index === undefined ? undefined : builds[index];
    if (build === undefined) refuse(`side ${SIDE_IDS[side]} has no active in position ${position}`);
    if (switches(action)) return switchedTo(side, builds, vitals, action.switch);
    const mega = action.mega === true;
    if (mega && build.mega === null) refuse(`${build.species.name} holds no mega stone it can evolve with`);
    if (mega && evolved) refuse(`side ${SIDE_IDS[side]} has already mega evolved, which a side does once a battle`);
    const replacement = action.replacement === undefined ? undefined : replacedBy(side, builds, vitals, action.replacement);
    return moveAction(slotOf(build, action.move), target(action), mega, replacement);
  });
}

function replacedBy(side: SideIndex, builds: readonly PokemonBuild[], vitals: SideVitals, index: number): number {
  const build = builds[index];
  const member = vitals.pokemon[index];
  if (build === undefined || member === undefined) refuse(`side ${SIDE_IDS[side]} has nothing at team index ${index} to bring in as a replacement`);
  if (vitals.active.includes(index)) refuse(`${build.species.name} is already active, so it cannot be named as a replacement`);
  if (member.hp <= 0) refuse(`${build.species.name} has fainted, so it cannot be named as a replacement`);
  return index;
}

export function targetsFilled(vitals: BattleVitals, commitment: Commitment): void {
  for (const actions of commitment) {
    for (const action of actions) {
      if (action.kind !== 'move') continue;
      const place = action.declaredTarget;
      if (place === null) continue;
      if (vitals.sides[place.side].active[place.position] === undefined) {
        refuse(`an action targets side ${SIDE_IDS[place.side]} position ${place.position}, which is empty`);
      }
    }
  }
}

type ResolvedSide = {
  readonly build: SideBuild;
  readonly vitals: SideVitals;
  readonly actions: readonly Action[];
  readonly named: readonly (Specie | null)[];
};

function standsAsNamed(battle: Battle, named: readonly (readonly (Specie | null)[])[]): Battle {
  for (const place of places(battle)) {
    const slot = slotAt(battle, place);
    const forme = named[slot.side]?.[slot.index] ?? null;
    if (forme === null) continue;
    const {species} = buildAt(battle, place);
    if (species.id !== forme.id) {
      refuse(`${forme.name} is a forme its ability works out from its health or the weather, which here make it ${species.name}`);
    }
  }
  return battle;
}

function resolveSide(ruled: Ruled, spec: SideSpec, side: SideIndex, turn: number): ResolvedSide {
  const settled = teamSpecs(spec).map(member => settledSpec(ruled.gen, member, ruled.tables));
  const team = settled.map(({spec: member}) => member);
  if (team.length === 0) refuse(`side ${SIDE_IDS[side]} has no team`);
  const active = activeIndices(spec, team);
  const builds = team.map((member, index) => pokemonBuild(ruled, member, movesNamedAt(spec, active, index)));
  const vitals = team.map((member, index) => {
    const build = builds[index];
    if (build === undefined) refuse(`side ${SIDE_IDS[side]} lost its build at index ${index}`);
    return gasEnded(pokemonVitals(ruled, member, build, activeTurnsOf(member, build, active.includes(index), turn)));
  });
  const sideVitals: SideVitals = {active, pokemon: vitals, conditions: conditions(ruled, spec.conditions, 'side condition')};
  return {
    build: {id: SIDE_IDS[side] as SideID, team: builds},
    vitals: sideVitals,
    actions: sideActions(spec.action, side, builds, sideVitals),
    named: settled.map(({named}) => named),
  };
}

function resolveField(ruled: Ruled, spec: FieldSpec | undefined): BattleVitals['field'] {
  return {
    weather: spec?.weather === undefined ? null : conditionState(ruled, spec.weather, 'weather'),
    terrain: spec?.terrain === undefined ? null : conditionState(ruled, spec.terrain, 'terrain'),
    pseudoWeather: conditions(ruled, spec?.pseudoWeather, 'field condition'),
  };
}

export function resolve(spec: BattleSpec): Battle {
  const gen = spec.gen;
  const mechanics = mechanicsOf(spec.mechanics ?? inferredLayers(gen));
  const statSystem = spec.statSystem ?? mechanics.knobs.statSystem;
  const ruled: Ruled = {gen, knobs: {...mechanics.knobs, statSystem}, tables: mechanics.tables};
  const turn = spec.turn ?? TURN;
  const p1 = resolveSide(ruled, spec.p1, 0, turn);
  const p2 = resolveSide(ruled, spec.p2, 1, turn);
  const build: BattleBuild = {gen, mechanics: {...mechanics, knobs: ruled.knobs}, gameType: spec.gameType ?? GAME_TYPE, sides: [p1.build, p2.build]};
  const vitals: BattleVitals = {
    turn,
    field: resolveField(ruled, spec.field),
    sides: [p1.vitals, p2.vitals],
  };
  const commitment: Commitment = [p1.actions, p2.actions];
  targetsFilled(vitals, commitment);
  return standsAsNamed(entered({build, vitals, commitment}), [p1.named, p2.named]);
}

import type {GenderName, Generation, SideID, Specie} from '@pkmn/data';
import {toID} from '@pkmn/data';
import {CHAMPIONS_LEVEL, maxPPFor, openingStates, playsChampions, statsFor} from '../mechanics';
import {known, refuse} from '../refuse';
import type {
  Action,
  Battle,
  BattleBuild,
  BattleVitals,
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
import {NO_BOOSTS, NO_CONDITIONS, SIDE_IDS, condition, conditionSet, fresh, moveAction} from '../state';
import type {ActionSpec, BattleSpec, ConditionSpec, FieldSpec, PokemonSpec, SideActionSpec, SideSpec} from './types';

const LEVEL = 100;
const NATURE = 'Serious';
const EV = 0;
const IV = 31;
const HAPPINESS = 255;
const GENDER: GenderName = 'M';
const TURN = 1;

const GAME_TYPE: GameType = 'singles';

function conditionState(gen: Generation, spec: ConditionSpec, what: string): ConditionState {
  const name = typeof spec === 'string' ? spec : spec.id;
  known(gen.conditions.get(name), `${what} "${name}"`);
  const id = toID(name);
  const stated = typeof spec === 'string' ? {} : (spec.state ?? {});
  const opened = fresh(gen, id).state;
  if (Object.keys(stated).length > 0) return condition(id, {...opened, ...stated});
  const opening = openingStates(gen, id);
  if (opening.length > 1) refuse(`the ${what} "${name}" starts in ${opening.length} different states, one of which the spec has to name`);
  return condition(id, {...opened, ...(opening[0] ?? {})});
}

function statusState(gen: Generation, spec: ConditionSpec): ConditionState {
  const name = typeof spec === 'string' ? spec : spec.id;
  const found = known(gen.conditions.get(name), `status "${name}"`);
  if (found.effectType !== 'Status') refuse(`"${name}" is a ${found.effectType}, not a status`);
  return conditionState(gen, spec, 'status');
}

function conditions(gen: Generation, specs: readonly ConditionSpec[] | undefined, what: string): ConditionSet {
  if (specs === undefined) return NO_CONDITIONS;
  return conditionSet(specs.map(spec => conditionState(gen, spec, what)));
}

function actionSpecs(side: SideActionSpec): readonly ActionSpec[] {
  const declared = Array.isArray(side) ? side : [side as ActionSpec | string];
  return declared.map(entry => (typeof entry === 'string' ? {move: entry} : entry));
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

function pokemonBuild(gen: Generation, spec: PokemonSpec, named: readonly string[]): PokemonBuild {
  const species = known(gen.species.get(spec.species), `species "${spec.species}"`);
  const level = spec.level ?? (playsChampions(gen) ? CHAMPIONS_LEVEL : LEVEL);
  const nature = known(gen.natures.get(spec.nature ?? NATURE), `nature "${spec.nature ?? NATURE}"`);
  const evs = gen.stats.fill({...spec.evs}, EV);
  const ivs = gen.stats.fill({...spec.ivs}, IV);
  const abilityName = spec.ability ?? species.abilities[0];
  const teraName = spec.teraType ?? species.types[0];
  const moves: readonly MoveBuild[] = movesFor(spec, named).map(name => {
    const move = known(gen.moves.get(name), `move "${name}"`);
    return {move, maxpp: maxPPFor(gen, move)};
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
    stats: statsFor(gen, species, level, nature, evs, ivs),
    moves,
    mega: null,
  };
  const forme = megaFormeOf(gen, spec, species);
  if (forme === null) return build;
  const megaAbility = forme.abilities[0];
  return {
    ...build,
    mega: {
      ...build,
      species: forme,
      baseAbility: known(gen.abilities.get(megaAbility), `ability "${megaAbility}"`),
      stats: statsFor(gen, forme, level, nature, evs, ivs),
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

function pokemonVitals(gen: Generation, spec: PokemonSpec, build: PokemonBuild, activeTurns: number): PokemonVitals {
  if (spec.terastallized === true && playsChampions(gen)) refuse(`${build.species.name} cannot terastallize under Champions rules`);
  const terastallized = spec.terastallized === true ? build.teraType : null;
  const pp = spec.pp ?? build.moves.map(slot => slot.maxpp);
  if (pp.length !== build.moves.length) refuse(`${build.species.name} has ${build.moves.length} moves but ${pp.length} pp entries`);
  const hp = spec.hp ?? build.stats.hp;
  if (hp < 0 || hp > build.stats.hp) refuse(`${build.species.name} has ${build.stats.hp} max hp and cannot be at ${hp}`);
  return {
    hp,
    status: spec.status === undefined ? null : statusState(gen, spec.status),
    boosts: {...NO_BOOSTS, ...spec.boosts},
    ability: build.baseAbility,
    item: spec.item === undefined ? null : known(gen.items.get(spec.item), `item "${spec.item}"`),
    lastItem: spec.lastItem === undefined ? null : known(gen.items.get(spec.lastItem), `item "${spec.lastItem}"`),
    types: terastallized === null ? build.species.types : [terastallized],
    terastallized,
    megaEvolved: false,
    activeTurns,
    hurtThisTurn: false,
    volatiles: conditions(gen, spec.volatiles, 'volatile'),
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
    named.push(action.move);
  }
  return named;
}

function target(spec: ActionSpec): Participant | null {
  if (spec.target === undefined) return null;
  return {side: spec.target.side, position: spec.target.position ?? 0};
}

export function slotOf(build: PokemonBuild, name: string): number {
  const wanted = toID(name);
  const slot = build.moves.findIndex(entry => entry.move.id === wanted);
  if (slot < 0) refuse(`${build.species.name} has no move "${name}" to use`);
  return slot;
}

export function sideActions(spec: SideActionSpec, side: SideIndex, builds: readonly PokemonBuild[], vitals: SideVitals): readonly Action[] {
  const declared = actionSpecs(spec);
  if (declared.length !== vitals.active.length) refuse(`side ${SIDE_IDS[side]} has ${vitals.active.length} active and ${declared.length} actions`);
  const evolved = vitals.pokemon.some(member => member.megaEvolved);
  return declared.map((action, position) => {
    const index = vitals.active[position];
    const build = index === undefined ? undefined : builds[index];
    if (build === undefined) refuse(`side ${SIDE_IDS[side]} has no active in position ${position}`);
    const mega = action.mega === true;
    if (mega && build.mega === null) refuse(`${build.species.name} holds no mega stone it can evolve with`);
    if (mega && evolved) refuse(`side ${SIDE_IDS[side]} has already mega evolved, which a side does once a battle`);
    return moveAction(slotOf(build, action.move), target(action), mega);
  });
}

export function targetsFilled(vitals: BattleVitals, commitment: Commitment): void {
  for (const actions of commitment) {
    for (const action of actions) {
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
};

function resolveSide(gen: Generation, spec: SideSpec, side: SideIndex, turn: number): ResolvedSide {
  const team = teamSpecs(spec);
  if (team.length === 0) refuse(`side ${SIDE_IDS[side]} has no team`);
  const active = activeIndices(spec, team);
  const builds = team.map((member, index) => pokemonBuild(gen, member, movesNamedAt(spec, active, index)));
  const vitals = team.map((member, index) => {
    const build = builds[index];
    if (build === undefined) refuse(`side ${SIDE_IDS[side]} lost its build at index ${index}`);
    return pokemonVitals(gen, member, build, activeTurnsOf(member, build, active.includes(index), turn));
  });
  const sideVitals: SideVitals = {active, pokemon: vitals, conditions: conditions(gen, spec.conditions, 'side condition')};
  return {
    build: {id: SIDE_IDS[side] as SideID, team: builds},
    vitals: sideVitals,
    actions: sideActions(spec.action, side, builds, sideVitals),
  };
}

function resolveField(gen: Generation, spec: FieldSpec | undefined): BattleVitals['field'] {
  return {
    weather: spec?.weather === undefined ? null : conditionState(gen, spec.weather, 'weather'),
    terrain: spec?.terrain === undefined ? null : conditionState(gen, spec.terrain, 'terrain'),
    pseudoWeather: conditions(gen, spec?.pseudoWeather, 'field condition'),
  };
}

export function resolve(spec: BattleSpec): Battle {
  const gen = spec.gen;
  const turn = spec.turn ?? TURN;
  const p1 = resolveSide(gen, spec.p1, 0, turn);
  const p2 = resolveSide(gen, spec.p2, 1, turn);
  const build: BattleBuild = {gen, gameType: spec.gameType ?? GAME_TYPE, sides: [p1.build, p2.build]};
  const vitals: BattleVitals = {
    turn,
    field: resolveField(gen, spec.field),
    sides: [p1.vitals, p2.vitals],
  };
  const commitment: Commitment = [p1.actions, p2.actions];
  targetsFilled(vitals, commitment);
  return {build, vitals, commitment};
}

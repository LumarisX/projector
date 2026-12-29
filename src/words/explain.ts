import type {Ability, ID} from '@pkmn/data';
import {equals, support, type Distribution, type Rational} from '../probability';
import {Refused} from '../refuse';
import {buildAt, fainted, maxhp, places, samePlace, vitalsAt, withVitalsAt, type Battle, type Participant, type PokemonVitals} from '../state';
import {knockout, strikeDamage, strikeTarget, type Knockout, type KnockoutOptions} from '../strike';
import {RETURNING} from '../strike/moves';
import {declaredMove} from '../turn/variant';

export type ExplainOptions = KnockoutOptions & {readonly factors?: boolean};

export type Factor =
  | {readonly kind: 'item' | 'ability' | 'status' | 'tera' | 'effect'; readonly holder: Participant; readonly name: string}
  | {readonly kind: 'boost'; readonly holder: Participant; readonly name: string; readonly stages: number}
  | {readonly kind: 'field'; readonly holder: null; readonly name: string};

export type StrikeExplained = {
  readonly attacker: string;
  readonly defender: string;
  readonly place: Participant;
  readonly target: Participant;
  readonly move: string;
  readonly answers: string | null;
  readonly least: number;
  readonly most: number;
  readonly hp: number;
  readonly maxhp: number;
  readonly knockout: Knockout | null;
  readonly within: number;
  readonly crits: boolean;
  readonly factors: readonly Factor[];
  readonly names: ReadonlyMap<string, string>;
};

const WITHIN = 4;

const STATUSES: {readonly [id: string]: string} = {
  brn: 'burned',
  frz: 'frozen',
  par: 'paralyzed',
  psn: 'poisoned',
  slp: 'sleeping',
  tox: 'badly poisoned',
};

const STATS: {readonly [id: string]: string} = {
  atk: 'Atk',
  def: 'Def',
  spa: 'SpA',
  spd: 'SpD',
  spe: 'Spe',
  accuracy: 'accuracy',
  evasion: 'evasion',
};

const FIELDS: {readonly [id: string]: string} = {
  deltastream: 'Strong Winds',
  desolateland: 'Harsh Sun',
  electricterrain: 'Electric Terrain',
  grassyterrain: 'Grassy Terrain',
  hail: 'Hail',
  mistyterrain: 'Misty Terrain',
  primordialsea: 'Heavy Rain',
  psychicterrain: 'Psychic Terrain',
  raindance: 'Rain',
  sandstorm: 'Sand',
  snow: 'Snow',
  snowscape: 'Snow',
  sunnyday: 'Sun',
};

type Answer = {readonly damage: Distribution<number>; readonly knockout: Knockout | null};

type Without = {readonly factor: Factor; readonly battle: Battle};

export function placeKey({side, position}: Participant): string {
  return `${side}:${position}`;
}

function answer(battle: Battle, place: Participant, options: KnockoutOptions): Answer {
  return {damage: strikeDamage(battle, place, options), knockout: knockout(battle, place, options)};
}

function chanceOf(damage: Distribution<number>): ReadonlyMap<number, Rational> {
  return new Map(support(damage).map(({value, probability}) => [value, probability]));
}

function alike(a: Answer, b: Answer): boolean {
  if (a.knockout?.uses !== b.knockout?.uses) return false;
  if (a.knockout !== null && b.knockout !== null && !equals(a.knockout.chance, b.knockout.chance)) return false;
  const [mine, theirs] = [chanceOf(a.damage), chanceOf(b.damage)];
  return mine.size === theirs.size && [...mine].every(([value, chance]) => theirs.has(value) && equals(chance, theirs.get(value)!));
}

function titled(battle: Battle, id: ID): string {
  const {gen} = battle.build;
  return FIELDS[id] ?? gen.moves.get(id)?.name ?? gen.abilities.get(id)?.name ?? gen.items.get(id)?.name ?? id;
}

function bare(ability: Ability): Ability {
  return {...ability, id: 'noability' as ID, name: 'No Ability'} as Ability;
}

function* heldBy(battle: Battle, holder: Participant): Generator<Without> {
  const vitals = vitalsAt(battle, holder);
  const {item, ability, status, terastallized, volatiles, boosts} = vitals;
  const changed = (change: Partial<PokemonVitals>): Battle => withVitalsAt(battle, holder, {...vitals, ...change});
  for (const [stat, stages] of Object.entries(boosts))
    if (stages !== 0) yield {factor: {kind: 'boost', holder, name: STATS[stat] ?? stat, stages}, battle: changed({boosts: {...boosts, [stat]: 0}})};
  if (item !== null) yield {factor: {kind: 'item', holder, name: item.name}, battle: changed({item: null})};
  yield {factor: {kind: 'ability', holder, name: ability.name}, battle: changed({ability: bare(ability)})};
  if (terastallized !== null)
    yield {
      factor: {kind: 'tera', holder, name: `Tera ${terastallized}`},
      battle: changed({terastallized: null, types: buildAt(battle, holder).species.types}),
    };
  if (status !== null) yield {factor: {kind: 'status', holder, name: STATUSES[status.id] ?? status.id}, battle: changed({status: null})};
  for (const held of volatiles)
    yield {factor: {kind: 'effect', holder, name: titled(battle, held.id)}, battle: changed({volatiles: volatiles.filter(other => other !== held)})};
}

function* around(battle: Battle): Generator<Without> {
  const {vitals} = battle;
  const {field, sides} = vitals;
  const fielded = (change: Partial<typeof field>): Battle => ({...battle, vitals: {...vitals, field: {...field, ...change}}});
  const named = (id: ID): Factor => ({kind: 'field', holder: null, name: titled(battle, id)});
  if (field.weather !== null) yield {factor: named(field.weather.id), battle: fielded({weather: null})};
  if (field.terrain !== null) yield {factor: named(field.terrain.id), battle: fielded({terrain: null})};
  for (const held of field.pseudoWeather)
    yield {factor: named(held.id), battle: fielded({pseudoWeather: field.pseudoWeather.filter(other => other !== held)})};
  for (const [index, side] of sides.entries())
    for (const held of side.conditions) {
      const cleared = {...side, conditions: side.conditions.filter(other => other !== held)};
      yield {
        factor: named(held.id),
        battle: {...battle, vitals: {...vitals, sides: index === 0 ? [cleared, sides[1]] : [sides[0], cleared]}},
      };
    }
}

function matters(found: Answer, battle: Battle, place: Participant, options: KnockoutOptions): boolean {
  try {
    return !alike(found, answer(battle, place, options));
  } catch (error) {
    if (error instanceof Refused) return false;
    throw error;
  }
}

function factorsOf(found: Answer, battle: Battle, place: Participant, target: Participant, options: KnockoutOptions): readonly Factor[] {
  const others = places(battle).filter(other => !samePlace(other, place) && !samePlace(other, target) && !fainted(vitalsAt(battle, other)));
  const suspects = [...[place, target, ...others].flatMap(holder => [...heldBy(battle, holder)]), ...around(battle)];
  return suspects.filter(without => matters(found, without.battle, place, options)).map(({factor}) => factor);
}

function namesIn(battle: Battle): ReadonlyMap<string, string> {
  return new Map(places(battle).map(at => [placeKey(at), buildAt(battle, at).species.name]));
}

export function explainStrike(battle: Battle, place: Participant, {factors = true, ...options}: ExplainOptions = {}): StrikeExplained {
  const target = strikeTarget(battle, place);
  const found = answer(battle, place, options);
  const dealt = support(found.damage).map(({value}) => value);
  const move = declaredMove(battle, place);
  const names = namesIn(battle);
  return {
    attacker: names.get(placeKey(place))!,
    defender: names.get(placeKey(target))!,
    place,
    target,
    move: move.name,
    answers: RETURNING[move.id] === undefined ? null : declaredMove(battle, target).name,
    least: Math.min(...dealt),
    most: Math.max(...dealt),
    hp: vitalsAt(battle, target).hp,
    maxhp: maxhp(buildAt(battle, target)),
    knockout: found.knockout,
    within: options.within ?? WITHIN,
    crits: options.crits === 'rolled',
    factors: factors ? factorsOf(found, battle, place, target, options) : [],
    names,
  };
}

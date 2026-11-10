import type {ID} from '@pkmn/data';
import type {BattleState, ConditionSet, ConditionState, Participant, PokemonBuild, PokemonVitals} from '../state';
import {buildAt, fainted, hasCondition, opposing, places, samePlace, sideVitals, vitalsAt} from '../state';

export type Scope = {
  readonly state: BattleState;
  readonly self: Participant;
};

export function scope(state: BattleState, self: Participant): Scope {
  return {state, self};
}

export function selfBuild(view: Scope): PokemonBuild {
  return buildAt(view.state, view.self);
}

export function selfVitals(view: Scope): PokemonVitals {
  return vitalsAt(view.state, view.self);
}

export function ownConditions(view: Scope): ConditionSet {
  return sideVitals(view.state, view.self.side).conditions;
}

export function foeConditions(view: Scope): ConditionSet {
  return sideVitals(view.state, opposing(view.self.side)).conditions;
}

const WEATHER_SUPPRESSORS: readonly ID[] = ['airlock', 'cloudnine'] as ID[];

export function weatherSuppressed(state: BattleState): boolean {
  return places(state).some(place => {
    if (fainted(vitalsAt(state, place))) return false;
    const held = scope(state, place);
    return WEATHER_SUPPRESSORS.some(id => hasAbility(held, id));
  });
}

export function weather(view: Scope): ConditionState | null {
  const sky = view.state.vitals.field.weather;
  return sky === null || weatherSuppressed(view.state) ? null : sky;
}

export function terrain(view: Scope): ConditionState | null {
  return view.state.vitals.field.terrain;
}

export function pseudoWeather(view: Scope): ConditionSet {
  return view.state.vitals.field.pseudoWeather;
}

const OWN_ABILITY_KEPT = 8;

const NEUTRALIZING_GAS = 'neutralizinggas' as ID;

const GASTRO_ACID = 'gastroacid' as ID;

const ABILITY_SHIELD = 'abilityshield' as ID;

function flagged(view: Scope, flag: 'breakable' | 'cantsuppress'): boolean {
  return view.state.build.gen.abilities.get(selfVitals(view).ability.id)?.flags?.[flag] === 1;
}

export function suppressed(view: Scope): boolean {
  const active = view.state.active;
  if (active === undefined || !active.ignoresAbility) return false;
  if (samePlace(active.user, view.self) && view.state.build.gen.num >= OWN_ABILITY_KEPT) return false;
  if (holds(view, ABILITY_SHIELD)) return false;
  return flagged(view, 'breakable');
}

function stillStanding(state: BattleState, place: Participant): boolean {
  if (!fainted(vitalsAt(state, place))) return true;
  return state.active?.standing.some(held => samePlace(held, place)) ?? false;
}

type Gas = 'live' | 'spent';

function gasAt(state: BattleState, place: Participant): Gas | null {
  const vitals = vitalsAt(state, place);
  if (vitals.ability.id !== NEUTRALIZING_GAS || hasCondition(vitals.volatiles, GASTRO_ACID)) return null;
  return stillStanding(state, place) ? 'live' : 'spent';
}

function gassed(view: Scope, gas: Gas): boolean {
  return places(view.state).some(place => gasAt(view.state, place) === gas);
}

type Exposure = 'kept' | 'acid' | 'exposed';

function exposure(view: Scope): Exposure {
  const vitals = selfVitals(view);
  if (flagged(view, 'cantsuppress')) return 'kept';
  if (hasCondition(vitals.volatiles, GASTRO_ACID)) return 'acid';
  if (holds(view, ABILITY_SHIELD) || vitals.ability.id === NEUTRALIZING_GAS) return 'kept';
  return 'exposed';
}

export function abilityKept(view: Scope): boolean {
  return flagged(view, 'cantsuppress') || holds(view, ABILITY_SHIELD);
}

export function ignoringAbility(view: Scope): boolean {
  if (!hasCondition(selfVitals(view).volatiles, GASTRO_ACID) && !gassed(view, 'live')) return false;
  const exposed = exposure(view);
  return exposed === 'acid' || (exposed === 'exposed' && gassed(view, 'live'));
}

export function reawakened(view: Scope): boolean {
  return exposure(view) === 'exposed' && !gassed(view, 'live') && gassed(view, 'spent');
}

export function hasAbility(view: Scope, id: ID): boolean {
  return selfVitals(view).ability.id === id && !ignoringAbility(view);
}

const PLUS = 'plus' as ID;

const MINUS = 'minus' as ID;

export function plusOrMinus(view: Scope): boolean {
  return hasAbility(view, PLUS) || hasAbility(view, MINUS);
}

export function holds(view: Scope, id: ID): boolean {
  return selfVitals(view).item?.id === id;
}

const GRAVITY = 'gravity' as ID;

const LEVITATE = 'levitate' as ID;

const AIR_BALLOON = 'airballoon' as ID;

export function grounded(view: Scope): boolean {
  if (pseudoWeather(view).some(condition => condition.id === GRAVITY)) return true;
  const vitals = selfVitals(view);
  if (vitals.types.includes('Flying')) return false;
  if (hasAbility(view, LEVITATE) && !suppressed(view)) return false;
  return vitals.item?.id !== AIR_BALLOON;
}

export type Engagement = {
  readonly state: BattleState;
  readonly attacker: Participant;
  readonly target: Participant;
};

export function engagement(state: BattleState, attacker: Participant, target: Participant): Engagement {
  return {state, attacker, target};
}

export function attacking(view: Engagement): Scope {
  return scope(view.state, view.attacker);
}

export function defending(view: Engagement): Scope {
  return scope(view.state, view.target);
}

export function selfDirected(view: Engagement): boolean {
  return samePlace(view.attacker, view.target);
}

export function acrossSides(view: Engagement): boolean {
  return view.attacker.side !== view.target.side;
}

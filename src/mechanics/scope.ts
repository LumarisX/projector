import type {ID} from '@pkmn/data';
import type {BattleState, ConditionSet, ConditionState, Participant, PokemonBuild, PokemonVitals} from '../state';
import {buildAt, opposing, samePlace, sideVitals, vitalsAt} from '../state';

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

export function weather(view: Scope): ConditionState | null {
  return view.state.vitals.field.weather;
}

export function terrain(view: Scope): ConditionState | null {
  return view.state.vitals.field.terrain;
}

export function pseudoWeather(view: Scope): ConditionSet {
  return view.state.vitals.field.pseudoWeather;
}

export function hasAbility(view: Scope, id: ID): boolean {
  return selfVitals(view).ability.id === id;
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
  if (vitals.ability.id === LEVITATE) return false;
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

import type {ID, Move, StatID} from '@pkmn/data';
import type {BattleState, ConditionSet, ConditionState, Participant, PokemonBuild, PokemonVitals} from '../state';
import {buildAt, fainted, hasCondition, opposing, places, samePlace, sideVitals, vitalsAt} from '../state';
import {knobsOf} from './layers';
import {POWDER, RAIN, SUN, typeBlocks} from './status';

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

export const ENDING = 'ending';

export function weatherSuppressed(state: BattleState): boolean {
  return places(state).some(place => {
    if (fainted(vitalsAt(state, place))) return false;
    const held = scope(state, place);
    return WEATHER_SUPPRESSORS.some(id => hasAbility(held, id)) && selfVitals(held).abilityState[ENDING] !== true;
  });
}

export function weather(view: Scope): ConditionState | null {
  const sky = view.state.vitals.field.weather;
  return sky === null || weatherSuppressed(view.state) ? null : sky;
}

const MEGA_SOL = 'megasol' as ID;

const SUNNY = 'sunnyday' as ID;

const UTILITY_UMBRELLA = 'utilityumbrella' as ID;

export function skyOver(view: Scope): ID | null {
  const sky = weather(view)?.id ?? null;
  return sky !== null && (SUN.includes(sky) || RAIN.includes(sky)) && wields(view, UTILITY_UMBRELLA) ? null : sky;
}

export function skyOverUser(view: Scope): ID | null {
  return hasAbility(view, MEGA_SOL) ? SUNNY : skyOver(view);
}

export function skyOverTarget(view: Engagement): ID | null {
  return hasAbility(attacking(view), MEGA_SOL) ? SUNNY : skyOver(defending(view));
}

export function terrain(view: Scope): ConditionState | null {
  return view.state.vitals.field.terrain;
}

export function pseudoWeather(view: Scope): ConditionSet {
  return view.state.vitals.field.pseudoWeather;
}


const NEUTRALIZING_GAS = 'neutralizinggas' as ID;

const GASTRO_ACID = 'gastroacid' as ID;

const ABILITY_SHIELD = 'abilityshield' as ID;

function flagged(view: Scope, flag: 'breakable' | 'cantsuppress'): boolean {
  return view.state.build.gen.abilities.get(selfVitals(view).ability.id)?.flags?.[flag] === 1;
}

export function suppressed(view: Scope): boolean {
  const active = view.state.active;
  if (active === undefined || !active.ignoresAbility) return false;
  if (samePlace(active.user, view.self) && knobsOf(view.state).ownAbilityKept) return false;
  if (holds(view, ABILITY_SHIELD)) return false;
  return flagged(view, 'breakable');
}

export function stillStanding(state: BattleState, place: Participant): boolean {
  if (!fainted(vitalsAt(state, place))) return true;
  return state.active?.standing.some(held => samePlace(held, place)) ?? false;
}

function gasLiveAt(state: BattleState, place: Participant): boolean {
  const vitals = vitalsAt(state, place);
  if (vitals.ability.id !== NEUTRALIZING_GAS || hasCondition(vitals.volatiles, GASTRO_ACID) || vitals.abilityState[ENDING] === true) return false;
  return stillStanding(state, place);
}

function gassed(view: Scope): boolean {
  return places(view.state).some(place => gasLiveAt(view.state, place));
}

type Exposure = 'kept' | 'acid' | 'exposed';

function exposure(view: Scope): Exposure {
  const vitals = selfVitals(view);
  if (flagged(view, 'cantsuppress')) return 'kept';
  if (hasCondition(vitals.volatiles, GASTRO_ACID)) return 'acid';
  if (holds(view, ABILITY_SHIELD) || vitals.ability.id === NEUTRALIZING_GAS || commanding(view)) return 'kept';
  return 'exposed';
}

const COMMANDING = 'commanding' as ID;

export function commanding(view: Scope): boolean {
  return hasCondition(selfVitals(view).volatiles, COMMANDING);
}

export function abilityKept(view: Scope): boolean {
  return flagged(view, 'cantsuppress') || holds(view, ABILITY_SHIELD);
}

export function ignoringAbility(view: Scope): boolean {
  if (!hasCondition(selfVitals(view).volatiles, GASTRO_ACID) && !gassed(view)) return false;
  const exposed = exposure(view);
  return exposed === 'acid' || (exposed === 'exposed' && gassed(view));
}

export function hasAbility(view: Scope, id: ID): boolean {
  return selfVitals(view).ability.id === id && !ignoringAbility(view);
}

const OVERCOAT = 'overcoat' as ID;

export function powderProof(view: Scope): boolean {
  return typeBlocks(knobsOf(view.state), POWDER, selfVitals(view).types) || hasAbility(view, OVERCOAT);
}

const PLUS = 'plus' as ID;

const MINUS = 'minus' as ID;

export function plusOrMinus(view: Scope): boolean {
  return hasAbility(view, PLUS) || hasAbility(view, MINUS);
}

export function holds(view: Scope, id: ID): boolean {
  return selfVitals(view).item?.id === id;
}

const KLUTZ = 'klutz' as ID;

const MAGIC_ROOM = 'magicroom' as ID;

const WONDER_ROOM = 'wonderroom' as ID;

type ItemFlags = {readonly ignoreKlutz?: boolean; readonly isPrimalOrb?: boolean};

export function itemIgnored(view: Scope): boolean {
  const item = selfVitals(view).item;
  if (item === null) return false;
  const flags = view.state.build.gen.items.get(item.id) as unknown as ItemFlags | undefined;
  if (flags?.isPrimalOrb === true) return false;
  if (pseudoWeather(view).some(condition => condition.id === MAGIC_ROOM)) return true;
  return hasAbility(view, KLUTZ) && flags?.ignoreKlutz !== true;
}

export function defencesSwapped(view: Scope): boolean {
  return pseudoWeather(view).some(condition => condition.id === WONDER_ROOM);
}

export function storedStat(view: Scope, stat: StatID): number {
  const stats = selfBuild(view).stats;
  if (defencesSwapped(view) && stat === 'def') return stats.spd;
  if (defencesSwapped(view) && stat === 'spd') return stats.def;
  return stats[stat];
}

export function wields(view: Scope, id: ID): boolean {
  return holds(view, id) && !itemIgnored(view);
}

const GRAVITY = 'gravity' as ID;

const AIRBORNE: readonly ID[] = ['levitate' as ID, 'eelevate' as ID];

const AIR_BALLOON = 'airballoon' as ID;

const IRON_BALL = 'ironball' as ID;

const RING_TARGET = 'ringtarget' as ID;

const SMACKED_DOWN = 'smackdown';

export function underGravity(view: Scope): boolean {
  return pseudoWeather(view).some(condition => condition.id === GRAVITY);
}

export function weighedDown(view: Scope): boolean {
  return wields(view, IRON_BALL);
}

export function immunityNegated(view: Scope): boolean {
  return wields(view, RING_TARGET);
}

export function grounded(view: Scope, negated = false): boolean {
  if (underGravity(view) || weighedDown(view)) return true;
  const vitals = selfVitals(view);
  if (vitals.volatiles.some(({id}) => id === SMACKED_DOWN)) return true;
  if (!negated && vitals.types.includes('Flying')) return false;
  if (AIRBORNE.some(ability => hasAbility(view, ability)) && !suppressed(view)) return false;
  return vitals.item?.id !== AIR_BALLOON || itemIgnored(view);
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

const SUBSTITUTE = 'substitute' as ID;

export function sheltered(view: Engagement, move: Move): boolean {
  if (selfDirected(view) || !hasCondition(selfVitals(defending(view)).volatiles, SUBSTITUTE)) return false;
  return move.flags['bypasssub'] !== 1 && move.infiltrates !== true;
}

export function acrossSides(view: Engagement): boolean {
  return view.attacker.side !== view.target.side;
}

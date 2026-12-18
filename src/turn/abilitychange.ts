import type {Ability, ID} from '@pkmn/data';
import {stillStanding, tablesOf} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {fainted, vitalsAt, withAbility, withVitalsAt} from '../state';
import {abilityEnded} from './end';
import {started} from './start';

const ABILITY_SHIELD = 'abilityshield' as ID;

export function flagged(ability: Ability, flag: string): boolean {
  return (ability.flags as unknown as {readonly [name: string]: number | undefined})[flag] === 1;
}

function shielded(battle: Battle, place: Participant): boolean {
  return vitalsAt(battle, place).item?.id === ABILITY_SHIELD;
}

function refuseTracked(battle: Battle, ...abilities: readonly Ability[]): void {
  const tracked = abilities.find(ability => tablesOf(battle).abilities[ability.id]?.tracks !== undefined);
  if (tracked !== undefined) refuse(`"${tracked.name}" keeps state of its own that an ability change resets and restarts, which this does not model`);
}

export function abilitySet(battle: Battle, place: Participant, ability: Ability): Battle | null {
  const vitals = vitalsAt(battle, place);
  if (fainted(vitals)) return null;
  if (flagged(ability, 'cantsuppress') || flagged(vitals.ability, 'cantsuppress')) return null;
  refuseTracked(battle, ability, vitals.ability);
  if (shielded(battle, place)) return null;
  const ended = abilityEnded(battle, place);
  return started(withVitalsAt(ended, place, withAbility(vitalsAt(ended, place), ability)), place);
}

export function abilitiesSwapped(battle: Battle, source: Participant, target: Participant): Battle | null {
  const from = vitalsAt(battle, source);
  const to = vitalsAt(battle, target);
  if (!stillStanding(battle, source) || !stillStanding(battle, target)) return null;
  if (flagged(from.ability, 'failskillswap') || flagged(to.ability, 'failskillswap')) return null;
  refuseTracked(battle, from.ability, to.ability);
  if (shielded(battle, target) || shielded(battle, source)) return null;
  const ended = abilityEnded(abilityEnded(battle, source), target);
  const given = withVitalsAt(ended, source, withAbility(vitalsAt(ended, source), to.ability));
  const swapped = withVitalsAt(given, target, withAbility(vitalsAt(given, target), from.ability));
  return started(started(swapped, target), source);
}

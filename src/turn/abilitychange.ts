import type {Ability, ID} from '@pkmn/data';
import {consultedBy, scope} from '../mechanics';
import type {Battle, Participant} from '../state';
import {fainted, vitalsAt, withVitalsAt} from '../state';
import {started} from './start';

const ABILITY_SHIELD = 'abilityshield' as ID;

export function flagged(ability: Ability, flag: string): boolean {
  return (ability.flags as unknown as {readonly [name: string]: number | undefined})[flag] === 1;
}

function shielded(battle: Battle, place: Participant): boolean {
  return vitalsAt(battle, place).item?.id === ABILITY_SHIELD;
}

function ended(battle: Battle, place: Participant): void {
  consultedBy(scope(battle, place), 'end');
}

export function abilitySet(battle: Battle, place: Participant, ability: Ability): Battle | null {
  const vitals = vitalsAt(battle, place);
  if (fainted(vitals)) return null;
  if (flagged(ability, 'cantsuppress') || flagged(vitals.ability, 'cantsuppress')) return null;
  if (shielded(battle, place)) return null;
  ended(battle, place);
  return started(withVitalsAt(battle, place, {...vitals, ability}), place);
}

export function abilitiesSwapped(battle: Battle, source: Participant, target: Participant): Battle | null {
  const from = vitalsAt(battle, source);
  const to = vitalsAt(battle, target);
  if (fainted(from) || fainted(to)) return null;
  if (flagged(from.ability, 'failskillswap') || flagged(to.ability, 'failskillswap')) return null;
  if (shielded(battle, target) || shielded(battle, source)) return null;
  ended(battle, source);
  ended(battle, target);
  const swapped = withVitalsAt(withVitalsAt(battle, source, {...from, ability: to.ability}), target, {...to, ability: from.ability});
  return started(started(swapped, target), source);
}

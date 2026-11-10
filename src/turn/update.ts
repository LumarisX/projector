import type {ID} from '@pkmn/data';
import {consultedBy, edible, scope, selfBuild} from '../mechanics';
import type {Participation} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {fainted, places, vitalsAt, withVitalsAt} from '../state';
import {mended} from './heal';
import {symbiotic} from './symbiosis';
import {energized} from './paradox';

function heldBy(battle: Battle, place: Participant): readonly ID[] {
  const vitals = vitalsAt(battle, place);
  return [...(vitals.status === null ? [] : [vitals.status.id]), ...vitals.volatiles.map(volatile => volatile.id)];
}

function refuseCures(battle: Battle, place: Participant): void {
  const view = scope(battle, place);
  const held = heldBy(battle, place);
  for (const {site, id, entry} of consultedBy(view, 'update')) {
    const cured = held.find(condition => entry.cures?.(view, condition) ?? false);
    if (cured === undefined) continue;
    const name = selfBuild(view).species.name;
    refuse(`${name} carries "${cured}", which its ${site} "${id}" cures before ${name} next acts, and this does not model the cure`);
  }
}

export function eatenAt(battle: Battle, place: Participant): Battle {
  const vitals = vitalsAt(battle, place);
  if (vitals.item === null) return battle;
  return symbiotic(withVitalsAt(battle, place, {...vitals, item: null, lastItem: vitals.item}), place);
}

function eating(battle: Battle, place: Participant, entry: Participation): Battle {
  const view = scope(battle, place);
  const residue = entry.eaten?.(view) ?? null;
  if (residue !== null && residue.kind !== 'heal') {
    refuse(`${selfBuild(view).species.name} eats a berry that does more than heal, which this does not model`);
  }
  return eatenAt(residue === null ? battle : mended(battle, place, residue.amount), place);
}

function eats(battle: Battle, place: Participant): Battle {
  const view = scope(battle, place);
  for (const {site, entry} of consultedBy(view, 'update')) {
    if (site !== 'item' || !(entry.eatsWhen?.(view) ?? false)) continue;
    return edible(view) ? eating(battle, place, entry) : battle;
  }
  return battle;
}

export function updated(battle: Battle): Battle {
  let next = battle;
  for (const place of places(battle)) {
    if (fainted(vitalsAt(next, place))) continue;
    refuseCures(next, place);
    next = energized(next, place);
    next = eats(next, place);
  }
  return next;
}

import type {ID} from '@pkmn/data';
import {consultedBy, scope, selfBuild} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {fainted, places, vitalsAt} from '../state';

function heldBy(battle: Battle, place: Participant): readonly ID[] {
  const vitals = vitalsAt(battle, place);
  return [...(vitals.status === null ? [] : [vitals.status.id]), ...vitals.volatiles.map(volatile => volatile.id)];
}

export function updated(battle: Battle): Battle {
  for (const place of places(battle)) {
    if (fainted(vitalsAt(battle, place))) continue;
    const view = scope(battle, place);
    const held = heldBy(battle, place);
    for (const {site, id, entry} of consultedBy(view, 'update')) {
      const cured = held.find(condition => entry.cures?.(view, condition) ?? false);
      if (cured === undefined) continue;
      const name = selfBuild(view).species.name;
      refuse(`${name} carries "${cured}", which its ${site} "${id}" cures before ${name} next acts, and this does not model the cure`);
    }
  }
  return battle;
}

import {consultedBy, scope} from '../mechanics';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {actionAt, buildAt, fainted, places, vitalsAt, withVitalsAt} from '../state';
import {actionSpeed} from './speed';

function evolve(battle: Battle, place: Participant): Battle {
  const base = buildAt(battle, place);
  const mega = base.mega;
  if (mega === null) refuse(`${base.species.name} has no mega forme to evolve into`);
  consultedBy(scope(battle, place), 'end');
  const vitals = vitalsAt(battle, place);
  const evolved = withVitalsAt(battle, place, {...vitals, megaEvolved: true, ability: mega.baseAbility, types: mega.species.types});
  consultedBy(scope(evolved, place), 'start');
  return evolved;
}

function evolving(battle: Battle, place: Participant): boolean {
  const vitals = vitalsAt(battle, place);
  return actionAt(battle.commitment, place).mega && !vitals.megaEvolved && !fainted(vitals);
}

export function megaEvolved(battle: Battle): Battle {
  const order = places(battle)
    .filter(place => evolving(battle, place))
    .sort((a, b) => actionSpeed(battle, b) - actionSpeed(battle, a));
  return order.reduce(evolve, battle);
}

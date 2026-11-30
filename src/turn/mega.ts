import {commanding, scope} from '../mechanics';
import {refuse} from '../refuse';
import {abilityEnded} from './end';
import type {Battle, Participant} from '../state';
import {actionAt, buildAt, fainted, places, vitalsAt, withAbility, withVitalsAt} from '../state';
import {actionSpeed} from './speed';
import {started, startsTerrain, startsWeather} from './start';

function evolve(battle: Battle, place: Participant): Battle {
  const base = buildAt(battle, place);
  const mega = base.mega;
  if (mega === null) refuse(`${base.species.name} has no mega forme to evolve into`);
  const ended = abilityEnded(battle, place);
  const vitals = vitalsAt(ended, place);
  const evolved = withVitalsAt(ended, place, {...withAbility(vitals, mega.baseAbility), megaEvolved: true, types: mega.species.types});
  return started(evolved, place);
}

function bringsWeather(battle: Battle, place: Participant): string | null {
  const mega = buildAt(battle, place).mega;
  if (mega === null) return null;
  const evolved = withVitalsAt(battle, place, withAbility(vitalsAt(battle, place), mega.baseAbility));
  const weather = startsWeather(evolved, place);
  const terrain = startsTerrain(evolved, place);
  return weather === null && terrain === null ? null : `${weather ?? ''}|${terrain ?? ''}`;
}

function tiedWeather(battle: Battle, order: readonly Participant[]): boolean {
  const setters = order.filter(place => bringsWeather(battle, place) !== null);
  return setters.some((place, index) => {
    const before = setters[index - 1];
    if (before === undefined || actionSpeed(battle, place) !== actionSpeed(battle, before)) return false;
    return bringsWeather(battle, place) !== bringsWeather(battle, before);
  });
}

function evolving(battle: Battle, place: Participant): boolean {
  const vitals = vitalsAt(battle, place);
  const action = actionAt(battle.commitment, place);
  return action.kind === 'move' && action.mega && !vitals.megaEvolved && !fainted(vitals) && !commanding(scope(battle, place));
}

export function megaEvolved(battle: Battle): Battle {
  const order = places(battle)
    .filter(place => evolving(battle, place))
    .sort((a, b) => actionSpeed(battle, b) - actionSpeed(battle, a));
  if (tiedWeather(battle, order)) refuse('two Pokemon tied on speed mega evolve into weather, and the sim breaks the tie at random, which this does not model');
  return order.reduce(evolve, battle);
}

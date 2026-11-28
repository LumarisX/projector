import type {Move} from '@pkmn/data';
import type {Distribution} from '../probability';
import {certain, flatMap, label, map} from '../probability';
import type {Battle, Participant} from '../state';
import {vitalsKey} from '../state';
import {lands} from './accuracy';

export type Execution = {
  readonly battle: Battle;
  readonly landed: boolean;
};

export function executionKey(execution: Execution): string {
  return `${execution.landed ? 'hit' : 'missed'}|${vitalsKey(execution.battle.vitals)}`;
}

export function settled(battle: Battle, landed: boolean): Distribution<Execution> {
  return label(label(certain({battle, landed}, executionKey), 'hits', 0), 'crits', 0);
}

export function noTarget(battle: Battle): Distribution<Execution> {
  return settled(battle, false);
}

function placesKey(held: readonly Participant[]): string {
  return held.map(place => `${place.side}:${place.position}`).join(',');
}

export function landedAmong(battle: Battle, place: Participant, move: Move, targets: readonly Participant[]): Distribution<readonly Participant[]> {
  let running: Distribution<readonly Participant[]> = certain([], placesKey);
  for (const target of targets) {
    running = flatMap(running, placesKey, hit => map(lands(battle, place, move, target), placesKey, landed => (landed ? [...hit, target] : hit)));
  }
  return running;
}

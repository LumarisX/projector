import type {ID, Move} from '@pkmn/data';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {sideVitals, vitalsAt} from '../state';

export const PREVENTERS: {readonly [id: string]: (move: Move) => boolean} = {
  confusion: () => true,
  flinch: () => true,
  frz: move => move.flags['defrost'] !== 1,
  gravity: move => move.flags['gravity'] === 1,
  par: () => true,
  slp: () => true,
  taunt: move => move.category === 'Status',
};

function carried(battle: Battle, place: Participant): readonly ID[] {
  const vitals = vitalsAt(battle, place);
  const field = battle.vitals.field;
  const ids: ID[] = [];
  if (vitals.status !== null) ids.push(vitals.status.id);
  for (const volatile of vitals.volatiles) ids.push(volatile.id);
  for (const condition of sideVitals(battle, place.side).conditions) ids.push(condition.id);
  if (field.weather !== null) ids.push(field.weather.id);
  if (field.terrain !== null) ids.push(field.terrain.id);
  for (const condition of field.pseudoWeather) ids.push(condition.id);
  return ids;
}

export function unprevented(battle: Battle, place: Participant, move: Move): void {
  for (const id of carried(battle, place)) {
    if (PREVENTERS[id]?.(move) ?? false) refuse(`"${id}" can stop "${move.name}" before it is used, which this does not model`);
  }
}

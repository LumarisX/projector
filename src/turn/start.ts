import type {ID} from '@pkmn/data';
import {CONDITIONS, consultedBy, participation, scope} from '../mechanics';
import type {Battle, Participant} from '../state';
import {fresh, holdsAt, writeAt} from '../state';
import {lengthened} from './conditions';

const WEATHER = {site: 'weather'} as const;

function brought(battle: Battle, setter: Participant, weather: ID): Battle {
  participation(CONDITIONS, 'weather', weather, 'residual');
  if (holdsAt(battle, WEATHER, weather)) return battle;
  return writeAt(battle, WEATHER, lengthened(battle, setter, fresh(battle.build.gen, weather)), `the weather "${weather}"`);
}

export function startsWeather(battle: Battle, place: Participant): ID | null {
  const view = scope(battle, place);
  for (const {entry} of consultedBy(view, 'start')) {
    const weather = entry.startsWeather?.(view) ?? null;
    if (weather !== null) return weather;
  }
  return null;
}

export function started(battle: Battle, place: Participant): Battle {
  const weather = startsWeather(battle, place);
  return weather === null ? battle : brought(battle, place, weather);
}

import type {ID} from '@pkmn/data';
import {CONDITIONS, consultedBy, participation, scope} from '../mechanics';
import type {Battle, Participant} from '../state';
import {fresh, holdsAt, writeAt} from '../state';
import {lengthened} from './conditions';

const WEATHER = {site: 'weather'} as const;

const TERRAIN = {site: 'terrain'} as const;

function brought(battle: Battle, setter: Participant, where: typeof WEATHER | typeof TERRAIN, id: ID): Battle {
  participation(CONDITIONS, where.site, id, 'residual');
  if (holdsAt(battle, where, id)) return battle;
  return writeAt(battle, where, lengthened(battle, setter, fresh(battle.build.gen, id)), `the ${where.site} "${id}"`);
}

export function startsWeather(battle: Battle, place: Participant): ID | null {
  const view = scope(battle, place);
  for (const {entry} of consultedBy(view, 'start')) {
    const weather = entry.startsWeather?.(view) ?? null;
    if (weather !== null) return weather;
  }
  return null;
}

export function startsTerrain(battle: Battle, place: Participant): ID | null {
  const view = scope(battle, place);
  for (const {entry} of consultedBy(view, 'start')) {
    const terrain = entry.startsTerrain?.(view) ?? null;
    if (terrain !== null) return terrain;
  }
  return null;
}

export function started(battle: Battle, place: Participant): Battle {
  const weather = startsWeather(battle, place);
  const sunned = weather === null ? battle : brought(battle, place, WEATHER, weather);
  const terrain = startsTerrain(sunned, place);
  return terrain === null ? sunned : brought(sunned, place, TERRAIN, terrain);
}

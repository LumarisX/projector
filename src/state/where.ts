import type {ID} from '@pkmn/data';
import type {BattleState} from './battle';
import {sideVitals, vitalsAt, withField, withSideVitals, withVitalsAt} from './battle';
import type {ConditionState} from './conditions';
import {condition, getCondition, hasCondition, withCondition, withoutCondition} from './conditions';
import type {Participant, SideIndex} from './ids';
import {withConditions, withPseudoWeather, withStatus, withTerrain, withVolatiles, withWeather, type FieldVitals, type PokemonVitals} from './vitals';

export type Where =
  | {readonly site: 'status'; readonly place: Participant}
  | {readonly site: 'volatile'; readonly place: Participant}
  | {readonly site: 'ability'; readonly place: Participant}
  | {readonly site: 'item'; readonly place: Participant}
  | {readonly site: 'side'; readonly side: SideIndex}
  | {readonly site: 'weather'}
  | {readonly site: 'terrain'}
  | {readonly site: 'pseudoWeather'};

export type Borne = Extract<Where, {readonly place: Participant}>;

export function borneAt(site: Borne['site'], place: Participant): Borne {
  return {site, place} as Borne;
}

export function readAt(state: BattleState, where: Where, id: ID): ConditionState | null {
  switch (where.site) {
    case 'status': {
      const status = vitalsAt(state, where.place).status;
      return status !== null && status.id === id ? status : null;
    }
    case 'volatile':
      return getCondition(vitalsAt(state, where.place).volatiles, id) ?? null;
    case 'ability':
      return vitalsAt(state, where.place).ability.id === id ? condition(id) : null;
    case 'item':
      return vitalsAt(state, where.place).item?.id === id ? condition(id) : null;
    case 'side':
      return getCondition(sideVitals(state, where.side).conditions, id) ?? null;
    case 'weather': {
      const weather = state.vitals.field.weather;
      return weather !== null && weather.id === id ? weather : null;
    }
    case 'terrain': {
      const terrain = state.vitals.field.terrain;
      return terrain !== null && terrain.id === id ? terrain : null;
    }
    case 'pseudoWeather':
      return getCondition(state.vitals.field.pseudoWeather, id) ?? null;
  }
}

export function holdsAt(state: BattleState, where: Where, id: ID): boolean {
  switch (where.site) {
    case 'ability':
      return vitalsAt(state, where.place).ability.id === id;
    case 'item':
      return vitalsAt(state, where.place).item?.id === id;
    case 'side':
      return hasCondition(sideVitals(state, where.side).conditions, id);
    case 'pseudoWeather':
      return hasCondition(state.vitals.field.pseudoWeather, id);
    default:
      return readAt(state, where, id) !== null;
  }
}

function unwritable(where: Where, id: ID, what: string): never {
  throw new Error(`the ${where.site} "${id}" carries no state ${what} can write`);
}

function borneWrite(vitals: PokemonVitals, where: Borne, entry: ConditionState, what: string): PokemonVitals {
  if (where.site === 'status') return withStatus(vitals, entry);
  if (where.site === 'volatile') return withVolatiles(vitals, withCondition(vitals.volatiles, entry));
  return unwritable(where, entry.id, what);
}

function fieldWrite(field: FieldVitals, where: Where, entry: ConditionState): FieldVitals {
  if (where.site === 'weather') return withWeather(field, entry);
  if (where.site === 'terrain') return withTerrain(field, entry);
  return withPseudoWeather(field, withCondition(field.pseudoWeather, entry));
}

export function writeAt<T extends BattleState>(state: T, where: Where, entry: ConditionState, what = 'this'): T {
  if ('place' in where) return withVitalsAt(state, where.place, borneWrite(vitalsAt(state, where.place), where, entry, what));
  if (where.site === 'side') {
    const vitals = sideVitals(state, where.side);
    return withSideVitals(state, where.side, withConditions(vitals, withCondition(vitals.conditions, entry)));
  }
  return withField(state, fieldWrite(state.vitals.field, where, entry));
}

function borneClear(vitals: PokemonVitals, where: Borne, id: ID, what: string): PokemonVitals {
  if (where.site === 'status') return withStatus(vitals, null);
  if (where.site === 'volatile') return withVolatiles(vitals, withoutCondition(vitals.volatiles, id));
  return unwritable(where, id, what);
}

function fieldClear(field: FieldVitals, where: Where, id: ID): FieldVitals {
  if (where.site === 'weather') return withWeather(field, null);
  if (where.site === 'terrain') return withTerrain(field, null);
  return withPseudoWeather(field, withoutCondition(field.pseudoWeather, id));
}

export function clearAt<T extends BattleState>(state: T, where: Where, id: ID, what = 'this'): T {
  if ('place' in where) return withVitalsAt(state, where.place, borneClear(vitalsAt(state, where.place), where, id, what));
  if (where.site === 'side') {
    const vitals = sideVitals(state, where.side);
    return withSideVitals(state, where.side, withConditions(vitals, withoutCondition(vitals.conditions, id)));
  }
  return withField(state, fieldClear(state.vitals.field, where, id));
}

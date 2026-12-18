import type {ID} from '@pkmn/data';
import {ENDING, consultedBy, hasAbility, scope, tablesOf} from '../mechanics';
import type {Answering} from '../mechanics';
import type {Battle, Participant} from '../state';
import {
  borneAt,
  clearAt,
  fainted,
  hasCondition,
  places,
  samePlace,
  slotAt,
  vitalsAt,
  withAbilityState,
  withVitalsAt,
  withoutCopiesBy,
} from '../state';
import {weatherChanged} from './forme';
import {gasEnded} from './restart';

const UNBURDEN = 'unburden' as ID;

const WEATHER = {site: 'weather'} as const;

export function weatherAbandoned(battle: Battle, place: Participant): Battle {
  const ability = vitalsAt(battle, place).ability.id;
  const held = tablesOf(battle).abilities[ability]?.holdsWeather;
  const sky = battle.vitals.field.weather;
  if (held === undefined || sky === null || sky.id !== held) return battle;
  const kept = places(battle).some(
    other => !samePlace(other, place) && !fainted(vitalsAt(battle, other)) && hasAbility(scope(battle, other), ability)
  );
  return kept ? battle : weatherChanged(clearAt(battle, WEATHER, held, `the end of "${ability}"`));
}

function unburdenDropped(battle: Battle, place: Participant): Battle {
  const vitals = vitalsAt(battle, place);
  if (tablesOf(battle).abilities[vitals.ability.id]?.unburdens !== true || !hasCondition(vitals.volatiles, UNBURDEN)) return battle;
  return clearAt(battle, borneAt('volatile', place), UNBURDEN, `the end of "${vitals.ability.id}"`);
}

const CHOICE_LOCK = 'choiceLock';

export function abilityUnlocked(battle: Battle, place: Participant): Battle {
  const vitals = vitalsAt(battle, place);
  if (tablesOf(battle).abilities[vitals.ability.id]?.locksAbility !== true || vitals.abilityState[CHOICE_LOCK] === '') return battle;
  return withVitalsAt(battle, place, withAbilityState(vitals, {[CHOICE_LOCK]: ''}));
}

function ended(battle: Battle, place: Participant, entry: Answering<'end'>): Battle {
  let next = entry.locksAbility === true ? abilityUnlocked(battle, place) : battle;
  const ability = vitalsAt(next, place).ability.id;
  if (entry.suppressesWeather === true) {
    const lifted = weatherChanged(withVitalsAt(next, place, withAbilityState(vitalsAt(next, place), {[ENDING]: true})));
    next = withVitalsAt(lifted, place, withAbilityState(vitalsAt(lifted, place), {[ENDING]: null}));
  }
  const dropped = entry.endsVolatile;
  if (dropped !== undefined && hasCondition(vitalsAt(next, place).volatiles, dropped)) {
    next = clearAt(next, borneAt('volatile', place), dropped, `the end of "${ability}"`);
  }
  if (entry.copiesBoosts === true) next = withoutCopiesBy(next, slotAt(next, place));
  if (entry.wakes === true) next = gasEnded(next, place);
  return next;
}

export function abilityEnded(battle: Battle, place: Participant): Battle {
  const ending = consultedBy(scope(battle, place), 'end')
    .filter(({site}) => site === 'ability')
    .reduce((next, {entry}) => ended(next, place, entry), battle);
  return unburdenDropped(weatherAbandoned(ending, place), place);
}

import type {ID} from '@pkmn/data';
import {ignoringAbility, scope, tablesOf} from '../mechanics';
import type {Battle, Participant} from '../state';
import {borneAt, fainted, fresh, hasCondition, vitalsAt, writeAt} from '../state';

const UNBURDEN = 'unburden' as ID;

export function unburdened(battle: Battle, place: Participant): Battle {
  const vitals = vitalsAt(battle, place);
  if (fainted(vitals) || hasCondition(vitals.volatiles, UNBURDEN)) return battle;
  if (tablesOf(battle).abilities[vitals.ability.id]?.unburdens !== true || ignoringAbility(scope(battle, place))) return battle;
  return writeAt(battle, borneAt('volatile', place), fresh(battle.build.gen, UNBURDEN), 'the ability "unburden"');
}

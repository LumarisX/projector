import type {ID} from '@pkmn/data';
import type {Battle} from '../state';
import {borneAt, clearAt, fainted, hasCondition, places, vitalsAt} from '../state';

const CHOICE_LOCK = 'choicelock' as ID;

export function released(battle: Battle): Battle {
  let next = battle;
  for (const place of places(battle)) {
    const vitals = vitalsAt(next, place);
    if (fainted(vitals) || !hasCondition(vitals.volatiles, CHOICE_LOCK)) continue;
    if (vitals.item !== null && battle.build.gen.items.get(vitals.item.id)?.isChoice === true) continue;
    next = clearAt(next, borneAt('volatile', place), CHOICE_LOCK, 'the next request');
  }
  return next;
}

import type {ID, Move} from '@pkmn/data';
import {defending, engagement, grounded, underGravity} from '../mechanics';
import type {Battle, Participant, PokemonVitals} from '../state';
import {condition, conditionSet, hasCondition, vitalsAt, withBoosts, withVitalsAt} from '../state';
import {emptied} from '../turn/steal';
import {GEM_BURST} from './items';

export const SMACKED_DOWN = 'smackdown' as ID;

type Leaves = (battle: Battle, place: Participant, target: Participant) => Battle;

const takesTheBerry: Leaves = (battle, place, target) => (vitalsAt(battle, target).item?.isBerry === true ? emptied(battle, target, place) : battle);

const takesTheItem: Leaves = (battle, place, target) => {
  const {item, volatiles} = vitalsAt(battle, place);
  return item !== null || hasCondition(volatiles, GEM_BURST) ? battle : emptied(battle, target, place);
};

const bringsDown: Leaves = (battle, place, target) => {
  const holder = defending(engagement(battle, place, target));
  const vitals = vitalsAt(battle, target);
  if (grounded(holder) || underGravity(holder)) return battle;
  return withVitalsAt(battle, target, {...vitals, volatiles: conditionSet([...vitals.volatiles, condition(SMACKED_DOWN, {})])});
};

function cures(status: string): Leaves {
  return (battle, _place, target) => {
    const vitals: PokemonVitals = vitalsAt(battle, target);
    return vitals.status?.id === status ? withVitalsAt(battle, target, {...vitals, status: null}) : battle;
  };
}

const levelsBoosts: Leaves = (battle, _place, target) => {
  const vitals = vitalsAt(battle, target);
  return withVitalsAt(battle, target, withBoosts(vitals, Object.fromEntries(Object.keys(vitals.boosts).map(stat => [stat, 0]))));
};

const ON_THE_HIT: {readonly [id: string]: Leaves} = {
  bugbite: takesTheBerry,
  clearsmog: levelsBoosts,
  incinerate: (battle, place, target) => {
    const {item} = vitalsAt(battle, target);
    const burns = item !== null && (item.isBerry === true || (item as unknown as {readonly isGem?: boolean}).isGem === true);
    return burns ? emptied(battle, target, place) : battle;
  },
  pluck: takesTheBerry,
  smackdown: bringsDown,
  smellingsalts: cures('par'),
  thousandarrows: bringsDown,
  wakeupslap: cures('slp'),
};

const AFTER_THE_HIT: {readonly [id: string]: Leaves} = {
  covet: takesTheItem,
  knockoff: (battle, place, target) => emptied(battle, target, place),
  thief: takesTheItem,
};

export function leftOnTheHit(battle: Battle, place: Participant, target: Participant, move: Move): Battle {
  return ON_THE_HIT[move.id]?.(battle, place, target) ?? battle;
}

export function leftAfterTheHit(battle: Battle, place: Participant, target: Participant, move: Move): Battle {
  return AFTER_THE_HIT[move.id]?.(battle, place, target) ?? battle;
}

import {consultedIn, engagement} from '../mechanics';
import type {Battle, Participant} from '../state';
import {fainted, vitalsAt} from '../state';
import {taken} from './steal';
import {unburdened} from './unburden';

export function symbiotic(used: Battle, place: Participant): Battle {
  const battle = unburdened(used, place);
  if (fainted(vitalsAt(battle, place)) || vitalsAt(battle, place).item !== null) return battle;
  const view = engagement(battle, place, place);
  const giver = consultedIn(view, 'allied').find(({role, entry}) => role === 'attackerAlly' && (entry.givesItem?.(view) ?? false));
  return giver === undefined ? battle : taken(battle, giver.holder, place, null);
}

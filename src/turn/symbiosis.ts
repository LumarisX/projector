import {consultedIn, engagement} from '../mechanics';
import type {Battle, Participant} from '../state';
import {fainted, vitalsAt} from '../state';
import {taken} from './steal';

export function symbiotic(battle: Battle, place: Participant): Battle {
  if (fainted(vitalsAt(battle, place)) || vitalsAt(battle, place).item !== null) return battle;
  const view = engagement(battle, place, place);
  const giver = consultedIn(view, 'allied').find(({role, entry}) => role === 'attackerAlly' && (entry.givesItem?.(view) ?? false));
  return giver === undefined ? battle : taken(battle, giver.holder, place, null);
}

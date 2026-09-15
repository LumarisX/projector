import type {Move} from '@pkmn/data';
import {LAST_ORDER, consultedIn, engagement} from '../mechanics';
import type {Engagement, Participation} from '../mechanics';
import type {Battle, Participant} from '../state';
import {vitalsAt} from '../state';
import {hurt} from './self';

export function punishers(view: Engagement): readonly Participation[] {
  return consultedIn(view, 'damagingHit')
    .map(({entry}) => entry)
    .sort((a, b) => (a.damagingHitOrder ?? LAST_ORDER) - (b.damagingHitOrder ?? LAST_ORDER));
}

export function punished(battle: Battle, place: Participant, target: Participant, move: Move, dealt: number): Battle {
  let next = battle;
  for (const entry of punishers(engagement(battle, place, target))) {
    if (vitalsAt(next, place).hp === 0) break;
    const toll = entry.damagingHit?.(engagement(next, place, target), move, dealt) ?? null;
    if (toll !== null) next = hurt(next, place, move, 'punishment', toll);
  }
  return next;
}

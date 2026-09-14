import type {Move} from '@pkmn/data';
import {CONDITIONS, LAST_ORDER, borneBy, defending, engagement, onField, ownConditions, participation} from '../mechanics';
import type {Engagement, Participation} from '../mechanics';
import type {Battle, Participant} from '../state';
import {vitalsAt} from '../state';
import {hurt} from './self';

export function punishers(view: Engagement): readonly Participation[] {
  const target = defending(view);
  const consulted: Participation[] = [...borneBy(target, 'damagingHit')];
  for (const condition of ownConditions(target)) consulted.push(participation(CONDITIONS, 'side condition', condition.id, 'damagingHit'));
  consulted.push(...onField(target, 'damagingHit'));
  return consulted.sort((a, b) => (a.damagingHitOrder ?? LAST_ORDER) - (b.damagingHitOrder ?? LAST_ORDER));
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

import type {Move} from '@pkmn/data';
import {consultedIn} from '../mechanics';
import type {Endurance, Engagement, Participation} from '../mechanics';
import type {Battle, Participant} from '../state';
import {vitalsAt, withHp, withVitalsAt} from '../state';
import {symbiotic} from './symbiosis';

export function interceptors(view: Engagement): readonly Participation[] {
  return consultedIn(view, 'hit')
    .map(({entry}) => entry)
    .sort((a, b) => (b.hitOrder ?? 0) - (a.hitOrder ?? 0));
}

export function enduring(chain: readonly Participation[], view: Engagement, move: Move | null, damage: number): Endurance {
  let taken = damage;
  let consumesItem = false;
  for (const entry of chain) {
    const endurance = entry.damageTaken?.(view, move, taken) ?? null;
    if (endurance === null) continue;
    taken = endurance.damage;
    consumesItem = consumesItem || endurance.consumesItem;
  }
  return {damage: taken, consumesItem};
}

export function endured(view: Engagement, move: Move | null, damage: number): Endurance {
  return enduring(interceptors(view), view, move, damage);
}

export function struck(battle: Battle, target: Participant, endurance: Endurance): Battle {
  const before = vitalsAt(battle, target);
  const after = withHp(before, Math.max(0, before.hp - endurance.damage));
  const consumed = endurance.consumesItem && after.item !== null ? {...after, item: null, lastItem: after.item} : after;
  const next = withVitalsAt(battle, target, consumed);
  return consumed === after ? next : symbiotic(next, target);
}

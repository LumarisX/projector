import type {Move} from '@pkmn/data';
import {consultedIn} from '../mechanics';
import type {Answering, Endurance, Engagement} from '../mechanics';
import type {Battle, Participant} from '../state';
import {vitalsAt, withBusted, withDamage, withItemSpent, withVitalsAt} from '../state';
import {symbiotic} from './symbiosis';

export function interceptors(view: Engagement): readonly Answering<'hit'>[] {
  return consultedIn(view, 'hit')
    .map(({entry}) => entry)
    .sort((a, b) => (b.hitOrder ?? 0) - (a.hitOrder ?? 0));
}

export function enduring(chain: readonly Answering<'hit'>[], view: Engagement, move: Move | null, damage: number): Endurance {
  let taken = damage;
  let consumesItem = false;
  let busts = false;
  for (const entry of chain) {
    const endurance = entry.damageTaken?.(view, move, taken) ?? null;
    if (endurance === null) continue;
    taken = endurance.damage;
    consumesItem = consumesItem || endurance.consumesItem;
    busts = busts || endurance.busts === true;
  }
  return {damage: taken, consumesItem, busts};
}

export function endured(view: Engagement, move: Move | null, damage: number): Endurance {
  return enduring(interceptors(view), view, move, damage);
}

export function struck(battle: Battle, target: Participant, endurance: Endurance): Battle {
  const before = vitalsAt(battle, target);
  const after = withBusted(withDamage(before, endurance.damage), before.busted || endurance.busts === true);
  const consumed = endurance.consumesItem ? withItemSpent(after) : after;
  const next = withVitalsAt(battle, target, consumed);
  return consumed === after ? next : symbiotic(next, target);
}

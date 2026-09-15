import type {Move} from '@pkmn/data';
import {CONDITIONS, borneBy, onField, ownConditions, participation, scope, type Participation, type Scope} from '../mechanics';
import type {Distribution} from '../probability';
import {certain, evenly, flatMap} from '../probability';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {places} from '../state';
import {actionSpeed} from './speed';
import {declaredMove} from './variant';

export const PRIORITY_SHIFTING: readonly string[] = ['grassyglide'];

export type Ordering = readonly Participant[];

export function orderingKey(ordering: Ordering): string {
  return ordering.map(place => `${place.side}.${place.position}`).join('>');
}

export function consultedForPriority(view: Scope): readonly Participation[] {
  const consulted: Participation[] = [...borneBy(view, 'priority')];
  for (const condition of ownConditions(view)) consulted.push(participation(CONDITIONS, 'side condition', condition.id, 'priority'));
  consulted.push(...onField(view, 'priority'));
  return consulted;
}

export function movePriority(battle: Battle, place: Participant): number {
  const move: Move = declaredMove(battle, place);
  if (PRIORITY_SHIFTING.includes(move.id)) refuse(`the move "${move.name}" works out its own priority, which this does not model`);
  const view = scope(battle, place);
  let priority = move.priority;
  for (const entry of consultedForPriority(view)) priority = entry.priority?.(view, move, priority) ?? priority;
  return priority;
}

export type Rank = {
  readonly place: Participant;
  readonly priority: number;
  readonly speed: number;
};

export function ranks(battle: Battle): readonly Rank[] {
  return places(battle).map(place => ({place, priority: movePriority(battle, place), speed: actionSpeed(battle, place)}));
}

function tiedGroups(ranked: readonly Rank[]): readonly (readonly Rank[])[] {
  const sorted = [...ranked].sort((a, b) => b.priority - a.priority || b.speed - a.speed);
  const groups: Rank[][] = [];
  for (const rank of sorted) {
    const last = groups[groups.length - 1];
    if (last !== undefined && last[0]?.priority === rank.priority && last[0]?.speed === rank.speed) last.push(rank);
    else groups.push([rank]);
  }
  return groups;
}

export function permutations<T>(items: readonly T[]): readonly (readonly T[])[] {
  if (items.length <= 1) return [items];
  const all: T[][] = [];
  for (let index = 0; index < items.length; index++) {
    const taken = items[index];
    if (taken === undefined) throw new Error(`permutation reached a missing item at ${index}`);
    const rest = [...items.slice(0, index), ...items.slice(index + 1)];
    for (const tail of permutations(rest)) all.push([taken, ...tail]);
  }
  return all;
}

export function actionOrder(battle: Battle): Distribution<Ordering> {
  let distribution = certain<Ordering>([], orderingKey);
  for (const group of tiedGroups(ranks(battle))) {
    distribution = flatMap(distribution, orderingKey, prefix =>
      evenly(
        permutations(group.map(rank => rank.place)).map(order => [...prefix, ...order]),
        orderingKey
      )
    );
  }
  return distribution;
}

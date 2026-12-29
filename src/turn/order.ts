import type {ID, Move} from '@pkmn/data';
import {commanding, consultedBy, grounded, scope, terrain, type Answering, type Fraction, type Scope} from '../mechanics';
import type {Distribution} from '../probability';
import {branch, certain, evenly, flatMap, map} from '../probability';
import type {Battle, Participant} from '../state';
import {places, switching} from '../state';
import {actionSpeed} from './speed';
import {declaredMove} from './variant';

const GRASSY_TERRAIN = 'grassyterrain' as ID;

export const PRIORITY_SHIFTING: readonly string[] = ['grassyglide'];

export type Ordering = readonly Participant[];

export function orderingKey(ordering: Ordering): string {
  return ordering.map(place => `${place.side}.${place.position}`).join('>');
}

export function consultedForPriority(view: Scope): readonly Answering<'priority'>[] {
  return consultedBy(view, 'priority').map(({entry}) => entry);
}

export function movePriority(battle: Battle, place: Participant): number {
  return priorityOf(battle, place, declaredMove(battle, place));
}

export const SWITCH_ORDER = 103;

export function actionPriority(battle: Battle, place: Participant): number {
  return switching(battle.commitment, place) ? 0 : movePriority(battle, place);
}

export function priorityOf(battle: Battle, place: Participant, move: Move): number {
  const view = scope(battle, place);
  let priority = move.priority + (PRIORITY_SHIFTING.includes(move.id) && terrain(view)?.id === GRASSY_TERRAIN && grounded(view) ? 1 : 0);
  for (const entry of consultedForPriority(view)) priority = entry.priority?.(view, move, priority) ?? priority;
  return priority;
}

export type Rank = {
  readonly place: Participant;
  readonly order: number;
  readonly priority: number;
  readonly fraction: number;
  readonly speed: number;
};

export const MOVE_ORDER = 200;

function fractionKey(fraction: number): string {
  return String(fraction);
}

function ranksKey(ranked: readonly Rank[]): string {
  return ranked.map(rank => `${rank.place.side}.${rank.place.position}:${rank.fraction}`).join('|');
}

function consultedForFraction(view: Scope): readonly Answering<'priority'>[] {
  return consultedBy(view, 'priority')
    .map(({entry}) => entry)
    .filter(entry => entry.fractionalPriority !== undefined)
    .sort((a, b) => (b.fractionalOrder ?? 0) - (a.fractionalOrder ?? 0));
}

function shifted(fraction: number, shift: Fraction | null): Distribution<number> {
  if (shift === null) return certain(fraction, fractionKey);
  const [numerator, denominator] = shift.chance;
  if (numerator === 0) return certain(fraction, fractionKey);
  if (numerator === denominator) return certain(shift.value, fractionKey);
  return branch(
    [
      {value: shift.value, weight: BigInt(numerator)},
      {value: fraction, weight: BigInt(denominator - numerator)},
    ],
    fractionKey
  );
}

export function fractionalPriority(battle: Battle, place: Participant): Distribution<number> {
  const move: Move = declaredMove(battle, place);
  const view = scope(battle, place);
  let running = certain<number>(0, fractionKey);
  for (const entry of consultedForFraction(view)) {
    running = flatMap(running, fractionKey, fraction => shifted(fraction, entry.fractionalPriority?.(view, move, fraction) ?? null));
  }
  return running;
}

export function ranks(battle: Battle): Distribution<readonly Rank[]> {
  let ranked = certain<readonly Rank[]>([], ranksKey);
  for (const place of places(battle)) {
    if (commanding(scope(battle, place))) continue;
    const speed = actionSpeed(battle, place);
    if (switching(battle.commitment, place)) {
      ranked = map(ranked, ranksKey, prefix => [...prefix, {place, order: SWITCH_ORDER, priority: 0, fraction: 0, speed}]);
      continue;
    }
    const priority = movePriority(battle, place);
    ranked = flatMap(ranked, ranksKey, prefix =>
      map(fractionalPriority(battle, place), ranksKey, fraction => [...prefix, {place, order: MOVE_ORDER, priority, fraction, speed}])
    );
  }
  return ranked;
}

function tiedWith(a: Rank, b: Rank): boolean {
  return a.order === b.order && a.priority === b.priority && a.fraction === b.fraction && a.speed === b.speed;
}

function tiedGroups(ranked: readonly Rank[]): readonly (readonly Rank[])[] {
  const sorted = [...ranked].sort((a, b) => a.order - b.order || b.priority - a.priority || b.fraction - a.fraction || b.speed - a.speed);
  const groups: Rank[][] = [];
  for (const rank of sorted) {
    const last = groups[groups.length - 1];
    const leader = last?.[0];
    if (last !== undefined && leader !== undefined && tiedWith(leader, rank)) last.push(rank);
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

function rankedKey(ranked: readonly Rank[]): string {
  return orderingKey(ranked.map(rank => rank.place));
}

export function rankedOrder(ranked: readonly Rank[]): Distribution<readonly Rank[]> {
  let distribution = certain<readonly Rank[]>([], rankedKey);
  for (const group of tiedGroups(ranked)) {
    distribution = flatMap(distribution, rankedKey, prefix =>
      evenly(
        permutations(group).map(order => [...prefix, ...order]),
        rankedKey
      )
    );
  }
  return distribution;
}

export function actionOrder(battle: Battle): Distribution<Ordering> {
  return flatMap(ranks(battle), orderingKey, ranked => map(rankedOrder(ranked), orderingKey, order => order.map(rank => rank.place)));
}

export function rankedActions(battle: Battle): Distribution<readonly Rank[]> {
  return flatMap(ranks(battle), rankedKey, rankedOrder);
}

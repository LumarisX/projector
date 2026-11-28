import {commanding, scope} from '../mechanics';
import type {Distribution} from '../probability';
import {certain, flatMap, map} from '../probability';
import {refuse} from '../refuse';
import type {Battle, Participant, Reorder, ResolvedBattle, TeamSlot} from '../state';
import {
  SIDE_INDICES,
  battleKey,
  fainted,
  places,
  resolved,
  resolvedKey,
  sameSlot,
  sideVitals,
  slotAt,
  vitalsAt,
  vitalsOf,
  withoutMoved,
  withoutReordering,
} from '../state';
import {unseen} from './target';
import {bystanding} from './bystanders';
import {carriedOut} from './execute';
import {chosen} from './prevent';
import {declaredMove} from './variant';
import type {Queued} from './protect';
import {megaEvolved} from './mega';
import {MOVE_ORDER, movePriority, rankedActions, rankedOrder, type Rank} from './order';
import {actionSpeed} from './speed';
import {residuals, wipedOut} from './residual';
import {unheired} from './faint';
import {regressed} from './regress';
import {startsUncured, updated} from './update';
import {startsSettled} from './start';

function acts(battle: Battle, place: Participant, queued: Queued, pending: readonly Participant[]): Distribution<Battle> {
  return map(carriedOut(battle, place, queued, pending), battleKey, execution => {
    const after = regressed(battle, execution.battle);
    return wipedOut(after) ? after : updated(after);
  });
}

type Waiting = {
  readonly mover: TeamSlot;
  readonly order: number;
  readonly fraction: number;
};

type Queue = readonly Waiting[];

const DYNAMIC_SPEED = 8;

function queueKey(queue: Queue): string {
  return queue.map(({mover, order, fraction}) => `${mover.side}.${mover.index}@${order}:${fraction}`).join('|');
}

function uncopied<T extends {readonly copying?: Battle['copying']}>(battle: T): T {
  if ((battle.copying?.length ?? 0) > 0) {
    refuse(`Opportunist copies a boost gained outside a move, and when the sim applies it is an order this does not model`);
  }
  return battle;
}

function reordered(queue: Queue, changes: readonly Reorder[]): Queue {
  let next = queue;
  for (const change of changes) {
    if (change.repeat) {
      next = [{mover: change.slot, order: change.order, fraction: 0}, ...next];
      continue;
    }
    const found = next.findIndex(({mover}) => sameSlot(mover, change.slot));
    if (found < 0) continue;
    next = next.map((waiting, index) => (index === found ? {...waiting, order: change.order} : waiting));
  }
  return next;
}

function placeOf(battle: Battle, mover: TeamSlot): Participant {
  const position = sideVitals(battle, mover.side).active.indexOf(mover.index);
  if (position < 0) throw new Error(`side ${mover.side} team index ${mover.index} left the field mid-turn`);
  return {side: mover.side, position};
}

function standing(battle: Battle, queue: Queue): Queue {
  return queue.filter(({mover}) => !fainted(vitalsOf(battle, mover)));
}

function queuedAfter(battle: Battle, rest: Queue): Queued {
  if (standing(battle, rest).length > 0) return true;
  return SIDE_INDICES.some(side => unseen(battle, side)) ? null : false;
}

function queueOf(battle: Battle, ranked: readonly Rank[]): Queue {
  return ranked.map(rank => ({mover: slotAt(battle, rank.place), order: rank.order, fraction: rank.fraction}));
}

function resorted(battle: Battle, rest: Queue): Distribution<Queue> {
  const left = standing(battle, rest);
  if (battle.build.gen.num < DYNAMIC_SPEED) {
    if (left.some(({order}) => order !== MOVE_ORDER)) refuse(`an action was moved in the queue, and before gen ${DYNAMIC_SPEED} this does not re-sort it`);
    return certain(left, queueKey);
  }
  if (left.length < 2) return certain(left, queueKey);
  const ranked = left.map(({mover, order, fraction}) => {
    const place = placeOf(battle, mover);
    return {place, order, priority: movePriority(battle, place), fraction, speed: actionSpeed(battle, place)};
  });
  return map(rankedOrder(ranked), queueKey, order => queueOf(battle, order));
}

function following(battle: Battle, queue: Queue): Distribution<ResolvedBattle> {
  const [next, ...rest] = queue;
  if (next === undefined || wipedOut(battle)) {
    return map(residuals(withoutMoved(withoutReordering(battle))), resolvedKey, after => {
      unheired(battle, after);
      return resolved(uncopied(after));
    });
  }
  if (fainted(vitalsOf(battle, next.mover))) return following(battle, rest);
  const pending = standing(battle, rest).map(({mover}) => placeOf(battle, mover));
  return flatMap(acts(battle, placeOf(battle, next.mover), queuedAfter(battle, rest), pending), resolvedKey, after => {
    uncopied(after);
    const waiting = reordered(rest, after.reordering ?? []);
    const settledBattle = withoutReordering(after);
    return flatMap(resorted(settledBattle, waiting), resolvedKey, order => following(settledBattle, order));
  });
}

export function projectTurn(battle: Battle): Distribution<ResolvedBattle> {
  bystanding(battle);
  startsUncured(battle);
  startsSettled(battle);
  for (const place of places(battle)) {
    if (!fainted(vitalsAt(battle, place)) && !commanding(scope(battle, place))) chosen(battle, place, declaredMove(battle, place));
  }
  const opening = updated(uncopied(megaEvolved(battle)));
  return flatMap(rankedActions(opening), resolvedKey, ranked => following(opening, queueOf(opening, ranked)));
}

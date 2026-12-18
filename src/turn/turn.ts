import {commanding, knobsOf, scope} from '../mechanics';
import type {Distribution} from '../probability';
import {certain, flatMap, map} from '../probability';
import {refuse} from '../refuse';
import type {Battle, Participant, Reorder, ResolvedBattle, TeamSlot} from '../state';
import {
  SIDE_INDICES,
  actionAt,
  battleKey,
  fainted,
  places,
  resolved,
  resolvedKey,
  sameSlot,
  sideVitals,
  slotAt,
  switching,
  vitalsAt,
  vitalsOf,
  withRecalling,
  withoutMoved,
  withoutRecalling,
  withoutReordering,
} from '../state';
import {unseen} from './target';
import {bystanding} from './bystanders';
import {carriedOut} from './execute';
import {dragged} from './drag';
import {exited, exitsAtResidual, packed, packsAtResidual} from './eject';
import {pivotMarked, pivoted} from './pivot';
import {chosen} from './prevent';
import {declaredMove} from './variant';
import type {Queued} from './protect';
import {megaEvolved} from './mega';
import {MOVE_ORDER, SWITCH_ORDER, actionPriority, rankedActions, rankedOrder, type Rank} from './order';
import {switched, untrapped} from './switch';
import {actionSpeed} from './speed';
import {residuals, wipedOut} from './residual';
import {unheired} from './faint';
import {regressed} from './regress';
import {startsUncured, updated} from './update';
import {startsSettled} from './start';

function acts(battle: Battle, place: Participant, queued: Queued, pending: readonly Participant[]): Distribution<Battle> {
  const move = declaredMove(battle, place);
  return flatMap(carriedOut(battle, place, queued, pending), battleKey, execution => {
    const marked = packed(pivotMarked(regressed(battle, execution.battle), place, move, execution.landed));
    return flatMap(dragged(marked), battleKey, phazed =>
      wipedOut(phazed) ? certain(phazed, battleKey) : map(pivoted(phazed, pending), battleKey, after => (wipedOut(after) ? after : updated(after)))
    );
  });
}

type Waiting = {
  readonly mover: TeamSlot;
  readonly order: number;
  readonly fraction: number;
};

type Queue = readonly Waiting[];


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
  return queue.filter(({mover}) => sideVitals(battle, mover.side).active.includes(mover.index) && !fainted(vitalsOf(battle, mover)));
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
  if (!knobsOf(battle).dynamicSpeed) {
    if (left.some(({order}) => order !== MOVE_ORDER && order !== SWITCH_ORDER)) refuse(`an action was moved in the queue, and under these rules the turn is not re-sorted`);
    return certain(left, queueKey);
  }
  if (left.length < 2) return certain(left, queueKey);
  const ranked = left.map(({mover, order, fraction}) => {
    const place = placeOf(battle, mover);
    return {place, order, priority: actionPriority(battle, place), fraction, speed: actionSpeed(battle, place)};
  });
  return map(rankedOrder(ranked), queueKey, order => queueOf(battle, order));
}

function following(battle: Battle, queue: Queue): Distribution<ResolvedBattle> {
  const [next, ...rest] = queue;
  if (next === undefined || wipedOut(battle)) {
    const settling = packsAtResidual(withoutMoved(withoutReordering(battle)));
    return map(residuals(settling), resolvedKey, after => {
      exitsAtResidual(settling, after);
      unheired(battle, after);
      return resolved(uncopied(after));
    });
  }
  if (standing(battle, [next]).length === 0) return following(battle, rest);
  const place = placeOf(battle, next.mover);
  if (commanding(scope(battle, place))) return following(battle, rest);
  const action = actionAt(battle.commitment, place);
  if (action.kind === 'switch') return switchedFrom(battle, place, action.to, rest);
  const evolved = megaEvolved(battle);
  if (evolved !== battle) {
    if (!knobsOf(battle).dynamicSpeed) refuse(`a Pokemon mega evolves after a switch, and under these rules the turn is not re-sorted`);
    const opened = updated(uncopied(evolved));
    return flatMap(resorted(opened, queue), resolvedKey, order => following(opened, order));
  }
  const pending = standing(battle, rest).map(({mover}) => placeOf(battle, mover));
  return flatMap(acts(battle, place, queuedAfter(battle, rest), pending), resolvedKey, after => continued(after, rest));
}

function continued(after: Battle, rest: Queue): Distribution<ResolvedBattle> {
  uncopied(after);
  const waiting = reordered(rest, after.reordering ?? []);
  const settledBattle = withoutReordering(after);
  return flatMap(resorted(settledBattle, waiting), resolvedKey, order => following(settledBattle, order));
}

const PURSUIT = 'pursuit';

function pursuing(battle: Battle, waiting: Waiting, switcher: Participant): boolean {
  if (fainted(vitalsOf(battle, waiting.mover))) return false;
  const place = placeOf(battle, waiting.mover);
  if (place.side === switcher.side || switching(battle.commitment, place)) return false;
  return declaredMove(battle, place).id === PURSUIT;
}

function switchedFrom(battle: Battle, place: Participant, to: number, rest: Queue): Distribution<ResolvedBattle> {
  const chasing = rest.filter(waiting => pursuing(battle, waiting, place));
  if (chasing.length === 0) return flatMap(switchedThen(battle, place, to, rest), resolvedKey, after => continued(after, rest));
  const chaser = chasing[0]!;
  if (chasing.length > 1) refuse(`two Pokemon use Pursuit on one that switches out, an order this does not model`);
  const left = rest.filter(waiting => waiting !== chaser);
  const chaserPlace = placeOf(battle, chaser.mover);
  if (megaEvolved(battle) !== battle) refuse(`a Pokemon mega evolves on a turn Pursuit cuts in before a switch, which this does not model`);
  const pending = standing(battle, left).map(({mover}) => placeOf(battle, mover));
  return flatMap(acts(withRecalling(battle, slotAt(battle, place)), chaserPlace, queuedAfter(battle, left), pending), resolvedKey, pursued => {
    const after = withoutRecalling(pursued);
    if (fainted(vitalsAt(after, place)) || wipedOut(after)) return continued(after, left);
    return flatMap(switchedThen(after, place, to, left), resolvedKey, swapped => continued(swapped, left));
  });
}

function switchedThen(battle: Battle, place: Participant, to: number, rest: Queue): Distribution<Battle> {
  return flatMap(switched(battle, place, to), battleKey, entered => {
    const swapped = exited(battle, entered, place);
    if (swapped.leaving === undefined || wipedOut(swapped)) return certain(swapped, battleKey);
    const pending = standing(swapped, rest).map(({mover}) => placeOf(swapped, mover));
    return map(pivoted(swapped, pending), battleKey, after => (wipedOut(after) ? after : updated(after)));
  });
}

export function projectTurn(battle: Battle): Distribution<ResolvedBattle> {
  bystanding(battle);
  startsUncured(battle);
  startsSettled(battle);
  untrapped(battle);
  for (const place of places(battle)) {
    if (fainted(vitalsAt(battle, place)) || commanding(scope(battle, place)) || switching(battle.commitment, place)) continue;
    chosen(battle, place, declaredMove(battle, place));
  }
  const switches = places(battle).some(place => switching(battle.commitment, place));
  const opening = updated(uncopied(switches ? battle : megaEvolved(battle)));
  return flatMap(rankedActions(opening), resolvedKey, ranked => following(opening, queueOf(opening, ranked)));
}

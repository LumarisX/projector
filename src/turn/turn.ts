import type {Distribution} from '../probability';
import {flatMap, map} from '../probability';
import type {Battle, Participant, ResolvedBattle} from '../state';
import {battleKey, fainted, resolved, resolvedKey, vitalsAt} from '../state';
import {executeMove} from './execute';
import {actionOrder, type Ordering} from './order';
import {residuals, wipedOut} from './residual';
import {updated} from './update';

function acts(battle: Battle, place: Participant): Distribution<Battle> {
  return map(executeMove(battle, place), battleKey, execution => updated(execution.battle));
}

function following(battle: Battle, ordering: Ordering, index: number): Distribution<ResolvedBattle> {
  const place = ordering[index];
  if (place === undefined || wipedOut(battle)) return map(residuals(battle), resolvedKey, resolved);
  if (fainted(vitalsAt(battle, place))) return following(battle, ordering, index + 1);
  return flatMap(acts(battle, place), resolvedKey, next => following(next, ordering, index + 1));
}

export function projectTurn(battle: Battle): Distribution<ResolvedBattle> {
  const opening = updated(battle);
  return flatMap(actionOrder(opening), resolvedKey, ordering => following(opening, ordering, 0));
}

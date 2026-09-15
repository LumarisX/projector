import type {Distribution} from '../probability';
import {flatMap, map} from '../probability';
import type {Battle, Participant, ResolvedBattle} from '../state';
import {battleKey, fainted, resolved, resolvedKey, vitalsAt} from '../state';
import {executeMove} from './execute';
import {actionOrder, type Ordering} from './order';
import {residuals} from './residual';

function acts(battle: Battle, place: Participant): Distribution<Battle> {
  return map(executeMove(battle, place), battleKey, execution => execution.battle);
}

function following(battle: Battle, ordering: Ordering, index: number): Distribution<ResolvedBattle> {
  const place = ordering[index];
  if (place === undefined) return map(residuals(battle), resolvedKey, resolved);
  if (fainted(vitalsAt(battle, place))) return following(battle, ordering, index + 1);
  return flatMap(acts(battle, place), resolvedKey, next => following(next, ordering, index + 1));
}

export function projectTurn(battle: Battle): Distribution<ResolvedBattle> {
  return flatMap(actionOrder(battle), resolvedKey, ordering => following(battle, ordering, 0));
}

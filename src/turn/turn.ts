import {CONDITIONS, borneBy, defending, engagement, onField, ownConditions, participation} from '../mechanics';
import type {Engagement, Participation} from '../mechanics';
import type {Distribution} from '../probability';
import {flatMap, map} from '../probability';
import type {Battle, Participant, ResolvedBattle} from '../state';
import {actionAt, battleKey, fainted, pp, resolved, resolvedKey, vitalsAt, withPp, withVitalsAt} from '../state';
import {refuse} from '../refuse';
import {executeMove} from './execute';
import {actionOrder, type Ordering} from './order';
import {residuals} from './residual';
import {targeting} from './target';
import {declaredMove} from './variant';

function deductors(view: Engagement): readonly Participation[] {
  const target = defending(view);
  const consulted: Participation[] = [...borneBy(target, 'pp')];
  for (const condition of ownConditions(target)) consulted.push(participation(CONDITIONS, 'side condition', condition.id, 'pp'));
  consulted.push(...onField(target, 'pp'));
  return consulted;
}

export function ppCost(battle: Battle, place: Participant): number {
  const move = declaredMove(battle, place);
  let cost = 1;
  for (const pressured of targeting(battle, place, move).pressured) {
    const view = engagement(battle, place, pressured);
    for (const entry of deductors(view)) cost += entry.deductPP?.(view, move) ?? 0;
  }
  return cost;
}

function spend(battle: Battle, place: Participant): Battle {
  const action = actionAt(battle.commitment, place);
  const vitals = vitalsAt(battle, place);
  const remaining = pp(vitals, action.slot);
  if (remaining === 0) {
    const move = declaredMove(battle, place);
    refuse(`the move "${move.name}" has no pp left, and a Pokemon out of pp Struggles, which this does not model`);
  }
  const left = Math.max(0, remaining - ppCost(battle, place));
  return {...battle, ...withVitalsAt(battle, place, withPp(vitals, action.slot, left))};
}

function acts(battle: Battle, place: Participant): Distribution<Battle> {
  return map(executeMove(spend(battle, place), place), battleKey, execution => execution.battle);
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

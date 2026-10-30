import type {Distribution} from '../probability';
import {certain, flatMap} from '../probability';
import {refuse} from '../refuse';
import type {TurnSpec} from '../spec';
import {nextTurn} from '../spec';
import type {Battle, BattleState, ResolvedBattle, SideIndex} from '../state';
import {SIDE_INDICES, fainted, resolvedKey, sideVitals, vitalsOf} from '../state';
import {awaitingReplacement, projectTurn} from '../turn';

export type Plan = (state: ResolvedBattle) => TurnSpec;

export type Line = readonly Distribution<ResolvedBattle>[];

export function fallen(state: BattleState, side: SideIndex): boolean {
  return sideVitals(state, side).active.every(index => fainted(vitalsOf(state, {side, index})));
}

export function over(state: BattleState): boolean {
  return awaitingReplacement(state) || SIDE_INDICES.some(side => fallen(state, side));
}

function settled(distribution: Distribution<ResolvedBattle>): boolean {
  return [...distribution.outcomes.values()].every(outcome => over(outcome.value));
}

export function projectLine(battle: Battle, plan: Plan, turns: number): Line {
  if (!Number.isInteger(turns) || turns < 1) refuse(`a line runs for a whole number of turns, not ${turns}`);
  let last = projectTurn(battle);
  const line = [last];
  while (line.length < turns && !settled(last)) {
    last = flatMap(last, resolvedKey, state => (over(state) ? certain(state, resolvedKey) : projectTurn(nextTurn(state, plan(state)))));
    line.push(last);
  }
  return line;
}

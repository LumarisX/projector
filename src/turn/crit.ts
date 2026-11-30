import type {Move} from '@pkmn/data';
import {consultedIn, engagement, knobsOf} from '../mechanics';
import type {Answering, CritTable, Engagement} from '../mechanics';
import type {Distribution} from '../probability';
import {branch, certain} from '../probability';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {attacked} from './target';

export function critKey(crit: boolean): string {
  return String(crit);
}

function raisedBy(view: Engagement): readonly Answering<'crit'>[] {
  return consultedIn(view, 'crit')
    .filter(({role}) => role !== 'target')
    .map(({entry}) => entry);
}

function blockedBy(view: Engagement): readonly Answering<'crit'>[] {
  return consultedIn(view, 'crit')
    .filter(({role}) => role !== 'attacker')
    .map(({entry}) => entry);
}

export function critRatio(battle: Battle, place: Participant, target: Participant, move: Move): number {
  const view = engagement(battle, place, target);
  let ratio = move.critRatio ?? 0;
  for (const entry of raisedBy(view)) ratio = entry.critRatio?.(view, move, ratio) ?? ratio;
  const {ceiling} = knobsOf(battle).crit;
  return Math.max(0, Math.min(ceiling, ratio));
}

export function critMultiplier(table: CritTable, ratio: number): number {
  const multiplier = table.multipliers[ratio];
  if (multiplier === undefined) refuse(`no crit multiplier for ratio ${ratio}`);
  return multiplier;
}

export function blocksCrit(battle: Battle, place: Participant, target: Participant, move: Move): boolean {
  const view = engagement(battle, place, target);
  return blockedBy(view).some(entry => entry.blocksCrit?.(view, move) ?? false);
}

export function critical(battle: Battle, place: Participant, move: Move, target: Participant = attacked(battle, place, move)): Distribution<boolean> {
  if (blocksCrit(battle, place, target, move)) return certain(false, critKey);
  if (move.willCrit === true) return certain(true, critKey);
  if (move.willCrit === false) return certain(false, critKey);
  const ratio = critRatio(battle, place, target, move);
  if (ratio === 0) return certain(false, critKey);
  const multiplier = critMultiplier(knobsOf(battle).crit, ratio);
  return branch(
    [
      {value: true, weight: 1n},
      {value: false, weight: BigInt(multiplier - 1)},
    ],
    critKey
  );
}

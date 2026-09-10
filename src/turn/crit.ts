import type {Move} from '@pkmn/data';
import {CONDITIONS, attacking, borneBy, defending, engagement, onField, ownConditions, participation} from '../mechanics';
import type {Engagement, Participation} from '../mechanics';
import type {Distribution} from '../probability';
import {branch, certain} from '../probability';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {actionAt, buildAt, moveBuild} from '../state';

const MULTIPLIERS: readonly {readonly upTo: number; readonly ceiling: number; readonly multipliers: readonly number[]}[] = [
  {upTo: 5, ceiling: 5, multipliers: [0, 16, 8, 4, 3, 2]},
  {upTo: 6, ceiling: 4, multipliers: [0, 16, 8, 2, 1]},
  {upTo: Infinity, ceiling: 4, multipliers: [0, 24, 8, 2, 1]},
];

export function critKey(crit: boolean): string {
  return String(crit);
}

function table(gen: number): (typeof MULTIPLIERS)[number] {
  const found = MULTIPLIERS.find(entry => gen <= entry.upTo);
  if (found === undefined) refuse(`no crit multipliers for generation ${gen}`);
  return found;
}

function raisedBy(view: Engagement): readonly Participation[] {
  const attacker = attacking(view);
  const consulted: Participation[] = [...borneBy(attacker, 'crit')];
  for (const condition of ownConditions(attacker)) consulted.push(participation(CONDITIONS, 'side condition', condition.id, 'crit'));
  consulted.push(...onField(attacker, 'crit'));
  return consulted;
}

function blockedBy(view: Engagement): readonly Participation[] {
  const target = defending(view);
  const consulted: Participation[] = [...borneBy(target, 'crit')];
  for (const condition of ownConditions(target)) consulted.push(participation(CONDITIONS, 'side condition', condition.id, 'crit'));
  consulted.push(...onField(target, 'crit'));
  return consulted;
}

export function critRatio(battle: Battle, place: Participant, target: Participant, move: Move): number {
  const view = engagement(battle, place, target);
  let ratio = move.critRatio ?? 0;
  for (const entry of raisedBy(view)) ratio = entry.critRatio?.(view, move, ratio) ?? ratio;
  const {ceiling} = table(battle.build.gen.num);
  return Math.max(0, Math.min(ceiling, ratio));
}

export function critMultiplier(gen: number, ratio: number): number {
  const multiplier = table(gen).multipliers[ratio];
  if (multiplier === undefined) refuse(`no crit multiplier for ratio ${ratio} in generation ${gen}`);
  return multiplier;
}

export function blocksCrit(battle: Battle, place: Participant, target: Participant, move: Move): boolean {
  const view = engagement(battle, place, target);
  return blockedBy(view).some(entry => entry.blocksCrit?.(view, move) ?? false);
}

export function critical(battle: Battle, place: Participant): Distribution<boolean> {
  const action = actionAt(battle.commitment, place);
  const move = moveBuild(buildAt(battle, place), action.slot).move;
  if (blocksCrit(battle, place, action.target, move)) return certain(false, critKey);
  if (move.willCrit === true) return certain(true, critKey);
  if (move.willCrit === false) return certain(false, critKey);
  const ratio = critRatio(battle, place, action.target, move);
  if (ratio === 0) return certain(false, critKey);
  const multiplier = critMultiplier(battle.build.gen.num, ratio);
  return branch(
    [
      {value: true, weight: 1n},
      {value: false, weight: BigInt(multiplier - 1)},
    ],
    critKey
  );
}

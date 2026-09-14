import type {Move} from '@pkmn/data';
import type {Distribution} from '../probability';
import {certain} from '../probability';
import {refuse} from '../refuse';
import type {Battle, Participant} from '../state';
import {actionAt, buildAt, moveBuild} from '../state';

export const SELF_DAMAGING: readonly string[] = [
  'comeuppance',
  'counter',
  'endeavor',
  'finalgambit',
  'guardianofalola',
  'metalburst',
  'mirrorcoat',
  'naturesmadness',
  'psywave',
  'ruination',
  'superfang',
];

export const RANDOM_RESOLUTION: readonly string[] = ['ficklebeam', 'gmaxsnooze', 'magnitude', 'present', 'shellsidearm'];

export const RETARGETING: readonly string[] = ['curse', 'expandingforce', 'terastarstorm'];

export function moveKey(move: Move): string {
  return move.id;
}

export function declaredMove(battle: Battle, place: Participant): Move {
  return moveBuild(buildAt(battle, place), actionAt(battle.commitment, place).slot).move;
}

export function resolvedMoves(battle: Battle, place: Participant): Distribution<Move> {
  const move = declaredMove(battle, place);
  if (SELF_DAMAGING.includes(move.id)) refuse(`the move "${move.name}" works out the damage it deals, which this does not model`);
  if (RANDOM_RESOLUTION.includes(move.id)) refuse(`the move "${move.name}" decides at random what it does, which this does not model`);
  if (RETARGETING.includes(move.id)) refuse(`the move "${move.name}" works out what it aims at, which this does not model`);
  return certain(move, moveKey);
}

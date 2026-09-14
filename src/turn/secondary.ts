import type {ID, Move} from '@pkmn/data';
import {
  CONDITIONS,
  SAMPLED_STATUS,
  attacking,
  borneBy,
  defending,
  engagement,
  onField,
  ownConditions,
  participation,
  selfVitals,
  statusStates,
  typeBlocks,
} from '../mechanics';
import type {Engagement, Participation} from '../mechanics';
import type {Distribution} from '../probability';
import {branch, certain} from '../probability';
import {refuse} from '../refuse';
import type {Battle, ConditionScalar, Participant} from '../state';
import {condition, fainted, vitalsAt, vitalsKey, withStatus, withVitalsAt} from '../state';

const FULL_CHANCE = 100;

const MODELLED = ['chance', 'status'];

export type Secondary = {
  readonly chance: number;
  readonly statuses: readonly ID[];
};

type Declared = {readonly [key: string]: unknown};

export function battleStateKey(battle: Battle): string {
  return vitalsKey(battle.vitals);
}

function shapeOf(move: Move, entry: Declared): Secondary {
  for (const name of Object.keys(entry)) {
    if (MODELLED.includes(name)) continue;
    refuse(`the move "${move.name}" has a secondary effect that sets "${name}", which this does not model`);
  }
  const chance = entry['chance'];
  if (typeof chance !== 'number') refuse(`the move "${move.name}" has a secondary effect with no chance to read`);
  const status = entry['status'];
  if (typeof status === 'string') return {chance, statuses: [status as ID]};
  const sampled = SAMPLED_STATUS[move.id];
  if (sampled === undefined) refuse(`the move "${move.name}" works out its own secondary effect, which this does not model`);
  return {chance, statuses: sampled};
}

export function secondaryOf(move: Move): Secondary | null {
  const declared = move.secondaries ?? null;
  if (declared === null || declared.length === 0) return null;
  if (declared.length > 1) refuse(`the move "${move.name}" has ${declared.length} secondary effects, which this does not model`);
  return shapeOf(move, declared[0] as unknown as Declared);
}

function consulted(view: Engagement): readonly Participation[] {
  const target = defending(view);
  const entries: Participation[] = [...borneBy(target, 'status')];
  for (const entry of ownConditions(target)) entries.push(participation(CONDITIONS, 'side condition', entry.id, 'status'));
  entries.push(...onField(target, 'status'));
  return entries;
}

function suppressed(view: Engagement, move: Move): boolean {
  return borneBy(attacking(view), 'status').some(entry => entry.suppressesSecondary?.(view, move) ?? false);
}

export function takesStatus(view: Engagement, move: Move, status: ID): boolean {
  const vitals = selfVitals(defending(view));
  if (fainted(vitals) || vitals.status !== null) return false;
  if (typeBlocks(view.state.build.gen.num, status, vitals.types)) return false;
  return !consulted(view).some(entry => entry.blocksStatus?.(view, move, status) ?? false);
}

function afflicted(battle: Battle, target: Participant, status: ID, state: {readonly [key: string]: ConditionScalar}): Battle {
  return {...battle, ...withVitalsAt(battle, target, withStatus(vitalsAt(battle, target), condition(status, state)))};
}

function lcm(left: bigint, right: bigint): bigint {
  let a = left;
  let b = right;
  while (b !== 0n) [a, b] = [b, a % b];
  return (left / a) * right;
}

export function secondaries(battle: Battle, place: Participant, target: Participant, move: Move): Distribution<Battle> {
  const view = engagement(battle, place, target);
  if (suppressed(view, move)) return certain(battle, battleStateKey);
  const secondary = secondaryOf(move);
  if (secondary === null) return certain(battle, battleStateKey);
  const landed = secondary.statuses.filter(status => takesStatus(view, move, status));
  const arms = landed.map(status => ({status, states: statusStates(status)}));
  let spread = 1n;
  for (const arm of arms) spread = lcm(spread, BigInt(arm.states.length));
  const share = BigInt(secondary.chance);
  const options: {value: Battle; weight: bigint}[] = [];
  for (const {status, states} of arms) {
    const each = (share * spread) / BigInt(states.length);
    for (const state of states) options.push({value: afflicted(battle, target, status, state), weight: each});
  }
  const total = BigInt(FULL_CHANCE) * BigInt(secondary.statuses.length) * spread;
  const missed = total - share * spread * BigInt(landed.length);
  return branch([...options, {value: battle, weight: missed}], battleStateKey);
}

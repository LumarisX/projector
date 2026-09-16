import type {ID, Move} from '@pkmn/data';
import {SAMPLED_STATUS, consultedIn, defending, engagement, selfVitals, statusStates, typeBlocks} from '../mechanics';
import type {BoostTable, Engagement, Participation} from '../mechanics';
import type {Distribution} from '../probability';
import {branch, certain} from '../probability';
import {refuse} from '../refuse';
import type {Battle, ConditionScalar, Participant} from '../state';
import {borneAt, condition, fainted, vitalsKey, writeAt} from '../state';
import {shifted} from './boosts';

const FULL_CHANCE = 100;

const MODELLED = ['chance', 'status', 'boosts', 'self'];

const SELF_MODELLED = ['boosts'];

export type Secondary = {
  readonly chance: number;
  readonly statuses: readonly ID[];
  readonly boosts: BoostTable | null;
  readonly selfBoosts: BoostTable | null;
};

type Declared = {readonly [key: string]: unknown};

export function battleStateKey(battle: Battle): string {
  return vitalsKey(battle.vitals);
}

function selfBoostsOf(move: Move, declared: unknown): BoostTable | null {
  if (declared === undefined || declared === null) return null;
  const fields = declared as Declared;
  for (const name of Object.keys(fields)) {
    if (SELF_MODELLED.includes(name)) continue;
    refuse(`the move "${move.name}" has a secondary effect that applies "${name}" to its user, which this does not model`);
  }
  return (fields['boosts'] as BoostTable | undefined) ?? null;
}

function shapeOf(move: Move, entry: Declared): Secondary {
  const named = Object.keys(entry);
  if (named.length === 0) refuse(`the move "${move.name}" has a secondary effect the data layer strips, which this does not model`);
  for (const name of named) {
    if (MODELLED.includes(name)) continue;
    refuse(`the move "${move.name}" has a secondary effect that sets "${name}", which this does not model`);
  }
  const chance = entry['chance'];
  if (typeof chance !== 'number') refuse(`the move "${move.name}" has a secondary effect with no chance to read`);
  const boosts = (entry['boosts'] as BoostTable | undefined) ?? null;
  const selfBoosts = selfBoostsOf(move, entry['self']);
  const status = entry['status'];
  if (typeof status === 'string') return {chance, statuses: [status as ID], boosts, selfBoosts};
  if (boosts !== null || selfBoosts !== null) return {chance, statuses: [], boosts, selfBoosts};
  const sampled = SAMPLED_STATUS[move.id];
  if (sampled === undefined) refuse(`the move "${move.name}" works out its own secondary effect, which this does not model`);
  return {chance, statuses: sampled, boosts, selfBoosts};
}

export function secondaryOf(move: Move): Secondary | null {
  const declared = move.secondaries ?? null;
  if (declared === null || declared.length === 0) return null;
  if (declared.length > 1) refuse(`the move "${move.name}" has ${declared.length} secondary effects, which this does not model`);
  return shapeOf(move, declared[0] as unknown as Declared);
}

function consulted(view: Engagement): readonly Participation[] {
  return consultedIn(view, 'status')
    .filter(({role}) => role !== 'attacker')
    .map(({entry}) => entry);
}

function suppressed(view: Engagement, move: Move): boolean {
  return consultedIn(view, 'status')
    .filter(({role}) => role === 'attacker')
    .some(({entry}) => entry.suppressesSecondary?.(view, move) ?? false);
}

export function takesStatus(view: Engagement, move: Move, status: ID): boolean {
  const vitals = selfVitals(defending(view));
  if (fainted(vitals) || vitals.status !== null) return false;
  if (typeBlocks(view.state.build.gen.num, status, vitals.types)) return false;
  return !consulted(view).some(entry => entry.blocksStatus?.(view, move, status) ?? false);
}

function afflicted(battle: Battle, target: Participant, status: ID, state: {readonly [key: string]: ConditionScalar}): Battle {
  return writeAt(battle, borneAt('status', target), condition(status, state), 'a secondary');
}

function lcm(left: bigint, right: bigint): bigint {
  let a = left;
  let b = right;
  while (b !== 0n) [a, b] = [b, a % b];
  return (left / a) * right;
}

function fired(battle: Battle, place: Participant, target: Participant, move: Move, secondary: Secondary): Battle {
  let next = battle;
  if (secondary.boosts !== null) next = shifted(next, place, target, move, secondary.boosts).battle;
  if (secondary.selfBoosts !== null) next = shifted(next, place, place, move, secondary.selfBoosts).battle;
  return next;
}

export function secondaries(battle: Battle, place: Participant, target: Participant, move: Move): Distribution<Battle> {
  const view = engagement(battle, place, target);
  if (suppressed(view, move)) return certain(battle, battleStateKey);
  const secondary = secondaryOf(move);
  if (secondary === null) return certain(battle, battleStateKey);
  const arms = secondary.statuses.map(status => ({status, states: takesStatus(view, move, status) ? statusStates(status) : null}));
  const drawn = BigInt(Math.max(1, arms.length));
  let spread = 1n;
  for (const {states} of arms) spread = lcm(spread, BigInt(states === null ? 1 : states.length));
  const landing = fired(battle, place, target, move, secondary);
  const share = BigInt(secondary.chance);
  const options: {value: Battle; weight: bigint}[] = [{value: battle, weight: BigInt(FULL_CHANCE - secondary.chance) * drawn * spread}];
  if (arms.length === 0) options.push({value: landing, weight: share * spread});
  for (const {status, states} of arms) {
    if (states === null) {
      options.push({value: landing, weight: share * spread});
      continue;
    }
    const each = (share * spread) / BigInt(states.length);
    for (const state of states) options.push({value: afflicted(landing, target, status, state), weight: each});
  }
  return branch(options, battleStateKey);
}

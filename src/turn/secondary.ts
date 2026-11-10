import type {ID, Move} from '@pkmn/data';
import {SAMPLED_STATUS, consultedIn, defending, engagement, openingStates, selfVitals, statusStates, typeBlocks} from '../mechanics';
import type {BoostTable, Engagement, Participation} from '../mechanics';
import type {Distribution} from '../probability';
import {branch, certain} from '../probability';
import {refuse} from '../refuse';
import type {Battle, ConditionScalar, Participant} from '../state';
import {borneAt, condition, fainted, fresh, hasCondition, samePlace, vitalsKey, writeAt} from '../state';
import {shifted} from './boosts';

const FULL_CHANCE = 100;

const MODELLED = ['chance', 'status', 'volatileStatus', 'boosts', 'self'];

const SELF_MODELLED = ['boosts'];

export const SECONDARY_VOLATILES: readonly string[] = ['flinch', 'confusion'];

export type Secondary = {
  readonly chance: number;
  readonly statuses: readonly ID[];
  readonly volatile: ID | null;
  readonly boosts: BoostTable | null;
  readonly selfBoosts: BoostTable | null;
};

type State = {readonly [key: string]: ConditionScalar};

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
  const volatile = volatileOf(move, entry['volatileStatus']);
  const status = entry['status'];
  if (volatile !== null && status !== undefined) {
    refuse(`the move "${move.name}" has a secondary effect that sets a status and a volatile at once, which this does not model`);
  }
  if (typeof status === 'string') return {chance, statuses: [status as ID], volatile, boosts, selfBoosts};
  if (volatile !== null || boosts !== null || selfBoosts !== null) return {chance, statuses: [], volatile, boosts, selfBoosts};
  const sampled = SAMPLED_STATUS[move.id];
  if (sampled === undefined) refuse(`the move "${move.name}" works out its own secondary effect, which this does not model`);
  return {chance, statuses: sampled, volatile, boosts, selfBoosts};
}

function volatileOf(move: Move, declared: unknown): ID | null {
  if (declared === undefined) return null;
  if (typeof declared !== 'string' || !SECONDARY_VOLATILES.includes(declared)) {
    refuse(`the move "${move.name}" has a secondary effect that sets "volatileStatus" to "${String(declared)}", which this does not model`);
  }
  return declared as ID;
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

export function takesStatus(view: Engagement, move: Move | null, status: ID): boolean {
  const vitals = selfVitals(defending(view));
  if (fainted(vitals) || vitals.status !== null) return false;
  if (typeBlocks(view.state.build.gen.num, status, vitals.types)) return false;
  if (consulted(view).some(entry => entry.blocksStatus?.(view, move, status) ?? false)) return false;
  return !consultedIn(view, 'allied').some(({role, entry}) => role === 'targetAlly' && (entry.allyBlocksStatus?.(view, move, status) ?? false));
}

export function takesVolatile(view: Engagement, move: Move, volatile: ID): boolean {
  const vitals = selfVitals(defending(view));
  if (fainted(vitals) || hasCondition(vitals.volatiles, volatile)) return false;
  if (typeBlocks(view.state.build.gen.num, volatile, vitals.types)) return false;
  if (consulted(view).some(entry => entry.blocksVolatile?.(view, move, volatile) ?? false)) return false;
  return !consultedIn(view, 'allied').some(({role, entry}) => role === 'targetAlly' && (entry.allyBlocksVolatile?.(view, move, volatile) ?? false));
}

export function volatileStates(battle: Battle, volatile: ID): readonly State[] {
  const opened = fresh(battle.build.gen, volatile).state;
  return openingStates(battle.build.gen, volatile).map(state => ({...opened, ...state}));
}

type Arm = {
  readonly states: readonly State[] | null;
  readonly apply: (battle: Battle, state: State) => Battle;
};

function armsOf(battle: Battle, view: Engagement, target: Participant, move: Move, secondary: Secondary): readonly Arm[] {
  const arms: Arm[] = secondary.statuses.map(status => ({
    states: takesStatus(view, move, status) ? statusStates(battle.build.gen, status) : null,
    apply: (next, state) => afflicted(next, target, status, state, view.attacker),
  }));
  const volatile = secondary.volatile;
  if (volatile !== null) {
    arms.push({
      states: takesVolatile(view, move, volatile) ? volatileStates(battle, volatile) : null,
      apply: (next, state) => writeAt(next, borneAt('volatile', target), condition(volatile, state), 'a secondary'),
    });
  }
  return arms;
}

export function afflicted(
  battle: Battle,
  target: Participant,
  status: ID,
  state: {readonly [key: string]: ConditionScalar},
  source: Participant | null,
  cause = 'a secondary'
): Battle {
  const next = writeAt(battle, borneAt('status', target), condition(status, state), cause);
  return source === null || samePlace(source, target) ? next : reflected(next, target, source, status);
}

function reflected(battle: Battle, holder: Participant, source: Participant, status: ID): Battle {
  const view = engagement(battle, source, holder);
  const reflects = consultedIn(view, 'status').some(({role, entry}) => role === 'target' && (entry.reflectsStatus?.(view, status) ?? false));
  if (!reflects || !takesStatus(engagement(battle, holder, source), null, status)) return battle;
  const states = statusStates(battle.build.gen, status);
  const only = states[0];
  if (states.length !== 1 || only === undefined) refuse(`a reflected "${status}" would branch over its length, which this does not model`);
  return writeAt(battle, borneAt('status', source), condition(status, only), 'a reflected status');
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

function withAdded(view: Engagement, move: Move, declared: readonly Declared[]): readonly Declared[] {
  let carried = declared;
  for (const {entry} of consultedIn(view, 'status').filter(({role}) => role === 'attacker')) {
    const added = entry.addsSecondary?.(view, move) ?? null;
    if (added === null || carried.some(secondary => secondary['volatileStatus'] === added.volatileStatus)) continue;
    carried = [...carried, {chance: added.chance, volatileStatus: added.volatileStatus}];
  }
  return carried;
}

function shielded(view: Engagement, move: Move): boolean {
  return consultedIn(view, 'status')
    .filter(({role}) => role === 'target')
    .some(({entry}) => entry.shieldsSecondary?.(view, move) ?? false);
}

function scaling(view: Engagement, move: Move): number {
  return consultedIn(view, 'status')
    .filter(({role}) => role === 'attacker')
    .reduce((factor, {entry}) => factor * (entry.scalesSecondary?.(view, move) ?? 1), 1);
}

function carriedBy(view: Engagement, move: Move): Secondary | null {
  const declared = suppressed(view, move) ? [] : ((move.secondaries ?? []) as unknown as readonly Declared[]);
  const added = withAdded(view, move, declared);
  const carried = shielded(view, move) ? added.filter(secondary => secondary['self'] !== undefined) : added;
  const only = carried[0];
  if (only === undefined) return null;
  if (carried.length > 1) refuse(`the move "${move.name}" has ${carried.length} secondary effects, which this does not model`);
  const shape = shapeOf(move, only);
  return {...shape, chance: Math.min(FULL_CHANCE, shape.chance * scaling(view, move))};
}

export function secondaries(battle: Battle, place: Participant, target: Participant, move: Move): Distribution<Battle> {
  const view = engagement(battle, place, target);
  const secondary = carriedBy(view, move);
  if (secondary === null) return certain(battle, battleStateKey);
  const arms = armsOf(battle, view, target, move, secondary);
  const drawn = BigInt(Math.max(1, arms.length));
  let spread = 1n;
  for (const {states} of arms) spread = lcm(spread, BigInt(states === null ? 1 : states.length));
  const landing = fired(battle, place, target, move, secondary);
  const share = BigInt(secondary.chance);
  const options: {value: Battle; weight: bigint}[] = [{value: battle, weight: BigInt(FULL_CHANCE - secondary.chance) * drawn * spread}];
  if (arms.length === 0) options.push({value: landing, weight: share * spread});
  for (const {states, apply} of arms) {
    if (states === null) {
      options.push({value: landing, weight: share * spread});
      continue;
    }
    const each = (share * spread) / BigInt(states.length);
    for (const state of states) options.push({value: apply(landing, state), weight: each});
  }
  return branch(options, battleStateKey);
}

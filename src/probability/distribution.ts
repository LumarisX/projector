import {refuse} from '../refuse';
import type {Rational} from './rational';
import {compare, gcd, lcm, rational} from './rational';

export type LabelValue = number | string | boolean;

export type Marginal = ReadonlyMap<LabelValue, bigint>;

export type Labels = ReadonlyMap<string, Marginal>;

export const NO_LABELS: Labels = new Map();

export type Outcome<T> = {
  readonly value: T;
  readonly weight: bigint;
  readonly labels: Labels;
};

export type Distribution<T> = {
  readonly outcomes: ReadonlyMap<string, Outcome<T>>;
  readonly total: bigint;
};

export type Key<T> = (value: T) => string;

export type Weighted<T> = {
  readonly value: T;
  readonly weight: bigint;
};

type Draft<T> = {
  value: T;
  weight: bigint;
  labels: Map<string, Map<LabelValue, bigint>>;
};

function copyLabels(labels: Labels): Map<string, Map<LabelValue, bigint>> {
  const copy = new Map<string, Map<LabelValue, bigint>>();
  for (const [axis, marginal] of labels) copy.set(axis, new Map(marginal));
  return copy;
}

function accumulate<T>(drafts: Map<string, Draft<T>>, key: string, value: T, weight: bigint, labels: Labels): void {
  if (weight < 0n) refuse(`an outcome cannot carry a weight of ${weight}`);
  if (weight === 0n) return;
  const existing = drafts.get(key);
  if (existing === undefined) {
    drafts.set(key, {value, weight, labels: copyLabels(labels)});
    return;
  }
  existing.weight += weight;
  for (const [axis, marginal] of labels) {
    let target = existing.labels.get(axis);
    if (target === undefined) {
      target = new Map();
      existing.labels.set(axis, target);
    }
    for (const [entry, tally] of marginal) target.set(entry, (target.get(entry) ?? 0n) + tally);
  }
}

function finish<T>(drafts: Map<string, Draft<T>>, total: bigint): Distribution<T> {
  if (total <= 0n) refuse(`a distribution cannot total ${total}`);
  let divisor = total;
  for (const draft of drafts.values()) {
    divisor = gcd(divisor, draft.weight);
    for (const marginal of draft.labels.values()) {
      for (const tally of marginal.values()) divisor = gcd(divisor, tally);
    }
  }
  const outcomes = new Map<string, Outcome<T>>();
  let carried = 0n;
  for (const [key, draft] of drafts) {
    const labels = new Map<string, Marginal>();
    for (const [axis, marginal] of draft.labels) {
      const scaled = new Map<LabelValue, bigint>();
      for (const [entry, tally] of marginal) if (tally !== 0n) scaled.set(entry, tally / divisor);
      labels.set(axis, scaled);
    }
    outcomes.set(key, {value: draft.value, weight: draft.weight / divisor, labels});
    carried += draft.weight;
  }
  if (carried !== total) refuse(`outcomes weighing ${carried} cannot make a distribution totalling ${total}`);
  return {outcomes, total: total / divisor};
}

export function certain<T>(value: T, key: Key<T>): Distribution<T> {
  return {outcomes: new Map([[key(value), {value, weight: 1n, labels: NO_LABELS}]]), total: 1n};
}

export function branch<T>(options: Iterable<Weighted<T>>, key: Key<T>): Distribution<T> {
  const drafts = new Map<string, Draft<T>>();
  let total = 0n;
  for (const option of options) {
    if (option.weight < 0n) refuse(`a branch cannot weigh ${option.weight}`);
    accumulate(drafts, key(option.value), option.value, option.weight, NO_LABELS);
    total += option.weight;
  }
  return finish(drafts, total);
}

export function evenly<T>(values: Iterable<T>, key: Key<T>): Distribution<T> {
  return branch(
    [...values].map(value => ({value, weight: 1n})),
    key
  );
}

function scaleMarginal(marginal: Marginal, by: bigint): Map<LabelValue, bigint> {
  const scaled = new Map<LabelValue, bigint>();
  for (const [entry, tally] of marginal) scaled.set(entry, tally * by);
  return scaled;
}

function convolve(axis: string, left: Marginal, right: Marginal, scale: bigint): Map<LabelValue, bigint> {
  const joined = new Map<LabelValue, bigint>();
  for (const [x, wx] of left) {
    if (typeof x !== 'number') refuse(`label axis "${axis}" was set twice and holds the non-numeric value ${String(x)}`);
    for (const [y, wy] of right) {
      if (typeof y !== 'number') refuse(`label axis "${axis}" was set twice and holds the non-numeric value ${String(y)}`);
      const entry = x + y;
      joined.set(entry, (joined.get(entry) ?? 0n) + wx * wy * scale);
    }
  }
  return joined;
}

function join(parent: Labels, child: Labels, parentWeight: bigint, childWeight: bigint, scale: bigint): Labels {
  if (parent.size === 0 && child.size === 0) return NO_LABELS;
  const joined = new Map<string, Marginal>();
  for (const axis of new Set([...parent.keys(), ...child.keys()])) {
    const above = parent.get(axis);
    const below = child.get(axis);
    if (above === undefined) joined.set(axis, scaleMarginal(below!, parentWeight * scale));
    else if (below === undefined) joined.set(axis, scaleMarginal(above, childWeight * scale));
    else joined.set(axis, convolve(axis, above, below, scale));
  }
  return joined;
}

export function flatMap<A, B>(distribution: Distribution<A>, key: Key<B>, step: (value: A) => Distribution<B>): Distribution<B> {
  const taken: {outer: Outcome<A>; child: Distribution<B>}[] = [];
  let common = 1n;
  for (const outer of distribution.outcomes.values()) {
    const child = step(outer.value);
    taken.push({outer, child});
    common = lcm(common, child.total);
  }
  const drafts = new Map<string, Draft<B>>();
  for (const {outer, child} of taken) {
    const scale = common / child.total;
    for (const inner of child.outcomes.values()) {
      const weight = outer.weight * inner.weight * scale;
      accumulate(drafts, key(inner.value), inner.value, weight, join(outer.labels, inner.labels, outer.weight, inner.weight, scale));
    }
  }
  return finish(drafts, distribution.total * common);
}

export function map<A, B>(distribution: Distribution<A>, key: Key<B>, step: (value: A) => B): Distribution<B> {
  const drafts = new Map<string, Draft<B>>();
  for (const outcome of distribution.outcomes.values()) {
    const value = step(outcome.value);
    accumulate(drafts, key(value), value, outcome.weight, outcome.labels);
  }
  return finish(drafts, distribution.total);
}

export function label<T>(distribution: Distribution<T>, axis: string, value: LabelValue): Distribution<T> {
  const outcomes = new Map<string, Outcome<T>>();
  for (const [key, outcome] of distribution.outcomes) {
    if (outcome.labels.has(axis)) refuse(`label axis "${axis}" is already set on this outcome`);
    const labels = new Map<string, Marginal>(outcome.labels);
    labels.set(axis, new Map([[value, outcome.weight]]));
    outcomes.set(key, {value: outcome.value, weight: outcome.weight, labels});
  }
  return {outcomes, total: distribution.total};
}

export function probabilityOf<T>(distribution: Distribution<T>, outcome: Outcome<T>): Rational {
  return rational(outcome.weight, distribution.total);
}

export function probabilityWhere<T>(distribution: Distribution<T>, test: (value: T) => boolean): Rational {
  let carried = 0n;
  for (const outcome of distribution.outcomes.values()) if (test(outcome.value)) carried += outcome.weight;
  return rational(carried, distribution.total);
}

export function weightOfOutcomes<T>(distribution: Distribution<T>): bigint {
  let carried = 0n;
  for (const outcome of distribution.outcomes.values()) carried += outcome.weight;
  return carried;
}

export type Entry<T> = {
  readonly key: string;
  readonly value: T;
  readonly probability: Rational;
  readonly labels: Labels;
};

export function support<T>(distribution: Distribution<T>): readonly Entry<T>[] {
  return [...distribution.outcomes]
    .map(([key, outcome]) => ({key, value: outcome.value, probability: probabilityOf(distribution, outcome), labels: outcome.labels}))
    .sort((a, b) => compare(b.probability, a.probability) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

export function marginal<T>(distribution: Distribution<T>, axis: string): ReadonlyMap<LabelValue, Rational> {
  const tallies = new Map<LabelValue, bigint>();
  for (const outcome of distribution.outcomes.values()) {
    for (const [entry, tally] of outcome.labels.get(axis) ?? []) tallies.set(entry, (tallies.get(entry) ?? 0n) + tally);
  }
  const shares = new Map<LabelValue, Rational>();
  for (const [entry, tally] of tallies) shares.set(entry, rational(tally, distribution.total));
  return shares;
}

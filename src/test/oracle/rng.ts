import type {Battle} from '@pkmn/sim';

export type ShuffleSubject = 'action' | 'pokemon' | 'listener' | 'other';

export type DecisionPoint =
  | {readonly kind: 'range'; readonly from: number; readonly to: number}
  | {readonly kind: 'chance'; readonly numerator: number; readonly denominator: number}
  | {readonly kind: 'sample'; readonly length: number}
  | {readonly kind: 'shuffle'; readonly length: number; readonly subject: ShuffleSubject};

export type Outcome = {
  readonly value: number;
  readonly numerator: number;
  readonly denominator: number;
};

export type Decision = {
  readonly point: DecisionPoint;
  readonly index: number;
  readonly options: number;
  readonly outcome: Outcome;
};

export const MAX_SHUFFLE_LENGTH = 6;

export function factorial(n: number): number {
  let product = 1;
  for (let i = 2; i <= n; i++) product *= i;
  return product;
}

export function permutation(length: number, rank: number): readonly number[] {
  const pool: number[] = [];
  for (let i = 0; i < length; i++) pool.push(i);
  const order: number[] = [];
  let remaining = rank;
  for (let size = length; size > 0; size--) {
    const block = factorial(size - 1);
    const index = Math.floor(remaining / block);
    remaining -= index * block;
    const taken = pool.splice(index, 1)[0];
    if (taken === undefined) throw new Error(`permutation rank ${rank} is out of range for length ${length}`);
    order.push(taken);
  }
  return order;
}

export function outcomes(point: DecisionPoint): readonly Outcome[] {
  switch (point.kind) {
    case 'range': {
      const span = point.to - point.from;
      if (span < 1) throw new Error(`range decision spans ${span} values`);
      const list: Outcome[] = [];
      for (let value = point.from; value < point.to; value++) {
        list.push({value, numerator: 1, denominator: span});
      }
      return list;
    }
    case 'chance': {
      const {denominator} = point;
      if (denominator < 1) throw new Error(`chance decision has denominator ${denominator}`);
      const numerator = Math.max(0, Math.min(denominator, point.numerator));
      const list: Outcome[] = [];
      if (numerator > 0) list.push({value: 1, numerator, denominator});
      if (denominator - numerator > 0) {
        list.push({value: 0, numerator: denominator - numerator, denominator});
      }
      return list;
    }
    case 'sample': {
      if (point.length < 1) throw new Error(`sample decision over ${point.length} items`);
      const list: Outcome[] = [];
      for (let value = 0; value < point.length; value++) {
        list.push({value, numerator: 1, denominator: point.length});
      }
      return list;
    }
    case 'shuffle': {
      if (point.length < 2) throw new Error(`shuffle decision over ${point.length} items`);
      if (point.length > MAX_SHUFFLE_LENGTH) {
        throw new Error(`shuffle decision over ${point.length} items exceeds ${MAX_SHUFFLE_LENGTH}`);
      }
      const total = factorial(point.length);
      const list: Outcome[] = [];
      for (let value = 0; value < total; value++) {
        list.push({value, numerator: 1, denominator: total});
      }
      return list;
    }
  }
}

export class ScriptedRng {
  private cursor = 0;
  private readonly taken: Decision[] = [];

  constructor(private readonly path: readonly number[] = []) {}

  get decisions(): readonly Decision[] {
    return this.taken;
  }

  get unconsumed(): number {
    return Math.max(0, this.path.length - this.cursor);
  }

  consume(point: DecisionPoint): Outcome {
    const options = outcomes(point);
    const index = this.path[this.cursor] ?? 0;
    const outcome = options[index];
    if (outcome === undefined) {
      throw new Error(`scripted decision ${this.cursor} selected option ${index} of ${options.length} (${point.kind})`);
    }
    this.cursor++;
    this.taken.push({point, index, options: options.length, outcome});
    return outcome;
  }
}

export type TiePolicy = 'branch' | 'pin';

function shuffleSubject(item: unknown): ShuffleSubject {
  if (typeof item !== 'object' || item === null) return 'other';
  if ('choice' in item) return 'action';
  if ('volatiles' in item) return 'pokemon';
  if ('effect' in item) return 'listener';
  return 'other';
}

export function installScriptedRng(battle: Battle, rng: ScriptedRng, ties: TiePolicy = 'branch'): void {
  const prng = battle.prng;

  prng.random = (from?: number, to?: number): number => {
    if (from === undefined) {
      throw new Error('PRNG.random() with no bound is not an enumerable branch');
    }
    const point: DecisionPoint = to ? {kind: 'range', from: Math.floor(from), to: Math.floor(to)} : {kind: 'range', from: 0, to: Math.floor(from)};
    return rng.consume(point).value;
  };

  prng.randomChance = (numerator: number, denominator: number): boolean => rng.consume({kind: 'chance', numerator, denominator}).value === 1;

  prng.sample = <T>(items: readonly T[]): T => {
    const item = items[rng.consume({kind: 'sample', length: items.length}).value];
    if (item === undefined) throw new Error('sample decision selected a missing item');
    return item;
  };

  prng.shuffle = <T>(items: T[], start = 0, end = items.length): void => {
    const length = end - start;
    if (length < 2 || ties === 'pin') return;
    const subject = shuffleSubject(items[start]);
    const order = permutation(length, rng.consume({kind: 'shuffle', length, subject}).value);
    const slice = items.slice(start, end);
    for (let i = 0; i < length; i++) {
      const source = order[i];
      if (source === undefined) throw new Error('shuffle permutation is incomplete');
      const value = slice[source];
      if (value === undefined) throw new Error('shuffle permutation names a missing item');
      items[start + i] = value;
    }
  };
}

import type {Distribution, Key, LabelValue} from './distribution';
import {branch, certain, evenly, flatMap, label, map, marginal, support, weightOfOutcomes} from './distribution';
import type {Rational} from './rational';
import {ONE, add, equals, rational} from './rational';

const key: Key<number> = String;

const flag: Key<boolean> = String;

function totals<T>(distribution: Distribution<T>): Rational {
  let sum: Rational = {numerator: 0n, denominator: 1n};
  for (const entry of support(distribution)) sum = add(sum, entry.probability);
  return sum;
}

function chances<T>(distribution: Distribution<T>): readonly (readonly [string, string])[] {
  return support(distribution).map(entry => [entry.key, `${entry.probability.numerator}/${entry.probability.denominator}`] as const);
}

function shares(table: ReadonlyMap<LabelValue, Rational>): readonly (readonly [LabelValue, string])[] {
  return [...table].map(([value, share]) => [value, `${share.numerator}/${share.denominator}`] as const).sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

describe('a distribution is exact and always sums to its denominator', () => {
  const uneven = branch(
    [
      {value: 1, weight: 3n},
      {value: 2, weight: 5n},
    ],
    key
  );

  it('sums to one after any composition', () => {
    const composed = flatMap(uneven, key, value => evenly([value * 10, value * 10 + 1, value * 10 + 2], key));
    for (const distribution of [certain(7, key), uneven, composed, map(composed, key, value => value % 4)]) {
      expect(weightOfOutcomes(distribution)).toBe(distribution.total);
      expect(equals(totals(distribution), ONE)).toBe(true);
    }
  });

  it('adds the weights of branches that reach the same value', () => {
    const collapsing = branch(
      [
        {value: 1, weight: 3n},
        {value: 1, weight: 5n},
        {value: 2, weight: 8n},
      ],
      key
    );
    expect(chances(collapsing)).toEqual([
      ['1', '1/2'],
      ['2', '1/2'],
    ]);
  });

  it('prunes a zero-weight option rather than carrying it as a branch', () => {
    const certainHit = branch(
      [
        {value: 1, weight: 100n},
        {value: 0, weight: 0n},
      ],
      key
    );
    expect(certainHit.outcomes.size).toBe(1);
    expect(equals(totals(certainHit), ONE)).toBe(true);
  });

  it('refuses a negative weight rather than normalising it away', () => {
    expect(() => branch([{value: 1, weight: -1n}], key)).toThrow(/cannot weigh/);
  });

  it('refuses a distribution with nothing in it', () => {
    expect(() => branch([], key)).toThrow(/cannot total/);
  });
});

describe('the denominator moves under normalisation and the answer does not', () => {
  const coarse = branch(
    [
      {value: 1, weight: 500n},
      {value: 2, weight: 500n},
    ],
    key
  );
  const fine = branch(
    [
      {value: 1, weight: 3n},
      {value: 2, weight: 3n},
    ],
    key
  );

  it('reduces two differently written halves to the same probabilities', () => {
    expect(coarse.total).toBe(fine.total);
    expect(chances(coarse)).toEqual(chances(fine));
  });

  it('grows the denominator only where a branch needs it', () => {
    const deep = flatMap(fine, key, value => evenly([value, value + 10, value + 20], key));
    expect(deep.total).toBe(6n);
    expect(equals(totals(deep), ONE)).toBe(true);
  });
});

describe('flatMap composes associatively', () => {
  const starts: Distribution<number>[] = [
    certain(1, key),
    evenly([1, 2, 3], key),
    branch(
      [
        {value: 1, weight: 3n},
        {value: 2, weight: 5n},
      ],
      key
    ),
  ];

  const steps: ((value: number) => Distribution<number>)[] = [
    value => certain(value + 1, key),
    value => evenly([value * 2, value * 2 + 1], key),
    value =>
      branch(
        [
          {value: value % 3, weight: 7n},
          {value: value % 4, weight: 2n},
        ],
        key
      ),
    value => evenly([value, value, value + 5], key),
    value =>
      value % 2 === 0
        ? branch(
            [
              {value: value + 1, weight: 1n},
              {value: value + 2, weight: 3n},
            ],
            key
          )
        : branch(
            [
              {value: value + 1, weight: 1n},
              {value: value + 3, weight: 1n},
              {value: value + 5, weight: 1n},
            ],
            key
          ),
  ];

  it('reaches the same distribution whichever way two steps are grouped', () => {
    for (const start of starts) {
      for (const first of steps) {
        for (const second of steps) {
          const leftFirst = flatMap(flatMap(start, key, first), key, second);
          const rightFirst = flatMap(start, key, value => flatMap(first(value), key, second));
          expect(chances(leftFirst)).toEqual(chances(rightFirst));
        }
      }
    }
  });

  it('leaves a distribution alone when the step is certain', () => {
    for (const start of starts) {
      expect(chances(flatMap(start, key, value => certain(value, key)))).toEqual(chances(start));
    }
  });
});

describe('branches whose denominators differ', () => {
  const kinds = flatMap(evenly([0, 1], key), key, value => label(certain(value, key), 'kind', value));

  const uneven = (value: number): Distribution<number> =>
    value === 0
      ? branch(
          [
            {value: 1, weight: 1n},
            {value: 2, weight: 3n},
          ],
          key
        )
      : branch(
          [
            {value: 101, weight: 1n},
            {value: 102, weight: 2n},
          ],
          key
        );

  const mixed = flatMap(kinds, key, uneven);

  it('puts every branch over the common denominator its options need', () => {
    expect(mixed.total).toBe(24n);
    expect(chances(mixed)).toEqual([
      ['2', '3/8'],
      ['102', '1/3'],
      ['101', '1/6'],
      ['1', '1/8'],
    ]);
    expect(equals(totals(mixed), ONE)).toBe(true);
  });

  it('carries a label through a step that does not set it', () => {
    expect(shares(marginal(mixed, 'kind'))).toEqual([
      [0, '1/2'],
      [1, '1/2'],
    ]);
    for (const outcome of mixed.outcomes.values()) {
      let tallied = 0n;
      for (const tally of outcome.labels.get('kind')?.values() ?? []) tallied += tally;
      expect(tallied).toBe(outcome.weight);
    }
  });

  it('adds counts across steps that do not share a denominator', () => {
    const counted = (value: number): Distribution<number> =>
      flatMap(
        value === 0
          ? branch(
              [
                {value: 0, weight: 1n},
                {value: 1, weight: 3n},
              ],
              key
            )
          : branch(
              [
                {value: 0, weight: 1n},
                {value: 1, weight: 2n},
              ],
              key
            ),
        key,
        hits => label(certain(value * 100 + hits, key), 'hits', hits)
      );
    const twice = flatMap(
      flatMap(evenly([0, 1], key), key, value => label(certain(value, key), 'hits', value)),
      key,
      counted
    );
    expect(equals(totals(twice), ONE)).toBe(true);
    for (const outcome of twice.outcomes.values()) {
      let tallied = 0n;
      for (const tally of outcome.labels.get('hits')?.values() ?? []) tallied += tally;
      expect(tallied).toBe(outcome.weight);
    }
    expect(shares(marginal(twice, 'hits'))).toEqual([
      [0, '1/8'],
      [1, '13/24'],
      [2, '1/3'],
    ]);
  });
});

describe('labels ride along and never key an outcome', () => {
  const CRIT = 1n;
  const NOT = 23n;

  function hit(damage: number): (total: number) => Distribution<number> {
    return total =>
      flatMap(
        branch(
          [
            {value: true, weight: CRIT},
            {value: false, weight: NOT},
          ],
          flag
        ),
        key,
        critical => label(certain(total + (critical ? damage * 2 : damage), key), 'crits', critical ? 1 : 0)
      );
  }

  it('merges outcomes that differ only by a label, and keeps the label as a marginal', () => {
    const noDamage = hit(0)(0);
    expect(noDamage.outcomes.size).toBe(1);
    expect(shares(marginal(noDamage, 'crits'))).toEqual([
      [0, '23/24'],
      [1, '1/24'],
    ]);
  });

  it('adds the counts along an axis when two steps both label it', () => {
    const twice = flatMap(hit(10)(0), key, hit(10));
    expect(shares(marginal(twice, 'crits'))).toEqual([
      [0, '529/576'],
      [1, '23/288'],
      [2, '1/576'],
    ]);
  });

  it('merges the two orders that reach one state and pools their labels', () => {
    const twice = flatMap(hit(10)(0), key, hit(10));
    expect(support(twice).map(entry => entry.key)).toEqual(['20', '30', '40']);
    const crossed = twice.outcomes.get('30');
    expect(crossed?.labels.get('crits')).toEqual(new Map([[1, 46n]]));
    expect(equals(rational(crossed?.weight ?? 0n, twice.total), rational(46n, 576n))).toBe(true);
  });

  it('keeps every axis summing to the weight of the outcome carrying it', () => {
    const twice = flatMap(hit(10)(0), key, hit(10));
    for (const outcome of twice.outcomes.values()) {
      let tallied = 0n;
      for (const tally of outcome.labels.get('crits')?.values() ?? []) tallied += tally;
      expect(tallied).toBe(outcome.weight);
    }
  });

  it('refuses to set one axis twice on the same outcome', () => {
    expect(() => label(label(certain(1, key), 'crits', 0), 'crits', 1)).toThrow(/already set/);
  });

  it('refuses to add up an axis holding something that is not a number', () => {
    const named = (value: number) => label(certain(value, key), 'variant', 'allOut');
    expect(() => flatMap(named(1), key, named)).toThrow(/non-numeric/);
  });
});

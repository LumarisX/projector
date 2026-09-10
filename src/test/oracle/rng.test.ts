import {MAX_SHUFFLE_LENGTH, ScriptedRng, factorial, outcomes, permutation} from './rng';

describe('decision outcomes', () => {
  it('enumerates a range uniformly', () => {
    const list = outcomes({kind: 'range', from: 0, to: 16});
    expect(list).toHaveLength(16);
    expect(list.map(o => o.value)).toEqual([...Array(16).keys()]);
    expect(list.every(o => o.numerator === 1 && o.denominator === 16)).toBe(true);
  });

  it('enumerates an offset range from its lower bound', () => {
    const list = outcomes({kind: 'range', from: 2, to: 5});
    expect(list.map(o => o.value)).toEqual([2, 3, 4]);
  });

  it('splits a chance into its two weighted sides', () => {
    const list = outcomes({kind: 'chance', numerator: 1, denominator: 24});
    expect(list).toEqual([
      {value: 1, numerator: 1, denominator: 24},
      {value: 0, numerator: 23, denominator: 24},
    ]);
  });

  it('prunes the impossible side of a certain chance so it never branches', () => {
    expect(outcomes({kind: 'chance', numerator: 100, denominator: 100})).toEqual([{value: 1, numerator: 100, denominator: 100}]);
    expect(outcomes({kind: 'chance', numerator: 0, denominator: 100})).toEqual([{value: 0, numerator: 100, denominator: 100}]);
  });

  it('enumerates a shuffle as permutations of the tied range', () => {
    const list = outcomes({kind: 'shuffle', length: 2, subject: 'action'});
    expect(list).toEqual([
      {value: 0, numerator: 1, denominator: 2},
      {value: 1, numerator: 1, denominator: 2},
    ]);
  });

  it('refuses a shuffle wider than the enumeration cap', () => {
    expect(() => outcomes({kind: 'shuffle', length: MAX_SHUFFLE_LENGTH + 1, subject: 'listener'})).toThrow(/exceeds/);
  });
});

describe('permutation ranks', () => {
  it('covers every ordering exactly once', () => {
    const seen = new Set<string>();
    for (let rank = 0; rank < factorial(4); rank++) {
      seen.add(permutation(4, rank).join(','));
    }
    expect(seen.size).toBe(24);
  });

  it('ranks the identity ordering first', () => {
    expect(permutation(3, 0)).toEqual([0, 1, 2]);
  });
});

describe('ScriptedRng', () => {
  it('takes the first option past the end of the script', () => {
    const rng = new ScriptedRng([]);
    expect(rng.consume({kind: 'range', from: 0, to: 16}).value).toBe(0);
    expect(rng.consume({kind: 'chance', numerator: 1, denominator: 24}).value).toBe(1);
    expect(rng.unconsumed).toBe(0);
  });

  it('follows the script while it lasts', () => {
    const rng = new ScriptedRng([3, 1]);
    expect(rng.consume({kind: 'range', from: 0, to: 16}).value).toBe(3);
    expect(rng.consume({kind: 'chance', numerator: 1, denominator: 24}).value).toBe(0);
  });

  it('reports a script that named decisions the run never reached', () => {
    const rng = new ScriptedRng([0, 0, 0]);
    rng.consume({kind: 'range', from: 0, to: 16});
    expect(rng.unconsumed).toBe(2);
  });

  it('refuses an option the decision does not have', () => {
    const rng = new ScriptedRng([1]);
    expect(() => rng.consume({kind: 'chance', numerator: 100, denominator: 100})).toThrow(/selected option 1 of 1/);
  });

  it('records each decision with the weight the sim asked for', () => {
    const rng = new ScriptedRng([1]);
    rng.consume({kind: 'chance', numerator: 30, denominator: 100});
    expect(rng.decisions).toEqual([
      {
        point: {kind: 'chance', numerator: 30, denominator: 100},
        index: 1,
        options: 2,
        outcome: {value: 0, numerator: 70, denominator: 100},
      },
    ]);
  });
});

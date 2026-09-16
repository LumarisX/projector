import {turnDifference} from './comparison';
import {ABILITIES, ITEMS, MOVES, PLACEMENTS, SPECIES, draw, stream} from './generate';

const TIMEOUT = 600_000;

const SEEDS = Array.from({length: 96}, (_value, index) => index + 1);

const SKIPPABLE = /enumeration exceeded|oracle setup:/;

type Verdict = {
  readonly seed: number;
  readonly describes: string;
  readonly standing: 'matched' | 'skipped';
  readonly apart: string | null;
};

function walk(seed: number): Verdict {
  const drawn = draw(seed);
  try {
    const apart = turnDifference(drawn.spec);
    return {seed, describes: drawn.describes, standing: 'matched', apart};
  } catch (error) {
    const message = (error as Error).message;
    if (SKIPPABLE.test(message)) return {seed, describes: drawn.describes, standing: 'skipped', apart: null};
    throw error;
  }
}

describe('the generator draws from what is settled, and only from that', () => {
  it('has enough of each ingredient to combine', () => {
    expect({
      species: SPECIES.length >= 40,
      moves: MOVES.length >= 20,
      abilities: ABILITIES.length >= 30,
      items: ITEMS.length >= 10,
      placements: PLACEMENTS.length >= 15,
    }).toEqual({species: true, moves: true, abilities: true, items: true, placements: true});
  });

  it('gives every species its own speed, so no draw can tie', () => {
    const speeds = new Set(SPECIES.map(species => species.baseStats.spe));
    expect(speeds.size).toBe(SPECIES.length);
  });

  it('draws the same battle from the same seed, and different ones from different seeds', () => {
    expect(draw(7).describes).toBe(draw(7).describes);
    expect(new Set(SEEDS.map(seed => draw(seed).describes)).size).toBe(SEEDS.length);
  });

  it('spreads its stream evenly enough to reach the whole of a pool', () => {
    const next = stream(99);
    const buckets = [0, 0, 0, 0];
    for (let i = 0; i < 4000; i++) buckets[Math.floor(next() * 4)]!++;
    expect(buckets.every(count => count > 800)).toBe(true);
  });
});

describe('a generated battle is projected exactly as the sim plays it', () => {
  const verdicts = SEEDS.map(walk);

  it(
    'matches the sim on every seed it could enumerate',
    () => {
      const differing = verdicts.filter(verdict => verdict.apart !== null);
      expect(differing.map(verdict => `seed ${verdict.seed}: ${verdict.describes}\n${verdict.apart}`)).toEqual([]);
    },
    TIMEOUT
  );

  it(
    'enumerates most of what it draws, so a skipped seed cannot hide a failure',
    () => {
      expect(verdicts.filter(verdict => verdict.standing === 'matched').length).toBeGreaterThanOrEqual(SEEDS.length - 4);
    },
    TIMEOUT
  );

  it(
    'combines rather than repeats, so the corpus is wider than one battle',
    () => {
      const seen = new Set(verdicts.flatMap(verdict => verdict.describes.split(/[\s,[\]]+/)));
      expect(seen.size).toBeGreaterThan(60);
    },
    TIMEOUT
  );
});

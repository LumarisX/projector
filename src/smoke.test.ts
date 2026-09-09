import {Dex} from '@pkmn/dex';
import {Generations} from '@pkmn/data';
import {describe, expect, it} from 'vitest';

const gens = new Generations(Dex);

describe('@pkmn data access', () => {
  it('reads a species from the generation', () => {
    const gen = gens.get(9);
    const dragapult = gen.species.get('Dragapult');
    expect(dragapult?.baseStats.spe).toBe(142);
  });

  it('reads a move from the generation', () => {
    const gen = gens.get(9);
    const beam = gen.moves.get('Fickle Beam');
    expect(beam?.basePower).toBe(80);
  });

  it('exposes gens 1 through 9', () => {
    const nums = [...gens].map(g => g.num);
    expect(nums).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});

import {Dex as SimDex} from '@pkmn/sim';
import type {ID, TypeName} from '@pkmn/data';
import {GENERATIONS} from '../spec';
import {TRAPPED, typeBlocks} from './status';

const sim = SimDex.forGen(9);

const IMMUNE = 3;

const GEN9 = GENERATIONS['gen9']!;

function scanned(id: string): readonly TypeName[] {
  const found: TypeName[] = [];
  for (const type of sim.types.all()) {
    const taken = (type.damageTaken as {readonly [key: string]: number} | undefined) ?? {};
    if (taken[id] === IMMUNE) found.push(type.name as TypeName);
  }
  return found.sort();
}

describe('the immunities are derived from the type chart, not remembered', () => {
  it('finds immunities at all, so an empty scan is not mistaken for agreement', () => {
    expect(scanned('brn')).toEqual(['Fire']);
  });

  it('keeps Ghosts from being trapped, which the sim asks of the Pokemon and not the chart', () => {
    expect(GEN9.typeImmunities[TRAPPED]).toEqual(['Ghost']);
  });

  for (const id of Object.keys(GEN9.typeImmunities).filter(found => found !== TRAPPED)) {
    it(`names the same types the gen 9 chart names for ${id}`, () => {
      expect([...(GEN9.typeImmunities[id] ?? [])].sort()).toEqual(scanned(id));
    });
  }

  it('answers for a status and for a weather off the same table', () => {
    expect(typeBlocks(GEN9, 'sandstorm' as ID, ['Ground'])).toBe(true);
    expect(typeBlocks(GEN9, 'sandstorm' as ID, ['Water'])).toBe(false);
    expect(typeBlocks(GEN9, 'brn' as ID, ['Fire'])).toBe(true);
  });
});

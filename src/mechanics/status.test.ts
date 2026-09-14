import {Dex as SimDex} from '@pkmn/sim';
import type {ID, TypeName} from '@pkmn/data';
import {IMMUNITIES, typeBlocks} from './status';

const sim = SimDex.forGen(9);

const IMMUNE = 3;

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

  for (const id of Object.keys(IMMUNITIES)) {
    it(`names the same types the gen 9 chart names for ${id}`, () => {
      expect([...(IMMUNITIES[id] ?? [])].sort()).toEqual(scanned(id));
    });
  }

  it('answers for a status and for a weather off the same table', () => {
    expect(typeBlocks(9, 'sandstorm' as ID, ['Ground'])).toBe(true);
    expect(typeBlocks(9, 'sandstorm' as ID, ['Water'])).toBe(false);
    expect(typeBlocks(9, 'brn' as ID, ['Fire'])).toBe(true);
  });

  it('holds paralysis immunity back to the generation it started in', () => {
    expect(typeBlocks(6, 'par' as ID, ['Electric'])).toBe(true);
    expect(typeBlocks(5, 'par' as ID, ['Electric'])).toBe(false);
  });
});

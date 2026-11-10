import type {Item, Specie} from '@pkmn/data';
import {Dex as SimDex} from '@pkmn/sim';
import {generations} from '../test/dex';
import {takeable} from './steal';

const sim = SimDex.forGen(9);

const everything = generations(() => true).get(9);

const SPECIES: readonly string[] = [
  'Arceus',
  'Silvally',
  'Genesect',
  'Dialga',
  'Palkia',
  'Giratina',
  'Zacian',
  'Zamazenta',
  'Ogerpon-Cornerstone',
  'Groudon',
  'Kyogre',
  'Venusaur',
  'Floette-Eternal',
  'Zygarde',
  'Great Tusk',
  'Garchomp',
];

type SimTake = (this: {readonly activeMove: null}, item: unknown, holder: unknown, taker: unknown) => unknown;

function simAllows(id: string, holder: string, taker: string | null): boolean {
  const item = sim.items.get(id) as unknown as {readonly onTakeItem?: SimTake | boolean};
  const rule = item.onTakeItem;
  if (typeof rule !== 'function') return rule !== false;
  const holding = {baseSpecies: sim.species.get(holder)};
  const taking = taker === null ? undefined : {baseSpecies: sim.species.get(taker)};
  return rule.call({activeMove: null}, item, holding, taking) !== false;
}

function ruled(): readonly Item[] {
  return [...everything.items].filter(item => {
    const simItem = sim.items.get(item.id) as unknown as {readonly onTakeItem?: unknown};
    return simItem.onTakeItem !== undefined && item.id !== 'mail';
  });
}

function species(name: string): Specie {
  const found = everything.species.get(name);
  if (found === undefined) throw new Error(`no species "${name}"`);
  return found;
}

describe('whether an item can be taken matches the sim', () => {
  it('finds the items with a take rule, so a clean sweep is not an empty one', () => {
    expect(ruled().length).toBeGreaterThan(100);
  });

  it('agrees with every take rule, for every holder and taker it is asked about', () => {
    const disagreements: string[] = [];
    for (const item of ruled()) {
      for (const holder of SPECIES) {
        for (const taker of [null, ...SPECIES]) {
          const ours = takeable(everything, item, species(holder), taker === null ? null : species(taker));
          if (ours !== simAllows(item.id, holder, taker)) disagreements.push(`${item.id} from ${holder} by ${taker ?? 'nobody'}`);
        }
      }
    }
    expect(disagreements.slice(0, 20)).toEqual([]);
  });

  it('refuses mail, whose rule depends on the move taking it', () => {
    const mail = everything.items.get('mail');
    expect(mail).toBeDefined();
    expect(() => takeable(everything, mail!, species('Garchomp'), null)).toThrow(/depends on the move taking it/);
  });
});
